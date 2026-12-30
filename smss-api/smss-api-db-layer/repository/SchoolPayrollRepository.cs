using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class SchoolPayrollRepository : ISchoolPayrollRepository
    {
        private const string Active = "Active";
        private readonly dbContext _db;
        public SchoolPayrollRepository(dbContext db) => _db = db;

        public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct) => _db.Database.BeginTransactionAsync(ct);
        public Task LockFinanceAsync(string schoolId, CancellationToken ct) => _db.LockSchoolFinanceAsync(schoolId, ct);

        public Task<int?> GetStatusIdByNameAsync(string statusName, string statusType, CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == statusName && s.Stype == statusType).Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);

        private IQueryable<PayrollEmployeeRow> Employees(string schoolId, string? employeeId) =>
            from e in _db.Employees.AsNoTracking()
            where e.SchoolId == schoolId && (employeeId == null || e.EmployeeId == employeeId)
            join d in _db.EmployeeDesignations.AsNoTracking() on e.DesignationId equals d.DesignationId
            join es in _db.LutEmploymentStatuses.AsNoTracking() on e.EmploymentStatusId equals es.EmploymentStatusId
            orderby e.FirstName, e.LastName, e.EmployeeId
            select new PayrollEmployeeRow(e.EmployeeId, e.FirstName, e.MiddleName, e.LastName, d.DesignationName,
                e.DateOfJoining, e.DateOfLeaving, e.StatusId, es.BlocksLogin);

        public Task<PayrollEmployeeRow?> GetEmployeeAsync(string schoolId, string employeeId, CancellationToken ct) => Employees(schoolId, employeeId).FirstOrDefaultAsync(ct);
        public Task<List<PayrollEmployeeRow>> GetEmployeesAsync(string schoolId, CancellationToken ct) => Employees(schoolId, null).ToListAsync(ct);

        public Task<List<TbEmployeeSalary>> GetSalariesAsync(string schoolId, string employeeId, CancellationToken ct) =>
            _db.EmployeeSalaries.AsNoTracking().Where(s => s.SchoolId == schoolId && s.EmployeeId == employeeId)
                .OrderByDescending(s => s.EffectiveFrom).ThenByDescending(s => s.SalaryId).ToListAsync(ct);

        public Task<List<TbEmployeeSalary>> GetActiveSalariesAsync(string schoolId, CancellationToken ct) =>
            _db.EmployeeSalaries.AsNoTracking().Where(s => s.SchoolId == schoolId && s.Status == Active).ToListAsync(ct);

        public Task<TbEmployeeSalary?> GetSalaryForUpdateAsync(string schoolId, long salaryId, CancellationToken ct) =>
            _db.EmployeeSalaries.FirstOrDefaultAsync(s => s.SchoolId == schoolId && s.SalaryId == salaryId, ct);

        public async Task AddSalaryAsync(TbEmployeeSalary salary, CancellationToken ct) => await _db.EmployeeSalaries.AddAsync(salary, ct);

        public async Task<List<SalaryRegisterRow>> GetPaidBetweenAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct)
        {
            var payments = await _db.SalaryPayments.AsNoTracking()
                .Where(p => p.SchoolId == schoolId && p.Status == Active && p.PaymentDate >= from && p.PaymentDate <= to)
                .OrderBy(p => p.PaymentDate).ThenBy(p => p.SalaryPaymentId).ToListAsync(ct);
            var employees = (await GetEmployeesAsync(schoolId, ct)).ToDictionary(e => e.EmployeeId);
            return payments.Select(p => new SalaryRegisterRow(p, employees[p.EmployeeId])).ToList();
        }

        public Task<TbSchools?> GetSchoolAsync(string schoolId, CancellationToken ct) =>
            _db.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.SchoolId == schoolId, ct);

        public Task<List<TbSalaryPayment>> GetPaymentsForPeriodAsync(string schoolId, int year, int month, CancellationToken ct) =>
            _db.SalaryPayments.AsNoTracking().Where(p => p.SchoolId == schoolId && p.PeriodYear == year && p.PeriodMonth == month)
                .OrderBy(p => p.SalaryPaymentId).ToListAsync(ct);

        public Task<TbSalaryPayment?> GetPaymentForUpdateAsync(string schoolId, long salaryPaymentId, CancellationToken ct) =>
            _db.SalaryPayments.FirstOrDefaultAsync(p => p.SchoolId == schoolId && p.SalaryPaymentId == salaryPaymentId, ct);

        public Task<bool> HasActivePaymentAsync(string schoolId, string employeeId, int year, int month, CancellationToken ct) =>
            _db.SalaryPayments.AnyAsync(p => p.SchoolId == schoolId && p.EmployeeId == employeeId && p.PeriodYear == year && p.PeriodMonth == month && p.Status == Active, ct);

        public async Task<int> GetMaxVoucherSequenceAsync(string schoolId, string prefix, CancellationToken ct)
        {
            var last = await _db.SalaryPayments.AsNoTracking()
                .Where(p => p.SchoolId == schoolId && p.VoucherNumber.StartsWith(prefix))
                .OrderByDescending(p => p.VoucherNumber.Length).ThenByDescending(p => p.VoucherNumber)
                .Select(p => p.VoucherNumber).FirstOrDefaultAsync(ct);
            return last != null && int.TryParse(last[prefix.Length..], out var n) ? n : 0;
        }

        public Task<long?> GetDriverVehicleAsync(string schoolId, string employeeId, CancellationToken ct) =>
            _db.Drivers.AsNoTracking().Where(d => d.SchoolId == schoolId && d.DriverId == employeeId).Select(d => d.VehicleId).FirstOrDefaultAsync(ct);

        public async Task AddPaymentAsync(TbSalaryPayment payment, CancellationToken ct) => await _db.SalaryPayments.AddAsync(payment, ct);

        public Task<string?> GetUserLoginIdAsync(string schoolId, long userId, CancellationToken ct) =>
            _db.Users.AsNoTracking().Where(u => u.UserId == userId && u.SchoolId == schoolId).Select(u => u.OrgUserId).FirstOrDefaultAsync(ct);

        public Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct) =>
            _db.Users.AsNoTracking().Where(u => userIds.Contains(u.UserId))
                .ToDictionaryAsync(u => u.UserId, u => u.DisplayName ?? u.OrgUserId ?? "", ct);

        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
        public void ClearTracking() => _db.ChangeTracker.Clear();
    }
}
