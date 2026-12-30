using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>What payroll needs to know about an employee. No contact details: the Accountant sees this.</summary>
    public record PayrollEmployeeRow(string EmployeeId, string FirstName, string? MiddleName, string LastName, string DesignationName,
        DateOnly DateOfJoining, DateOnly? DateOfLeaving, int StatusId, bool EmploymentStatusBlocksLogin);

    /// <summary>Every method takes the school (from the token) and filters by it.</summary>
    public record SalaryRegisterRow(TbSalaryPayment Payment, PayrollEmployeeRow Employee);

    public interface ISchoolPayrollRepository
    {
        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        Task LockFinanceAsync(string schoolId, CancellationToken ct);
        Task<int?> GetStatusIdByNameAsync(string statusName, string statusType, CancellationToken ct);

        Task<PayrollEmployeeRow?> GetEmployeeAsync(string schoolId, string employeeId, CancellationToken ct);
        Task<List<PayrollEmployeeRow>> GetEmployeesAsync(string schoolId, CancellationToken ct);

        Task<List<TbEmployeeSalary>> GetSalariesAsync(string schoolId, string employeeId, CancellationToken ct);
        Task<List<TbEmployeeSalary>> GetActiveSalariesAsync(string schoolId, CancellationToken ct);
        Task<TbEmployeeSalary?> GetSalaryForUpdateAsync(string schoolId, long salaryId, CancellationToken ct);
        Task AddSalaryAsync(TbEmployeeSalary salary, CancellationToken ct);

        /// <summary>Salaries paid (Active) with a payment date in the range: the salary register.</summary>
        Task<List<SalaryRegisterRow>> GetPaidBetweenAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct);
        /// <summary>The school's own row (the header of a salary slip).</summary>
        Task<TbSchools?> GetSchoolAsync(string schoolId, CancellationToken ct);
        Task<List<TbSalaryPayment>> GetPaymentsForPeriodAsync(string schoolId, int year, int month, CancellationToken ct);
        Task<TbSalaryPayment?> GetPaymentForUpdateAsync(string schoolId, long salaryPaymentId, CancellationToken ct);
        Task<bool> HasActivePaymentAsync(string schoolId, string employeeId, int year, int month, CancellationToken ct);
        Task<int> GetMaxVoucherSequenceAsync(string schoolId, string prefix, CancellationToken ct);
        /// <summary>The bus of the employee's driver record; null for anyone who is not a driver or has no bus.</summary>
        Task<long?> GetDriverVehicleAsync(string schoolId, string employeeId, CancellationToken ct);
        Task AddPaymentAsync(TbSalaryPayment payment, CancellationToken ct);

        Task<string?> GetUserLoginIdAsync(string schoolId, long userId, CancellationToken ct);
        Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct);

        Task<int> SaveChangesAsync(CancellationToken ct);
        void ClearTracking();
    }
}
