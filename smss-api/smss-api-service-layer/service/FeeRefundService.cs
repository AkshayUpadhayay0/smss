using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Fee refunds. A refund is money OUT of its own, linked to a payment: it never edits the payment, its allocations, its receipt or the student's dues.
    /// The payment row is locked first (so two refunds of one payment queue, and the payment cannot be voided between the check and the write), then the school's
    /// finance lock for the voucher number: always in that order. Amount, date and mode are locked at recording; a mistake is voided with a reason.
    /// The controller lets only a School Admin in; nothing here lets a client choose the school, the student or the voucher number.
    /// </summary>
    public class FeeRefundService : IFeeRefundService
    {
        private readonly IFeeRefundRepository _repo;
        private readonly ILogger<FeeRefundService> _logger;

        public FeeRefundService(IFeeRefundRepository repo, ILogger<FeeRefundService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<FeeRefundDto>> CreateAsync(string? schoolId, long paymentId, FeeRefundRequest req, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeRefundDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            if (FinanceRules.CheckAmount(req.Amount ?? 0) is { } badAmount) return Result<FeeRefundDto>(400, badAmount, null);
            if (FinanceRules.CheckDate(req.Date, today) is { } badDate) return Result<FeeRefundDto>(400, badDate, null);
            if (PaymentModes.Canonical(req.PaymentMode) is not { } mode) return Result<FeeRefundDto>(400, $"Payment mode must be one of: {string.Join(", ", PaymentModes.All)}.", null);
            if (Clean(req.Reason) is not { } reason) return Result<FeeRefundDto>(400, "A reason is required for a refund.", null);
            if (req.RequestId is not { } requestId || requestId == Guid.Empty) return Result<FeeRefundDto>(400, "Request id is required.", null);
            var amount = req.Amount!.Value;
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);

                // the payment first; another school's payment is "not found", like every other id
                var payment = await _repo.LockPaymentAsync(schoolId, paymentId, ct);
                if (payment == null) return Result<FeeRefundDto>(404, "Payment not found.", null);
                await _repo.LockFinanceAsync(schoolId, ct);

                // the same submit sent twice (double click, retry) is one refund
                if (await _repo.GetByRequestAsync(schoolId, requestId, ct) is { } saved)
                {
                    if (saved.PaymentId != paymentId) return Result<FeeRefundDto>(409, "This request was already used for another payment.", null);
                    return Result(200, $"{saved.VoucherNumber} is already saved.", await OneAsync(schoolId, saved.RefundId, ct));
                }

                if (payment.Status == PaymentStatuses.Voided)
                    return Result<FeeRefundDto>(409, $"Payment {payment.ReceiptNumber} was voided: a voided payment can't be refunded.", null);
                if (req.Date < SchoolClock.DateOf(payment.PaymentDate))
                    return Result<FeeRefundDto>(400, "The refund can't be dated before the payment.", null);

                if (payment.Amount <= 0) return Result<FeeRefundDto>(409, $"Payment {payment.ReceiptNumber} had no money paid, so there is nothing to refund.", null);
                var refunded = await _repo.GetActiveRefundedAsync(schoolId, paymentId, ct);
                var room = payment.Amount - refunded;
                if (amount > room)
                    return Result<FeeRefundDto>(409, room <= 0
                        ? $"Payment {payment.ReceiptNumber} has already been refunded in full."
                        : $"At most {room:0.00} can still be refunded on payment {payment.ReceiptNumber} (paid {payment.Amount:0.00}, refunded {refunded:0.00}).", null);

                var prefix = $"RFD-{today.Year}-";
                var now = DateTime.UtcNow;
                var refund = new TbFeeRefund
                {
                    SchoolId = schoolId, PaymentId = paymentId, StudentId = payment.StudentId, Amount = amount, RefundDate = req.Date!.Value, PaymentMode = mode,
                    Reference = Clean(req.Reference), Reason = reason, RequestId = requestId,
                    VoucherNumber = $"{prefix}{await _repo.GetMaxVoucherSequenceAsync(schoolId, prefix, ct) + 1:D4}",
                    Status = PaymentStatuses.Active, RecordedBy = userId, CreatedAt = now, UpdatedAt = now
                };
                await _repo.AddAsync(refund, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                _logger.LogInformation("Refund {Voucher} of {Amount} on payment {PaymentId} of school {SchoolId} recorded by user {UserId}", refund.VoucherNumber, amount, paymentId, schoolId, userId);
                return Result(201, $"Refund saved: {refund.VoucherNumber}.", await OneAsync(schoolId, refund.RefundId, ct));
            }
            catch (Exception ex) { return Error<FeeRefundDto>(ex, "recording a refund"); }
        }

        public async Task<ApiResponse<FeeRefundDto>> VoidAsync(string? schoolId, long refundId, FinanceVoidRequest req, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeRefundDto>(400, TenantMessages.NoSchool, null);
            if (Clean(req.Reason) is not { } reason) return Result<FeeRefundDto>(400, "A reason is required to void a refund.", null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                var known = await _repo.GetRowAsync(schoolId, refundId, ct);
                if (known == null) return Result<FeeRefundDto>(404, "Refund not found.", null);

                // the payment lock first, as when refunding: a void gives room back, and a refund being recorded must see it or not, never half
                await _repo.LockPaymentAsync(schoolId, known.Refund.PaymentId, ct);
                await _repo.LockFinanceAsync(schoolId, ct);
                var refund = await _repo.GetAsync(schoolId, refundId, ct);
                if (refund == null) return Result<FeeRefundDto>(404, "Refund not found.", null);
                if (refund.Status == PaymentStatuses.Voided) return Result<FeeRefundDto>(404, $"{refund.VoucherNumber} has already been voided.", null);

                refund.Status = PaymentStatuses.Voided;
                refund.VoidedBy = userId;
                refund.UpdatedAt = DateTime.UtcNow;
                refund.VoidedAt = refund.UpdatedAt;
                refund.VoidReason = reason;
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(200, $"{refund.VoucherNumber} voided.", await OneAsync(schoolId, refundId, ct));
            }
            catch (Exception ex) { return Error<FeeRefundDto>(ex, "voiding a refund"); }
        }

        public async Task<ApiResponse<FeeRefundPageDto>> ListAsync(string? schoolId, DateOnly? from, DateOnly? to, string? studentId, long? paymentId, string? status, string? search, int page, int pageSize, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeRefundPageDto>(400, TenantMessages.NoSchool, null);
            string? canonicalStatus = null;
            if (Clean(status) is { } asked && (canonicalStatus = new[] { PaymentStatuses.Active, PaymentStatuses.Voided }.FirstOrDefault(s => s.Equals(asked, StringComparison.OrdinalIgnoreCase))) == null)
                return Result<FeeRefundPageDto>(400, "Status must be Active or Voided.", null);
            if (from != null && to != null && from > to) return Result<FeeRefundPageDto>(400, "The start date is after the end date.", null);
            page = Math.Clamp(page, 1, 100_000);
            pageSize = Math.Clamp(pageSize, 1, 100);
            try
            {
                var (items, count, total) = await _repo.ListAsync(schoolId, new RefundFilter(from, to, Clean(studentId), paymentId, canonicalStatus, Clean(search)), (page - 1) * pageSize, pageSize, ct);
                return Result(200, "Successfully fetched", new FeeRefundPageDto { Items = await MapAsync(schoolId, items, ct), TotalCount = count, Page = page, PageSize = pageSize, ActiveTotal = total });
            }
            catch (Exception ex) { return Error<FeeRefundPageDto>(ex, "listing refunds"); }
        }

        public async Task<ApiResponse<FeeRefundDto>> GetAsync(string? schoolId, long refundId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FeeRefundDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var row = await _repo.GetRowAsync(schoolId, refundId, ct);
                return row == null ? Result<FeeRefundDto>(404, "Refund not found.", null) : Result(200, "Successfully fetched", (await MapAsync(schoolId, new List<RefundRow> { row }, ct))[0]);
            }
            catch (Exception ex) { return Error<FeeRefundDto>(ex, "fetching a refund"); }
        }

        private async Task<FeeRefundDto> OneAsync(string schoolId, long refundId, CancellationToken ct) =>
            (await MapAsync(schoolId, new List<RefundRow> { (await _repo.GetRowAsync(schoolId, refundId, ct))! }, ct))[0];

        private async Task<List<FeeRefundDto>> MapAsync(string schoolId, List<RefundRow> rows, CancellationToken ct)
        {
            var names = await _repo.GetUserNamesAsync(rows.Select(r => r.Refund.RecordedBy).Concat(rows.Where(r => r.Refund.VoidedBy != null).Select(r => r.Refund.VoidedBy!.Value)).Distinct().ToList(), ct);
            var totals = (await _repo.GetActiveTotalsAsync(schoolId, rows.Select(r => r.Refund.PaymentId).Distinct().ToList(), ct)).ToDictionary(t => t.PaymentId, t => t.Refunded);
            return rows.Select(r => new FeeRefundDto
            {
                RefundId = r.Refund.RefundId, VoucherNumber = r.Refund.VoucherNumber, PaymentId = r.Refund.PaymentId, ReceiptNumber = r.ReceiptNumber, PaymentAmount = r.PaymentAmount,
                StudentId = r.Refund.StudentId, StudentName = r.StudentName, AdmissionNumber = r.AdmissionNumber, Amount = r.Refund.Amount, Date = r.Refund.RefundDate,
                PaymentMode = r.Refund.PaymentMode, Reference = r.Refund.Reference, Reason = r.Refund.Reason, Status = r.Refund.Status,
                RecordedByName = names.GetValueOrDefault(r.Refund.RecordedBy), CreatedAt = r.Refund.CreatedAt,
                VoidedByName = r.Refund.VoidedBy is long v ? names.GetValueOrDefault(v) : null, VoidedAt = r.Refund.VoidedAt, VoidReason = r.Refund.VoidReason,
                PaymentRefundable = r.PaymentAmount - totals.GetValueOrDefault(r.Refund.PaymentId)
            }).ToList();
        }

        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static ApiResponse<T> Result<T>(int code, string message, T? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
