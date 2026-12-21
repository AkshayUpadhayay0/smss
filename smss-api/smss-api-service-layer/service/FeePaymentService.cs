using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class FeePaymentService : IFeePaymentService
    {
        private const string ReceiptConstraint = "uq_tb_fee_payments_school_receipt";

        private readonly IFeePaymentRepository _repo;
        private readonly IStudentFeeRepository _fees;
        private readonly ILogger<FeePaymentService> _logger;
        private readonly ILateFeeRepository? _lateFees;

        public FeePaymentService(IFeePaymentRepository repo, IStudentFeeRepository fees, ILogger<FeePaymentService> logger, ILateFeeRepository? lateFees = null)
        {
            _lateFees = lateFees;
            _repo = repo;
            _fees = fees;
            _logger = logger;
        }

        public async Task<ApiResponse<FeeReceiptDto>> RecordPaymentAsync(string? schoolId, string studentId, long collectedByUserId, RecordPaymentRequest req, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeReceiptDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var mode = PaymentModes.Canonical(req.PaymentMode);
                if (mode == null) return Result<FeeReceiptDto>(400, $"Payment mode must be one of: {string.Join(", ", PaymentModes.All)}.", null);

                // `amount` in the request is the GROSS amount applied to the installments. A concession (if chosen) comes off it, and tax is added on top of what is left, below
                var amount = req.Amount!.Value;
                if (amount <= 0) return Result<FeeReceiptDto>(400, "Amount must be greater than 0.", null);   // a payment of 0 is only possible as a full waiver, which still starts from a positive amount applied to installments
                if (decimal.Round(amount, 2) != amount) return Result<FeeReceiptDto>(400, "Amount can have at most 2 decimal places.", null);

                // 404 for another school's student too, so ids from other schools can't be probed
                var student = await _repo.GetStudentAsync(schoolId, studentId, ct);
                if (student == null) return Result<FeeReceiptDto>(404, "Student not found.", null);

                // the tax type: this school's own, and active (404 for another school's id so ids can't be probed; 400 for a deactivated one)
                TbTaxType? taxType = null;
                if (req.TaxTypeId is long taxTypeId)
                {
                    taxType = await _repo.GetTaxTypeAsync(schoolId, taxTypeId, ct);
                    if (taxType == null) return Result<FeeReceiptDto>(404, "Tax type not found.", null);
                    if (!taxType.IsActive) return Result<FeeReceiptDto>(400, $"The tax type \"{taxType.TaxName}\" is deactivated and can't be used for a new payment. Choose another or none.", null);
                }

                // the concession: ONE per payment, optional. A written reason is required; the concession must be this school's own and active; and the student must not already
                // have the same concession assigned (that one already reduces their installments: giving it again would discount twice)
                TbFeeConcessions? concession = null;
                string? concessionReason = null;
                if (req.ConcessionId is long concessionId)
                {
                    concessionReason = req.ConcessionReason?.Trim();
                    if (string.IsNullOrEmpty(concessionReason)) return Result<FeeReceiptDto>(400, "A reason is required when a concession is selected.", null);
                    if (concessionReason.Length > 500) return Result<FeeReceiptDto>(400, "The concession reason can be at most 500 characters.", null);
                    concession = await _repo.GetConcessionAsync(schoolId, concessionId, ct);
                    if (concession == null) return Result<FeeReceiptDto>(404, "Concession not found.", null);
                    if (!concession.IsActive) return Result<FeeReceiptDto>(400, $"The concession \"{concession.ConcessionName}\" is deactivated and can't be used for a new payment. Choose another or none.", null);
                    // a concession is per academic year: it is a duplicate only for the year(s) of the installments being paid (checked below, once those are known)
                }

                var explicitAllocations = req.Allocations is { Count: > 0 };
                if (explicitAllocations)
                {
                    var bad = req.Allocations!.FirstOrDefault(a => decimal.Round(a.Amount!.Value, 2) != a.Amount!.Value);
                    if (bad != null) return Result<FeeReceiptDto>(400, "Allocated amounts can have at most 2 decimal places.", null);
                    if (req.Allocations!.Select(a => a.FeeDueId).Distinct().Count() != req.Allocations!.Count)
                        return Result<FeeReceiptDto>(400, "An installment can appear only once in a payment.", null);
                    if (req.Allocations!.Sum(a => a.Amount!.Value) != amount)
                        return Result<FeeReceiptDto>(400, $"The allocations add up to {req.Allocations!.Sum(a => a.Amount!.Value):0.00}, but the amount applied to installments is {amount:0.00}. They must be equal (neither tax nor the concession is part of the allocations).", null);
                }

                // Two receipts can be numbered at the same moment: the unique index lets only one through and the other simply retries
                for (var attempt = 0; attempt < 3; attempt++)
                {
                    await using var tx = await _repo.BeginTransactionAsync(ct);
                    try
                    {
                        var now = DateTime.UtcNow;

                        // ---- the installments, locked so nobody else can pay them while this transaction decides ----
                        List<TbStudentFeeDue> dues;
                        var plan = new List<(TbStudentFeeDue Due, decimal Amount)>();

                        if (explicitAllocations)
                        {
                            var ids = req.Allocations!.Select(a => a.FeeDueId!.Value).ToList();
                            dues = await _repo.LockDuesAsync(schoolId, studentId, ids, ct);
                            if (dues.Count != ids.Count) return Result<FeeReceiptDto>(400, "One or more installments do not belong to this student.", null);

                            foreach (var a in req.Allocations!)
                            {
                                var due = dues.First(d => d.FeeDueId == a.FeeDueId!.Value);
                                var outstanding = due.AmountDue - due.AmountPaid;
                                if (a.Amount!.Value > outstanding)
                                    return Result<FeeReceiptDto>(400,
                                        $"The installment due {due.DueDate:dd MMM yyyy} has only {outstanding:0.00} outstanding, so {a.Amount.Value:0.00} can't be applied to it.", null);
                                plan.Add((due, a.Amount.Value));
                            }
                        }
                        else
                        {
                            // Convenience mode: oldest installment first, until the amount is used up
                            dues = await _repo.LockOutstandingDuesAsync(schoolId, studentId, ct);
                            var totalOutstanding = dues.Sum(d => d.AmountDue - d.AmountPaid);
                            if (amount > totalOutstanding)
                                return Result<FeeReceiptDto>(400, totalOutstanding == 0
                                    ? "This student has nothing outstanding to pay."
                                    : $"The amount applied to installments ({amount:0.00}) is more than the {totalOutstanding:0.00} outstanding. Nothing was recorded.", null);

                            var left = amount;
                            foreach (var due in dues)   // already ordered oldest first
                            {
                                if (left <= 0) break;
                                var take = Math.Min(left, due.AmountDue - due.AmountPaid);
                                plan.Add((due, take));
                                left -= take;
                            }
                        }

                        // the concession was assigned for one of these installments' years: giving it again would discount twice
                        if (concession != null)
                        {
                            var paidYears = (await _repo.GetDueYearIdsAsync(plan.Select(p => p.Due.FeeDueId).ToList(), ct)).Values.Distinct().ToList();
                            if (await _repo.HasAssignedConcessionAsync(schoolId, studentId, concession.ConcessionId, paidYears, ct))
                                return Result<FeeReceiptDto>(409, $"This student already has the concession \"{concession.ConcessionName}\" assigned for the year of these installments, and it already reduces them. It can't be given again at payment. Choose another concession or none.", null);
                        }

                        // ---- the concession: base = the allocations to installments of the concession's fee type (all of them when it has none) ----
                        // gross (the request amount) = cash fee + concession; tax is on the cash fee, i.e. AFTER the discount; the total paid in cash = cash fee + tax
                        var concessionAmount = 0m;
                        var perAllocation = new decimal[plan.Count];
                        if (concession != null)
                        {
                            var feeTypeOf = await _repo.GetDueFeeTypeIdsAsync(plan.Select(p => p.Due.FeeDueId).ToList(), ct);
                            // oldest due first (then id): the order the discount is spread in, so the same payment always splits the same way
                            var matching = Enumerable.Range(0, plan.Count)
                                .Where(i => concession.ApplicableFeeTypeId == null || (feeTypeOf.TryGetValue(plan[i].Due.FeeDueId, out var ft) && ft == concession.ApplicableFeeTypeId))
                                .OrderBy(i => plan[i].Due.DueDate).ThenBy(i => plan[i].Due.FeeDueId).ToList();
                            var baseAmount = matching.Sum(i => plan[i].Amount);
                            if (baseAmount <= 0)
                                return Result<FeeReceiptDto>(400, $"The concession \"{concession.ConcessionName}\" doesn't apply to the selected installments: it is for a different fee type. Select an installment of that fee type, or choose another concession or none.", null);
                            concessionAmount = ConcessionMath.DiscountOn(concession.ConcessionType, concession.Value, baseAmount);
                            if (concessionAmount <= 0)
                                return Result<FeeReceiptDto>(400, $"The concession \"{concession.ConcessionName}\" gives no discount on {baseAmount:0.00}. Choose another concession or none.", null);
                            var parts = ConcessionMath.Spread(concessionAmount, matching.Select(i => plan[i].Amount).ToList());
                            for (var k = 0; k < matching.Count; k++) perAllocation[matching[k]] = parts[k];
                        }
                        // a FULL WAIVER is allowed: the discount can be the whole amount, so the cash fee is 0 (and so is the tax, whose base is 0). Without a concession the amount
                        // must be > 0 (the request validation) and the discount can never exceed what was allocated, so this is never negative.
                        var feeAmount = amount - concessionAmount;
                        var taxAmount = taxType == null ? 0m : TaxMath.TaxOn(feeAmount, taxType.RatePercent);

                        // ---- the payment, its allocations and each installment's running total: one SaveChanges, one transaction ----
                        var year = SchoolClock.Today().Year;
                        var prefix = $"RCP-{year}-";
                        await _repo.LockReceiptNumbersAsync(schoolId, ct);   // one payment at a time per school picks its number
                        var next = await _repo.GetMaxReceiptSequenceAsync(schoolId, prefix, ct) + 1;

                        // ---- the late fee: worked out HERE, after the per-school lock and inside this transaction, from what non-voided payments have already collected on these dues, so two payments
                        // at the same moment can never both charge the same due. The client sends only whether to apply it (and a note when waiving): never an amount.
                        var late = await DecideLateFeeAsync(schoolId, studentId, plan, req, taxType, ct);
                        if (late.ErrorCode != 0) return Result<FeeReceiptDto>(late.ErrorCode, late.Error!, null);
                        taxAmount += late.TaxAmount;

                        var payment = new TbFeePayment
                        {
                            StudentId = studentId,
                            SchoolId = schoolId,
                            PaymentDate = now,
                            Amount = feeAmount + late.Amount + taxAmount,
                            FeeAmount = feeAmount,
                            LateFeeAmount = late.Amount,
                            LateFeeTaxAmount = late.TaxAmount,
                            LateFeeDecision = late.Decision,
                            LateFeeNote = late.Note,
                            LateFeeDecidedBy = late.Decision == null ? null : collectedByUserId,
                            LateFeeRuleSnapshot = late.Snapshot,
                            ConcessionAmount = concessionAmount,
                            ConcessionId = concession?.ConcessionId,
                            ConcessionNameSnapshot = concession?.ConcessionName,
                            ConcessionCodeSnapshot = concession?.ConcessionCode,
                            ConcessionTypeSnapshot = concession?.ConcessionType,
                            ConcessionValueSnapshot = concession?.Value,
                            ConcessionReason = concessionReason,
                            ConcessionAppliedBy = concession == null ? null : collectedByUserId,
                            TaxAmount = taxAmount,
                            TaxTypeId = taxType?.TaxTypeId,
                            TaxNameSnapshot = taxType?.TaxName,
                            TaxCodeSnapshot = taxType?.TaxCode,
                            TaxRateSnapshot = taxType?.RatePercent,
                            PaymentMode = mode,
                            Status = PaymentStatuses.Active,
                            ReceiptNumber = $"{prefix}{next:D4}",
                            CollectedBy = collectedByUserId,
                            Remarks = string.IsNullOrWhiteSpace(req.Remarks) ? null : req.Remarks.Trim(),
                            CreatedAt = now,
                            UpdatedAt = now
                        };
                        var typeNames = await _repo.GetDueFeeTypeNamesAsync(plan.Select(p => p.Due.FeeDueId).ToList(), ct);   // snapshot: a later rename of the fee type never changes this receipt
                        for (var i = 0; i < plan.Count; i++)
                        {
                            var (due, part) = plan[i];
                            payment.Allocations.Add(new TbFeePaymentAllocation { FeeDueId = due.FeeDueId, AllocatedAmount = part, ConcessionAmount = perAllocation[i], FeeTypeNameSnapshot = typeNames[due.FeeDueId], CreatedAt = now });
                            due.AmountPaid += part;   // the discounted part counts as paid: a discounted installment is cleared
                            due.UpdatedAt = now;
                        }

                        await _repo.AddPaymentAsync(payment, ct);
                        await _repo.SaveChangesAsync(ct);
                        if (late.Rows.Count > 0)
                            await _lateFees!.InsertPaymentLateFeesAsync(schoolId, payment.PaymentId, late.Rows, ct);
                        // the receipt as it is NOW (after this payment moved the installments), kept so that a reprint never changes: written in the same transaction as the money
                        var receipt = await BuildReceiptAsync(schoolId, payment.PaymentId, ct);
                        if (receipt != null)
                        {
                            payment.ReceiptSnapshot = ReceiptSnapshot.Serialize(receipt);
                            await _repo.SaveChangesAsync(ct);
                        }
                        await tx.CommitAsync(ct);

                        return Result(201, "Payment recorded.", receipt);
                    }
                    catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } pg
                                                       && pg.ConstraintName == ReceiptConstraint && attempt < 2)
                    {
                        _logger.LogWarning(ex, "Receipt number collision for school {SchoolId}; retrying.", schoolId);   // the transaction rolls back on dispose
                        _repo.ClearTracking();
                    }
                }
                return Result<FeeReceiptDto>(409, "Could not allocate a receipt number. Nothing was recorded — please try again.", null);
            }
            catch (Exception ex) { return Error<FeeReceiptDto>(ex, "recording a fee payment"); }
        }

        /// <summary>
        /// Soft void: the payment stays (Voided, with who / when / why), its allocations stay as the audit trail, and what it had put against
        /// each installment is taken back off that installment's amount_paid, all in one transaction. Installment status is computed from
        /// amount_paid on every read, so the installment simply reads Overdue / Pending again: nothing else needs to be touched.
        /// This reverses the fee bookkeeping only; it does not move or track any cash. The tax of the payment is not reversed separately: the whole payment (fee and tax) is marked Voided and keeps its tax lines, so the voided receipt still prints them.
        /// </summary>
        public async Task<ApiResponse<PaymentSummaryDto>> VoidPaymentAsync(string? schoolId, long paymentId, long voidedByUserId, VoidPaymentRequest req, CancellationToken ct, bool isSchoolAdmin = false)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<PaymentSummaryDto>(400, TenantMessages.NoSchool, null);
            var reason = req.VoidReason?.Trim();
            if (string.IsNullOrEmpty(reason)) return Result<PaymentSummaryDto>(400, "A reason is required to void a payment.", null);

            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);

                // the payment first (so two voids of it can't run together), then the installments it touched
                var payment = await _repo.LockPaymentAsync(schoolId, paymentId, ct);
                if (payment == null) return Result<PaymentSummaryDto>(404, "Payment not found.", null);
                if (payment.Status == PaymentStatuses.Voided)
                    return Result<PaymentSummaryDto>(404, $"Payment {payment.ReceiptNumber} has already been voided, so it can't be voided again.", null);

                // stage 6: a receipt dated in an earlier month changes figures already reported (School Admin only, like every other finance entry), and money already paid back must be un-recorded first
                if (!FinanceRules.MayVoid(SchoolClock.DateOf(payment.PaymentDate), isSchoolAdmin, SchoolClock.Today())) return Result<PaymentSummaryDto>(403, "This receipt is dated in an earlier month: only a School Admin can void it.", null);
                if (await _repo.HasActiveRefundAsync(schoolId, paymentId, ct))
                    return Result<PaymentSummaryDto>(409, $"Payment {payment.ReceiptNumber} has an active refund. Void the refund first, then void the payment.", null);

                var allocations = await _repo.GetAllocationsAsync(paymentId, ct);
                var dues = await _repo.LockDuesAsync(schoolId, payment.StudentId, allocations.Select(a => a.FeeDueId).ToList(), ct);
                if (dues.Count != allocations.Select(a => a.FeeDueId).Distinct().Count())
                {
                    _logger.LogError("Payment {PaymentId} refers to installments that are missing; refusing to void", paymentId);
                    return Result<PaymentSummaryDto>(409, "This payment's installments could not all be found, so it can't be voided. Please contact support.", null);
                }

                var now = DateTime.UtcNow;
                foreach (var a in allocations)
                {
                    var due = dues.First(d => d.FeeDueId == a.FeeDueId);
                    if (due.AmountPaid < a.AllocatedAmount)
                    {
                        // can't happen unless the books were edited by hand: never push a total below zero
                        _logger.LogError("Voiding payment {PaymentId} would take installment {FeeDueId} below zero ({Paid} paid, {Allocated} to reverse)", paymentId, due.FeeDueId, due.AmountPaid, a.AllocatedAmount);
                        return Result<PaymentSummaryDto>(409, "The installment totals no longer match this payment, so it can't be voided automatically. Please contact support.", null);
                    }
                    due.AmountPaid -= a.AllocatedAmount;
                    due.UpdatedAt = now;
                }

                payment.Status = PaymentStatuses.Voided;
                payment.VoidedBy = voidedByUserId;
                payment.VoidedAt = now;
                payment.VoidReason = reason;
                payment.UpdatedAt = now;

                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                var voidedByName = await _repo.GetUserNameAsync(voidedByUserId, ct);
                var collectedBy = payment.CollectedBy is long u ? await _repo.GetUserNameAsync(u, ct) : null;
                return Result(200, $"Payment {payment.ReceiptNumber} voided.", new PaymentSummaryDto
                {
                    PaymentId = payment.PaymentId, ReceiptNumber = payment.ReceiptNumber, PaymentDate = payment.PaymentDate, Amount = payment.Amount,
                    FeeAmount = payment.FeeAmount, TaxName = payment.TaxNameSnapshot, TaxCode = payment.TaxCodeSnapshot, TaxRatePercent = payment.TaxRateSnapshot,
                    TaxAmount = payment.TaxAmount, TotalAmount = payment.Amount,
                    GrossAmount = payment.FeeAmount + payment.ConcessionAmount, NetFeeAmount = payment.FeeAmount,
                    ConcessionName = payment.ConcessionNameSnapshot, ConcessionCode = payment.ConcessionCodeSnapshot, ConcessionType = payment.ConcessionTypeSnapshot,
                    ConcessionValue = payment.ConcessionValueSnapshot, ConcessionAmount = payment.ConcessionAmount,
                    ConcessionReason = payment.ConcessionReason,
                    ConcessionAppliedByName = payment.ConcessionAppliedBy is long cab ? await _repo.GetUserNameAsync(cab, ct) : null,
                    PaymentMode = payment.PaymentMode, CollectedByName = collectedBy, Remarks = payment.Remarks, DueCount = allocations.Count,
                    Status = payment.Status, VoidedAt = payment.VoidedAt, VoidedByName = voidedByName, VoidReason = payment.VoidReason,
                    // a voided payment keeps its late fee line (the voided receipt prints what it was) but its late fee no longer counts as collected on any due
                    LateFee = await LateFeeOfAsync(schoolId, payment, staffView: true, ct)
                });
            }
            catch (Exception ex) { return Error<PaymentSummaryDto>(ex, "voiding a fee payment"); }
        }

        public async Task<ApiResponse<List<PaymentSummaryDto>>> GetPaymentsAsync(string? schoolId, string studentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<PaymentSummaryDto>>(400, TenantMessages.NoSchool, null);
            try
            {
                if (await _repo.GetStudentAsync(schoolId, studentId, ct) == null) return Result<List<PaymentSummaryDto>>(404, "Student not found.", null);
                var rows = await _repo.GetPaymentsAsync(schoolId, studentId, ct);
                var lateLines = _lateFees == null ? new List<PaymentLateFeeLineRow>() : await _lateFees.GetPaymentLateFeeLinesAsync(schoolId, rows.Where(r => r.Payment.LateFeeDecision == "APPLIED").Select(r => r.Payment.PaymentId).ToList(), ct);
                var lateNames = new Dictionary<long, string?>();
                foreach (var uid in rows.Where(r => r.Payment.LateFeeDecidedBy != null).Select(r => r.Payment.LateFeeDecidedBy!.Value).Distinct()) lateNames[uid] = await _repo.GetUserNameAsync(uid, ct);
                return Result(200, "Successfully fetched", rows.Select(r => new PaymentSummaryDto
                {
                    PaymentId = r.Payment.PaymentId, ReceiptNumber = r.Payment.ReceiptNumber, PaymentDate = r.Payment.PaymentDate,
                    Amount = r.Payment.Amount, FeeAmount = r.Payment.FeeAmount, TaxName = r.Payment.TaxNameSnapshot, TaxCode = r.Payment.TaxCodeSnapshot,
                    TaxRatePercent = r.Payment.TaxRateSnapshot, TaxAmount = r.Payment.TaxAmount, TotalAmount = r.Payment.Amount, PaymentMode = r.Payment.PaymentMode, CollectedByName = r.CollectedByName,
                    GrossAmount = r.Payment.FeeAmount + r.Payment.ConcessionAmount, NetFeeAmount = r.Payment.FeeAmount,
                    ConcessionName = r.Payment.ConcessionNameSnapshot, ConcessionCode = r.Payment.ConcessionCodeSnapshot, ConcessionType = r.Payment.ConcessionTypeSnapshot,
                    ConcessionValue = r.Payment.ConcessionValueSnapshot, ConcessionAmount = r.Payment.ConcessionAmount, ConcessionReason = r.Payment.ConcessionReason,
                    ConcessionAppliedByName = r.ConcessionAppliedByName,
                    Remarks = r.Payment.Remarks, DueCount = r.DueCount,
                    Status = r.Payment.Status, VoidedAt = r.Payment.VoidedAt, VoidedByName = r.VoidedByName, VoidReason = r.Payment.VoidReason,
                    LateFee = PaymentLateFee.Build(r.Payment, lateLines.Where(l => l.PaymentId == r.Payment.PaymentId).ToList(), r.Payment.LateFeeDecidedBy is long d ? lateNames.GetValueOrDefault(d) : null, staffView: true)
                }).ToList());
            }
            catch (Exception ex) { return Error<List<PaymentSummaryDto>>(ex, "fetching payment history"); }
        }

        public async Task<ApiResponse<List<ConcessionChoiceDto>>> GetConcessionChoicesAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<ConcessionChoiceDto>>(400, TenantMessages.NoSchool, null);
            try
            {
                var rows = await _repo.GetActiveConcessionsAsync(schoolId, ct);
                return Result(200, "Successfully fetched", rows.Select(c => new ConcessionChoiceDto
                {
                    ConcessionId = c.ConcessionId, ConcessionName = c.ConcessionName, ConcessionCode = c.ConcessionCode, ConcessionType = c.ConcessionType, Value = c.Value,
                    ApplicableFeeTypeId = c.ApplicableFeeTypeId, ApplicableFeeTypeName = c.ApplicableFeeTypeName
                }).ToList());
            }
            catch (Exception ex) { return Error<List<ConcessionChoiceDto>>(ex, "fetching the concessions for a payment"); }
        }

        public async Task<ApiResponse<FeeReceiptDto>> GetReceiptAsync(string? schoolId, long paymentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeReceiptDto>(400, TenantMessages.NoSchool, null);
            try
            {
                // 404 for another school's payment too
                var receipt = await BuildReceiptAsync(schoolId, paymentId, ct);
                return receipt == null ? Result<FeeReceiptDto>(404, "Payment not found.", null) : Result(200, "Successfully fetched", receipt);
            }
            catch (Exception ex) { return Error<FeeReceiptDto>(ex, "fetching a receipt"); }
        }

        public async Task<ApiResponse<FeeReceiptDto>> GetOwnReceiptAsync(string? schoolId, long userId, long paymentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeReceiptDto>(400, TenantMessages.NoSchool, null);
            try
            {
                // A Student login's org_user_id is the student id. Another student's payment answers 404, exactly like a payment that does not exist
                // (a 403 would confirm that the id is real, and receipt ids are small sequential numbers that could be walked).
                return await GetReceiptForStudentAsync(schoolId, await _repo.GetUserLoginIdAsync(schoolId, userId, ct) ?? "", paymentId, ct);
            }
            catch (Exception ex) { return Error<FeeReceiptDto>(ex, "fetching a student's own receipt"); }
        }

        /// <summary>A receipt of ONE student's own (Active) payment, in the own view (no concession reason, no waived late fee). 404 for any other student's payment. Only for a caller the access helper has cleared.</summary>
        public async Task<ApiResponse<FeeReceiptDto>> GetReceiptForStudentAsync(string? schoolId, string studentId, long paymentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeReceiptDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var payment = string.IsNullOrEmpty(studentId) ? null : await _repo.GetPaymentAsync(schoolId, paymentId, ct);
                // a voided receipt, and who voided it and why, is internal: the student's own fee view hides voided payments too
                if (payment == null || payment.StudentId != studentId || payment.Status != "Active") return Result<FeeReceiptDto>(404, "Payment not found.", null);
                var receipt = await BuildReceiptAsync(schoolId, paymentId, ct, staffView: false);   // the reason a concession was given is for staff, not for the student
                return receipt == null ? Result<FeeReceiptDto>(404, "Payment not found.", null) : Result(200, "Successfully fetched", receipt);
            }
            catch (Exception ex) { return Error<FeeReceiptDto>(ex, "fetching a student's own receipt"); }
        }

        private async Task<FeeReceiptDto?> BuildReceiptAsync(string schoolId, long paymentId, CancellationToken ct, bool staffView = true)
        {
            var payment = await _repo.GetPaymentAsync(schoolId, paymentId, ct);
            if (payment == null) return null;
            // a payment with a snapshot prints what it said when it was taken; only whether it has been voided since is read from today
            if (ReceiptSnapshot.Parse(payment.ReceiptSnapshot) is { } kept)
            {
                kept.Status = payment.Status; kept.VoidedAt = payment.VoidedAt; kept.VoidReason = payment.VoidReason;
                kept.VoidedByName = payment.VoidedBy is long by ? await _repo.GetUserNameAsync(by, ct) : null;
                if (!staffView) ReceiptSnapshot.ToOwnView(kept);
                return kept;
            }

            var school = await _repo.GetReceiptSchoolAsync(schoolId, ct);
            var student = await _repo.GetStudentAsync(schoolId, payment.StudentId, ct);
            var details = (await _repo.GetDueDetailsAsync(payment.Allocations.Select(a => a.FeeDueId).ToList(), ct)).ToDictionary(d => d.FeeDueId);
            // the class on a receipt is the student's class in the YEAR OF THE PAYMENT'S INSTALLMENTS (the latest year when one payment spans years), never "whatever year is current today"
            var years = details.Values.GroupBy(d => d.AcademicYearId).Select(g => g.First()).OrderBy(d => d.AcademicYearStart).ThenBy(d => d.AcademicYearId).ToList();
            var paymentYear = years.LastOrDefault();
            var enrollments = await _fees.GetEnrollmentsAsync(schoolId, payment.StudentId, ct);
            var enrollment = paymentYear == null ? null : enrollments.FirstOrDefault(e => e.AcademicYearId == paymentYear.AcademicYearId);
            var collectedBy = payment.CollectedBy is long u ? await _repo.GetUserNameAsync(u, ct) : null;

            // the concessions saved on the student for the year(s) this payment pays (given at admission): named on the receipt, with what they took off each installment
            var standing = new List<ReceiptStandingConcessionDto>();
            foreach (var y in years)
                foreach (var c in await _fees.GetAppliedConcessionsAsync(schoolId, payment.StudentId, y.AcademicYearId, ct))
                    if (!standing.Any(s => s.Name == c.ConcessionName && s.Type == c.ConcessionType && s.Value == c.Value && s.FeeTypeName == c.ApplicableFeeTypeName))
                        standing.Add(new ReceiptStandingConcessionDto { Name = c.ConcessionName, Type = c.ConcessionType, Value = c.Value, FeeTypeName = c.ApplicableFeeTypeName });

            return new FeeReceiptDto
            {
                PaymentId = payment.PaymentId, ReceiptNumber = payment.ReceiptNumber, PaymentDate = payment.PaymentDate, Amount = payment.Amount,
                FeeAmount = payment.FeeAmount, TaxName = payment.TaxNameSnapshot, TaxCode = payment.TaxCodeSnapshot, TaxRatePercent = payment.TaxRateSnapshot,
                TaxAmount = payment.TaxAmount, TotalAmount = payment.Amount,
                GrossAmount = payment.FeeAmount + payment.ConcessionAmount, NetFeeAmount = payment.FeeAmount,
                ConcessionName = payment.ConcessionNameSnapshot, ConcessionCode = payment.ConcessionCodeSnapshot, ConcessionType = payment.ConcessionTypeSnapshot,
                ConcessionValue = payment.ConcessionValueSnapshot, ConcessionAmount = payment.ConcessionAmount,
                ConcessionReason = staffView ? payment.ConcessionReason : null,
                ConcessionAppliedByName = staffView && payment.ConcessionAppliedBy is long cab ? await _repo.GetUserNameAsync(cab, ct) : null,
                PaymentMode = payment.PaymentMode, Remarks = payment.Remarks, CollectedByName = collectedBy,
                Status = payment.Status, VoidedAt = payment.VoidedAt, VoidReason = payment.VoidReason,
                VoidedByName = payment.VoidedBy is long vb ? await _repo.GetUserNameAsync(vb, ct) : null,
                LateFee = await LateFeeOfAsync(schoolId, payment, staffView, ct),
                School = new ReceiptSchoolDto
                {
                    Name = school?.SchoolName ?? string.Empty, Address = school?.Address, Phone = school?.Phone, Email = school?.Email, LogoUrl = school?.LogoUrl,
                    // the GSTIN belongs on a tax receipt only; a receipt without tax never carries it, and an empty one is not sent
                    Gstin = !string.IsNullOrWhiteSpace(payment.TaxNameSnapshot) && !string.IsNullOrWhiteSpace(school?.Gstin) ? school!.Gstin!.Trim() : null
                },
                StandingConcessions = standing,
                Student = new ReceiptStudentDto
                {
                    StudentId = payment.StudentId,
                    Name = student == null ? string.Empty : string.Join(' ', new[] { student.FirstName, student.MiddleName, student.LastName }.Where(p => !string.IsNullOrWhiteSpace(p))),
                    ClassName = enrollment?.ClassName, AcademicYearName = paymentYear?.AcademicYearName,
                    AcademicYearNames = years.Select(y => y.AcademicYearName).ToList()
                },
                Lines = payment.Allocations.OrderBy(a => details.TryGetValue(a.FeeDueId, out var d) ? d.DueDate : DateOnly.MaxValue).ThenBy(a => a.AllocationId)
                    .Where(a => details.ContainsKey(a.FeeDueId))
                    .Select(a =>
                    {
                        var d = details[a.FeeDueId];
                        return new ReceiptLineDto
                        {
                            FeeDueId = a.FeeDueId, FeeTypeName = string.IsNullOrWhiteSpace(a.FeeTypeNameSnapshot) ? d.FeeTypeName : a.FeeTypeNameSnapshot, AcademicYearName = d.AcademicYearName, FrequencyName = d.FrequencyName, DueDate = d.DueDate,
                            AmountDue = d.AmountDue, AllocatedAmount = a.AllocatedAmount, ConcessionAmount = a.ConcessionAmount, PaidToDate = d.AmountPaid,
                            // the installment is already the NET amount; the discount it carries is the item's concession share: allocated x concession / net
                            StandingDiscount = d.ItemNetAmount > 0 ? Math.Round(a.AllocatedAmount * d.ItemConcessionAmount / d.ItemNetAmount, 2) : 0m
                        };
                    }).ToList()
            };
        }

        // ================================================================== late fee at payment (5b)
        private sealed record LateDecision(string? Decision, decimal Amount, decimal TaxAmount, string? Note, string? Snapshot, List<LateFeeRowWrite> Rows, int ErrorCode = 0, string? Error = null);

        /// <summary>
        /// Works out the late fee of THIS payment from the dues it pays: each installment under the rule version in force on its due date, only fee types that version ticks, late beyond the grace days (the school's date in India), minus what non-voided payments already
        /// collected on that due. Nothing is charged when the rule is off or nothing is late. When the cashier waives it, a note of at least 5 characters is needed and who decided is recorded. Must be called
        /// inside the payment's transaction, after the receipt lock.
        /// </summary>
        private async Task<LateDecision> DecideLateFeeAsync(string schoolId, string studentId, List<(TbStudentFeeDue Due, decimal Amount)> plan, RecordPaymentRequest req, TbTaxType? taxType, CancellationToken ct)
        {
            var none = new LateDecision(null, 0m, 0m, null, null, new List<LateFeeRowWrite>());
            if (_lateFees == null || plan.Count == 0) return none;
            var versions = await _lateFees.GetVersionsAsync(schoolId, ct);
            if (versions.Count == 0) return none;
            var today = SchoolClock.Today();
            // each installment under the version in force on ITS due date (and only if that version ticks its fee type)
            var flagged = new Dictionary<long, (LateFeeDueRow Due, LateFeeVersionRow Version)>();
            foreach (var d in await _lateFees.GetDuesAsync(schoolId, studentId, plan.Select(p => p.Due.FeeDueId).ToList(), ct))
                if (LateFeeVersions.Charging(versions, d.DueDate, d.FeeTypeId) is { } found) flagged[d.FeeDueId] = (d, found);
            if (flagged.Count == 0) return none;
            var collected = (await _lateFees.GetCollectedAsync(schoolId, flagged.Keys.ToList(), ct)).ToDictionary(c => c.FeeDueId, c => c.Amount);

            var rows = new List<LateFeeRowWrite>();
            var snapLines = new List<LateFeeSnapshotLine>();
            var taxable = 0m;
            LateFeeVersionRow? first = null;
            foreach (var (due, applied) in plan)
            {
                if (!flagged.TryGetValue(due.FeeDueId, out var f)) continue;
                var (d, v) = f;
                var c = LateFeeMath.Charge(LateFeeVersions.Values(v), d.DueDate, today, applied, collected.GetValueOrDefault(due.FeeDueId));
                if (c == null) continue;
                first ??= v;
                if (v.TaxApplies) taxable += c.Amount;
                rows.Add(new LateFeeRowWrite
                {
                    FeeDueId = due.FeeDueId, Amount = c.Amount, DaysLate = c.DaysLate, DaysCharged = c.DaysCharged, BaseAmount = c.BaseAmount, ComputedTotal = c.ComputedTotal, AlreadyCollected = c.AlreadyCollected,
                    RuleVersionId = v.VersionId, RuleType = v.RuleType!, RuleAmount = v.Amount, RulePercent = v.Percent, GraceDays = v.GraceDays, CapPerDue = v.CapPerDue,
                });
                snapLines.Add(new LateFeeSnapshotLine
                {
                    FeeDueId = due.FeeDueId, FeeType = d.FeeTypeName, DueDate = d.DueDate.ToString("yyyy-MM-dd"), DaysLate = c.DaysLate, DaysCharged = c.DaysCharged, BaseAmount = c.BaseAmount, ComputedTotal = c.ComputedTotal, AlreadyCollected = c.AlreadyCollected, Amount = c.Amount,
                    Rule = new LateFeeSnapshotRule { VersionId = v.VersionId, RuleType = v.RuleType!, Amount = v.Amount, Percent = v.Percent, GraceDays = v.GraceDays, CapPerDue = v.CapPerDue, TaxApplies = v.TaxApplies },
                });
            }
            if (first == null) return none;   // nothing is late: nothing is recorded and nothing is required
            var total = rows.Sum(r => r.Amount);
            // the top figures are the first line's rule; each line carries its own (one payment can use several versions)
            var snapshot = PaymentLateFee.Serialize(new LateFeeSnapshot
            {
                RuleType = first.RuleType!, Amount = first.Amount, Percent = first.Percent, GraceDays = first.GraceDays, CapPerDue = first.CapPerDue, TaxApplies = taxable > 0,
                AsOf = today.ToString("yyyy-MM-dd"), Total = total, Lines = snapLines,
            });

            if (req.ApplyLateFee)
            {
                // tax only on the late fee of the installments whose version says so, with the tax type the cashier chose for this payment (its rate is already snapshotted on the payment)
                var tax = taxable > 0 && taxType != null ? TaxMath.TaxOn(taxable, taxType.RatePercent) : 0m;
                return new LateDecision("APPLIED", total, tax, null, snapshot, rows);
            }
            var note = req.LateFeeNote?.Trim();
            if (string.IsNullOrEmpty(note) || note.Length < 5)
                return new LateDecision(null, 0m, 0m, null, null, new List<LateFeeRowWrite>(), 400, $"A late fee of {total:0.00} would be charged. To waive it, write a note of at least 5 characters saying why.");
            return new LateDecision("WAIVED", 0m, 0m, note, snapshot, new List<LateFeeRowWrite>());
        }

        private async Task<PaymentLateFeeDto?> LateFeeOfAsync(string schoolId, TbFeePayment payment, bool staffView, CancellationToken ct)
        {
            if (payment.LateFeeDecision == null) return null;
            var lines = _lateFees == null || payment.LateFeeDecision != "APPLIED" ? new List<PaymentLateFeeLineRow>() : await _lateFees.GetPaymentLateFeeLinesAsync(schoolId, new[] { payment.PaymentId }, ct);
            var by = staffView && payment.LateFeeDecidedBy is long u ? await _repo.GetUserNameAsync(u, ct) : null;
            return PaymentLateFee.Build(payment, lines, by, staffView);
        }

        private static ApiResponse<T> Result<T>(int code, string message, T? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
