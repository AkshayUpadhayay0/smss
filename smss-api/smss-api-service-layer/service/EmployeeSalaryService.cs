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
    /// Salary revisions of one employee. A revision is never edited, only voided. Academic years play no part: a closed year does not block finance.
    /// Amounts are never written to the log.
    /// </summary>
    public class EmployeeSalaryService : IEmployeeSalaryService
    {
        private const string SameDateIndex = "uq_tb_employee_salaries_one_per_date";
        private readonly ISchoolPayrollRepository _repo;
        private readonly ILogger<EmployeeSalaryService> _logger;

        public EmployeeSalaryService(ISchoolPayrollRepository repo, ILogger<EmployeeSalaryService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<EmployeeSalaryDto>> GetAsync(string? schoolId, string employeeId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            try
            {
                var employee = await _repo.GetEmployeeAsync(schoolId, employeeId, ct);
                return employee == null ? Result(404, "Employee not found.", null) : Result(200, "Successfully fetched", await BuildAsync(schoolId, employee, ct));
            }
            catch (Exception ex) { return Error(ex, "fetching an employee's salary"); }
        }

        public async Task<ApiResponse<EmployeeSalaryDto>> AddRevisionAsync(string? schoolId, string employeeId, SalaryRevisionRequest request, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            var amount = request.MonthlyAmount ?? 0;
            if (SalaryRules.CheckAmount(amount) is { } badAmount) return Result(400, badAmount, null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);

                var employee = await _repo.GetEmployeeAsync(schoolId, employeeId, ct);
                if (employee == null) return Result(404, "Employee not found.", null);
                var existing = (await _repo.GetSalariesAsync(schoolId, employeeId, ct)).Where(s => s.Status == SalaryRules.Active).ToList();
                var effective = request.EffectiveFrom ?? (existing.Count == 0 ? employee.DateOfJoining : SchoolClock.Today());
                if (SalaryRules.CheckEffectiveFrom(effective, employee.DateOfJoining) is { } badDate) return Result(400, badDate, null);
                if (existing.Any(s => s.EffectiveFrom == effective)) return Result(409, SalaryRules.SameDateMessage(effective), null);

                var now = DateTime.UtcNow;
                await _repo.AddSalaryAsync(new TbEmployeeSalary
                {
                    SchoolId = schoolId, EmployeeId = employee.EmployeeId, MonthlyAmount = amount, EffectiveFrom = effective,
                    Note = Clean(request.Note), Status = SalaryRules.Active, RecordedBy = userId, CreatedAt = now, UpdatedAt = now
                }, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(201, "Salary saved.", await BuildAsync(schoolId, employee, ct));
            }
            catch (DbUpdateException ex) when ((ex.InnerException as PostgresException)?.ConstraintName == SameDateIndex)
            {
                return Result(409, "A salary with this effective date already exists.", null);
            }
            catch (Exception ex) { return Error(ex, "saving a salary revision"); }
        }

        public async Task<ApiResponse<EmployeeSalaryDto>> VoidRevisionAsync(string? schoolId, long salaryId, FinanceVoidRequest request, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            var reason = Clean(request.Reason);
            if (reason == null) return Result(400, "A reason is required to void a salary.", null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);

                var salary = await _repo.GetSalaryForUpdateAsync(schoolId, salaryId, ct);
                if (salary == null) return Result(404, "Salary not found.", null);
                if (salary.Status == SalaryRules.Voided) return Result(404, "This salary has already been voided.", null);

                // payments that used it keep their own copied amounts
                salary.Status = SalaryRules.Voided;
                salary.VoidedBy = userId;
                salary.UpdatedAt = DateTime.UtcNow;
                salary.VoidedAt = salary.UpdatedAt;
                salary.VoidReason = reason;
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                var employee = await _repo.GetEmployeeAsync(schoolId, salary.EmployeeId, ct);
                return Result(200, "Salary voided.", await BuildAsync(schoolId, employee!, ct));
            }
            catch (Exception ex) { return Error(ex, "voiding a salary revision"); }
        }

        private async Task<EmployeeSalaryDto> BuildAsync(string schoolId, PayrollEmployeeRow employee, CancellationToken ct)
        {
            var rows = await _repo.GetSalariesAsync(schoolId, employee.EmployeeId, ct);
            var names = await _repo.GetUserNamesAsync(rows.Select(r => r.RecordedBy).Concat(rows.Where(r => r.VoidedBy != null).Select(r => r.VoidedBy!.Value)).Distinct().ToList(), ct);
            SalaryRevisionDto Map(TbEmployeeSalary s) => new()
            {
                SalaryId = s.SalaryId, MonthlyAmount = s.MonthlyAmount, EffectiveFrom = s.EffectiveFrom, Note = s.Note, Status = s.Status,
                RecordedByName = names.GetValueOrDefault(s.RecordedBy), CreatedAt = s.CreatedAt,
                VoidedByName = s.VoidedBy is long v ? names.GetValueOrDefault(v) : null, VoidedAt = s.VoidedAt, VoidReason = s.VoidReason
            };
            var today = SchoolClock.Today();
            var current = SalaryRules.InForceOn(rows, today);
            var upcoming = rows.Where(s => s.Status == SalaryRules.Active && s.EffectiveFrom > today).OrderBy(s => s.EffectiveFrom).FirstOrDefault();
            return new EmployeeSalaryDto
            {
                EmployeeId = employee.EmployeeId,
                EmployeeName = string.Join(' ', new[] { employee.FirstName, employee.MiddleName, employee.LastName }.Where(p => !string.IsNullOrWhiteSpace(p))),
                DateOfJoining = employee.DateOfJoining,
                Current = current == null ? null : Map(current),
                Upcoming = upcoming == null ? null : Map(upcoming),
                History = rows.Select(Map).ToList()
            };
        }

        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static ApiResponse<EmployeeSalaryDto> Result(int code, string message, EmployeeSalaryDto? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<EmployeeSalaryDto> Error(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result(500, "Something went wrong. Please try again later.", null);
        }
    }
}
