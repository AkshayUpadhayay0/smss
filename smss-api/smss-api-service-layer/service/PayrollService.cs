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
    /// <summary>
    /// Monthly payroll (Docs/school-finance-design.md). The School Admin and the Accountant pay and void, with two limits on a caller who is not a School Admin:
    /// they can't mark their OWN salary paid or void their own salary payment, and they can't void an entry dated in an earlier month. No automatic pro-rating. Closed academic years play no part.
    /// </summary>
    public class PayrollService : IPayrollService
    {
        private const string OneActiveIndex = "uq_tb_salary_payments_one_active_per_month";
        public const string OwnSalaryMessage = "You can't mark your own salary as paid. Ask the School Admin.";
        public const string OwnVoidMessage = "You can't void your own salary payment. Ask the School Admin.";
        public const string NotSetMessage = "Salary not set for this month. Add a salary that is effective by the end of the month.";
        public const string AlreadyPaidMessage = "This month's salary is already marked paid for this employee.";
        public const string EarlierMonthVoidMessage = "This entry is dated in an earlier month: only a School Admin can void it.";

        private readonly ISchoolPayrollRepository _repo;
        private readonly ILogger<PayrollService> _logger;

        public PayrollService(ISchoolPayrollRepository repo, ILogger<PayrollService> logger) { _repo = repo; _logger = logger; }

        // ---------------------------------------------------------------- the month
        public async Task<ApiResponse<PayrollMonthDto>> GetMonthAsync(string? schoolId, int month, int year, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<PayrollMonthDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            if (CheckPeriod(month, year, today) is { } bad) return Result<PayrollMonthDto>(400, bad, null);
            try
            {
                var activeId = await ActiveIdAsync(ct);
                var ownId = await _repo.GetUserLoginIdAsync(schoolId, userId, ct);
                var first = new DateOnly(year, month, 1);
                var last = first.AddMonths(1).AddDays(-1);

                var payments = await _repo.GetPaymentsForPeriodAsync(schoolId, year, month, ct);
                var byEmployee = payments.ToLookup(p => p.EmployeeId);
                var salaries = (await _repo.GetActiveSalariesAsync(schoolId, ct)).ToLookup(s => s.EmployeeId);
                var names = await _repo.GetUserNamesAsync(payments.Select(p => p.RecordedBy).Concat(payments.Where(p => p.VoidedBy != null).Select(p => p.VoidedBy!.Value)).Distinct().ToList(), ct);

                var dto = new PayrollMonthDto { Month = month, Year = year };
                foreach (var e in await _repo.GetEmployeesAsync(schoolId, ct))
                {
                    var own = byEmployee[e.EmployeeId].ToList();
                    var inWindow = e.DateOfJoining <= last && (e.DateOfLeaving == null || e.DateOfLeaving >= first);
                    if (!inWindow && own.Count == 0) continue;

                    var paid = own.FirstOrDefault(p => p.Status == SalaryRules.Active);
                    var asOf = e.DateOfLeaving is { } left && left < last ? left : last;
                    var salary = SalaryRules.InForceOn(salaries[e.EmployeeId], asOf);
                    var row = new PayrollRowDto
                    {
                        EmployeeId = e.EmployeeId, EmployeeName = Name(e), DesignationName = e.DesignationName,
                        SalaryAmount = salary?.MonthlyAmount, IsOwn = IsOwn(ownId, e.EmployeeId),
                        Payment = paid == null ? null : Map(paid, names, isSchoolAdmin, today, IsOwn(ownId, e.EmployeeId)),
                        VoidedPayments = own.Where(p => p.Status == SalaryRules.Voided).Select(p => Map(p, names, isSchoolAdmin, today, false)).ToList()
                    };

                    if (e.DateOfJoining > first && e.DateOfJoining <= last) row.Notices.Add($"Joined on {e.DateOfJoining:dd MMM yyyy}");
                    if (e.DateOfLeaving is { } l && l >= first && l < last) row.Notices.Add($"Left on {l:dd MMM yyyy}");
                    if (salary != null && salary.EffectiveFrom > first && SalaryRules.InForceOn(salaries[e.EmployeeId], salary.EffectiveFrom.AddDays(-1)) is { } before)
                        row.Notices.Add($"Salary changed on {salary.EffectiveFrom:dd MMM yyyy} (was {before.MonthlyAmount:0.00})");

                    var blocked = BlockedReason(e, activeId);
                    if (paid != null) row.Status = "Paid";
                    else if (!inWindow) { row.Status = "Blocked"; row.BlockedReason = "This month is outside the employee's joining and leaving dates."; }
                    else if (blocked != null) { row.Status = "Blocked"; row.BlockedReason = blocked; }
                    else if (salary == null) { row.Status = "NotSet"; row.BlockedReason = NotSetMessage; }
                    else
                    {
                        row.Status = "Unpaid";
                        if (row.IsOwn && !isSchoolAdmin) row.BlockedReason = OwnSalaryMessage;
                        else row.CanPay = true;
                    }
                    dto.Rows.Add(row);
                }

                dto.PaidCount = dto.Rows.Count(r => r.Status == "Paid");
                dto.PaidAmount = dto.Rows.Sum(r => r.Payment?.Amount ?? 0);
                dto.UnpaidCount = dto.Rows.Count(r => r.Status == "Unpaid");
                dto.UnpaidAmount = dto.Rows.Where(r => r.Status == "Unpaid").Sum(r => r.SalaryAmount ?? 0);
                dto.SalaryNotSetCount = dto.Rows.Count(r => r.Status == "NotSet");
                dto.VoidedAfterMonthCount = payments.Count(p => p.VoidedAt is { } at && MonthOf(SchoolClock.DateOf(at)) > MonthOf(p.PaymentDate));
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<PayrollMonthDto>(ex, "fetching a payroll month"); }
        }

        // ---------------------------------------------------------------- pay
        public async Task<ApiResponse<SalaryPaymentDto>> PayAsync(string? schoolId, PaySalaryRequest req, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SalaryPaymentDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            var month = req.Month ?? 0;
            var year = req.Year ?? 0;
            if (CheckPeriod(month, year, today) is { } badPeriod) return Result<SalaryPaymentDto>(400, badPeriod, null);
            if (CheckDateAndMode(req.PaymentDate, req.PaymentMode, today) is { } badHeader) return Result<SalaryPaymentDto>(400, badHeader, null);
            var amount = req.Amount ?? 0;
            if (amount <= 0 || amount > SalaryRules.MaxAmount || decimal.Round(amount, 2) != amount)
                return Result<SalaryPaymentDto>(400, "Amount must be greater than 0, with at most 2 decimal places.", null);
            var employeeId = req.EmployeeId?.Trim() ?? "";
            try
            {
                var activeId = await ActiveIdAsync(ct);

                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);

                var e = await _repo.GetEmployeeAsync(schoolId, employeeId, ct);
                if (e == null) return Result<SalaryPaymentDto>(404, "Employee not found.", null);
                if (!isSchoolAdmin && IsOwn(await _repo.GetUserLoginIdAsync(schoolId, userId, ct), e.EmployeeId))
                    return Result<SalaryPaymentDto>(403, OwnSalaryMessage, null);

                var first = new DateOnly(year, month, 1);
                var last = first.AddMonths(1).AddDays(-1);
                if (e.DateOfJoining > last) return Result<SalaryPaymentDto>(409, "The employee had not joined yet in this month.", null);
                if (e.DateOfLeaving is { } left && left < first) return Result<SalaryPaymentDto>(409, "The employee had already left before this month.", null);
                if (BlockedReason(e, activeId) is { } blocked) return Result<SalaryPaymentDto>(409, blocked, null);
                if (await _repo.HasActivePaymentAsync(schoolId, e.EmployeeId, year, month, ct))
                    return Result<SalaryPaymentDto>(409, AlreadyPaidMessage, null);

                var asOf = e.DateOfLeaving is { } d && d < last ? d : last;
                var salary = SalaryRules.InForceOn(await _repo.GetSalariesAsync(schoolId, e.EmployeeId, ct), asOf);
                if (salary == null) return Result<SalaryPaymentDto>(409, NotSetMessage, null);
                var note = Clean(req.DifferenceNote);
                if (amount != salary.MonthlyAmount && note == null)
                    return Result<SalaryPaymentDto>(400, "The amount is different from the monthly salary: add a note saying why.", null);

                var prefix = $"SAL-{today.Year}-";
                var now = DateTime.UtcNow;
                var payment = new TbSalaryPayment
                {
                    SchoolId = schoolId, EmployeeId = e.EmployeeId, VehicleId = await _repo.GetDriverVehicleAsync(schoolId, e.EmployeeId, ct), PeriodMonth = month, PeriodYear = year,
                    SalaryId = salary.SalaryId, SalaryAmount = salary.MonthlyAmount, Amount = amount, DifferenceNote = note,
                    PaymentDate = req.PaymentDate!.Value, PaymentMode = SalaryRules.CanonicalMode(req.PaymentMode)!,
                    Reference = Clean(req.Reference), Remarks = Clean(req.Remarks),
                    EmployeeNameSnapshot = Name(e), DesignationSnapshot = e.DesignationName,   // what the slip will print, whatever the employee is called later
                    VoucherNumber = $"{prefix}{await _repo.GetMaxVoucherSequenceAsync(schoolId, prefix, ct) + 1:D4}",
                    Status = SalaryRules.Active, RecordedBy = userId, CreatedAt = now, UpdatedAt = now
                };
                await _repo.AddPaymentAsync(payment, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                var names = await _repo.GetUserNamesAsync(new[] { userId }, ct);
                return Result(201, "Salary marked paid.", Map(payment, names, isSchoolAdmin, today, IsOwn(await _repo.GetUserLoginIdAsync(schoolId, userId, ct), payment.EmployeeId)));
            }
            catch (DbUpdateException ex) when ((ex.InnerException as PostgresException)?.ConstraintName == OneActiveIndex)
            {
                return Result<SalaryPaymentDto>(409, AlreadyPaidMessage, null);
            }
            catch (Exception ex) { return Error<SalaryPaymentDto>(ex, "marking a salary paid"); }
        }

        /// <summary>Each salary is its own record in its own transaction: one row failing never undoes or stops the others, and every row's result is reported.</summary>
        public async Task<ApiResponse<BulkPayResultDto>> PayBulkAsync(string? schoolId, BulkPaySalaryRequest req, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<BulkPayResultDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            if (CheckPeriod(req.Month ?? 0, req.Year ?? 0, today) is { } badPeriod) return Result<BulkPayResultDto>(400, badPeriod, null);
            if (CheckDateAndMode(req.PaymentDate, req.PaymentMode, today) is { } badHeader) return Result<BulkPayResultDto>(400, badHeader, null);
            var items = req.Items ?? new List<BulkPayItemRequest>();
            if (items.Count is 0 or > 200) return Result<BulkPayResultDto>(400, "Choose between 1 and 200 employees.", null);

            var result = new BulkPayResultDto();
            foreach (var item in items)
            {
                _repo.ClearTracking();   // a failed row must not leave its unsaved entity behind for the next one
                var r = await PayAsync(schoolId, new PaySalaryRequest
                {
                    EmployeeId = item.EmployeeId, Month = req.Month, Year = req.Year, Amount = item.Amount, DifferenceNote = item.DifferenceNote,
                    PaymentDate = req.PaymentDate, PaymentMode = req.PaymentMode, Reference = req.Reference
                }, userId, isSchoolAdmin, ct);
                result.Results.Add(new BulkPayRowResultDto { EmployeeId = item.EmployeeId ?? "", Paid = r.Status, Message = r.Message, VoucherNumber = r.Data?.VoucherNumber });
            }
            result.PaidCount = result.Results.Count(x => x.Paid);
            result.FailedCount = result.Results.Count - result.PaidCount;
            return Result(200, result.FailedCount == 0 ? $"{result.PaidCount} marked paid." : $"{result.PaidCount} marked paid, {result.FailedCount} not paid.", result);
        }

        // ---------------------------------------------------------------- void
        public async Task<ApiResponse<SalaryPaymentDto>> VoidAsync(string? schoolId, long salaryPaymentId, FinanceVoidRequest req, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SalaryPaymentDto>(400, TenantMessages.NoSchool, null);
            var reason = Clean(req.Reason);
            if (reason == null) return Result<SalaryPaymentDto>(400, "A reason is required to void a salary payment.", null);
            try
            {
                var today = SchoolClock.Today();
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);

                var payment = await _repo.GetPaymentForUpdateAsync(schoolId, salaryPaymentId, ct);
                if (payment == null) return Result<SalaryPaymentDto>(404, "Salary payment not found.", null);
                if (payment.Status == SalaryRules.Voided) return Result<SalaryPaymentDto>(404, $"{payment.VoucherNumber} has already been voided.", null);
                if (!isSchoolAdmin && IsOwn(await _repo.GetUserLoginIdAsync(schoolId, userId, ct), payment.EmployeeId)) return Result<SalaryPaymentDto>(403, OwnVoidMessage, null);
                if (!isSchoolAdmin && MonthOf(payment.PaymentDate) < MonthOf(today)) return Result<SalaryPaymentDto>(403, EarlierMonthVoidMessage, null);

                payment.Status = SalaryRules.Voided;
                payment.VoidedBy = userId;
                payment.UpdatedAt = DateTime.UtcNow;
                payment.VoidedAt = payment.UpdatedAt;
                payment.VoidReason = reason;
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                var names = await _repo.GetUserNamesAsync(new[] { userId, payment.RecordedBy }.Distinct().ToList(), ct);
                return Result(200, $"{payment.VoucherNumber} voided.", Map(payment, names, isSchoolAdmin, today, false));
            }
            catch (Exception ex) { return Error<SalaryPaymentDto>(ex, "voiding a salary payment"); }
        }

        // ---------------------------------------------------------------- slip
        public async Task<ApiResponse<SalarySlipDto>> GetSlipAsync(string? schoolId, long salaryPaymentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SalarySlipDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var payment = await _repo.GetPaymentForUpdateAsync(schoolId, salaryPaymentId, ct);
                if (payment == null) return Result<SalarySlipDto>(404, "Salary payment not found.", null);
                if (payment.Status != SalaryRules.Active) return Result<SalarySlipDto>(409, $"{payment.VoucherNumber} was voided: there is no salary slip for it.", null);
                var employee = await _repo.GetEmployeeAsync(schoolId, payment.EmployeeId, ct);
                var school = await _repo.GetSchoolAsync(schoolId, ct);
                if (employee == null || school == null) return Result<SalarySlipDto>(404, "Salary payment not found.", null);
                return Result(200, "Successfully fetched", new SalarySlipDto
                {
                    SalaryPaymentId = payment.SalaryPaymentId, VoucherNumber = payment.VoucherNumber, Month = payment.PeriodMonth, Year = payment.PeriodYear,
                    SchoolName = school.SchoolName, SchoolAddress = Address(school), SchoolPhone = school.MobileNumber, SchoolEmail = school.Email,
                    EmployeeId = employee.EmployeeId, EmployeeName = payment.EmployeeNameSnapshot ?? Name(employee), DesignationName = payment.DesignationSnapshot ?? employee.DesignationName, DateOfJoining = employee.DateOfJoining,
                    SalaryAmount = payment.SalaryAmount, Amount = payment.Amount, DifferenceNote = payment.DifferenceNote,
                    PaymentDate = payment.PaymentDate, PaymentMode = payment.PaymentMode, Reference = payment.Reference
                });
            }
            catch (Exception ex) { return Error<SalarySlipDto>(ex, "building a salary slip"); }
        }

        // ---------------------------------------------------------------- helpers
        private async Task<int> ActiveIdAsync(CancellationToken ct) =>
            await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct) ?? throw new InvalidOperationException("Status 'Active' is missing in lut_status");

        private static string? CheckPeriod(int month, int year, DateOnly today)
        {
            if (month is < 1 or > 12 || year is < 2000 or > 2100) return "Choose a valid month and year.";
            return new DateOnly(year, month, 1) > MonthOf(today) ? "Salary can't be paid for a future month." : null;
        }

        private static string? CheckDateAndMode(DateOnly? date, string? mode, DateOnly today)
        {
            if (date == null) return "Payment date is required.";
            if (date > today) return "Payment date can't be in the future.";
            if (date.Value.Year < 2000) return "Payment date is too far in the past.";
            return SalaryRules.CanonicalMode(mode) == null ? $"Payment mode must be one of: {string.Join(", ", SalaryRules.PaymentModes)}." : null;
        }

        /// <summary>
        /// A date of leaving opens the months up to it, whatever the employee's status is today (the final salary must stay payable). Without one, an inactive,
        /// resigned, terminated or retired employee is not paid until the date is set or they are reactivated. On Leave is payable.
        /// </summary>
        private static string? BlockedReason(PayrollEmployeeRow e, int activeStatusId) =>
            e.DateOfLeaving == null && (e.StatusId != activeStatusId || e.EmploymentStatusBlocksLogin)
                ? "This employee is inactive or has left. Set the date of leaving or reactivate them."
                : null;

        /// <summary>The same one line the fee receipt prints.</summary>
        private static string? Address(TbSchools s)
        {
            var line = string.Join(", ", new[] { s.AddressLine1, s.AddressLine2, s.Pincode }.Where(p => !string.IsNullOrWhiteSpace(p)));
            return line.Length == 0 ? null : line;
        }

        private static DateOnly MonthOf(DateOnly d) => new(d.Year, d.Month, 1);
        private static bool IsOwn(string? loginId, string employeeId) => string.Equals(loginId, employeeId, StringComparison.OrdinalIgnoreCase);
        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
        private static string Name(PayrollEmployeeRow e) => string.Join(' ', new[] { e.FirstName, e.MiddleName, e.LastName }.Where(p => !string.IsNullOrWhiteSpace(p)));

        private static SalaryPaymentDto Map(TbSalaryPayment p, Dictionary<long, string> names, bool isSchoolAdmin, DateOnly today, bool isOwn) => new()
        {
            SalaryPaymentId = p.SalaryPaymentId, VoucherNumber = p.VoucherNumber, Amount = p.Amount, SalaryAmount = p.SalaryAmount, DifferenceNote = p.DifferenceNote,
            PaymentDate = p.PaymentDate, PaymentMode = p.PaymentMode, Reference = p.Reference, Remarks = p.Remarks, Status = p.Status,
            RecordedByName = names.GetValueOrDefault(p.RecordedBy), VoidedByName = p.VoidedBy is long v ? names.GetValueOrDefault(v) : null,
            VoidedAt = p.VoidedAt, VoidReason = p.VoidReason,
            CanVoid = p.Status == SalaryRules.Active && (isSchoolAdmin || (!isOwn && MonthOf(p.PaymentDate) >= MonthOf(today)))
        };

        private static ApiResponse<T> Result<T>(int code, string message, T? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
