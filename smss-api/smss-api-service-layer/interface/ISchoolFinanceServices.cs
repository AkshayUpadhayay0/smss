using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IEmployeeSalaryService
    {
        Task<ApiResponse<EmployeeSalaryDto>> GetAsync(string? schoolId, string employeeId, CancellationToken ct);
        Task<ApiResponse<EmployeeSalaryDto>> AddRevisionAsync(string? schoolId, string employeeId, SalaryRevisionRequest request, long userId, CancellationToken ct);
        Task<ApiResponse<EmployeeSalaryDto>> VoidRevisionAsync(string? schoolId, long salaryId, FinanceVoidRequest request, long userId, CancellationToken ct);
    }

    public interface IPayrollService
    {
        Task<ApiResponse<PayrollMonthDto>> GetMonthAsync(string? schoolId, int month, int year, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<SalaryPaymentDto>> PayAsync(string? schoolId, PaySalaryRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<BulkPayResultDto>> PayBulkAsync(string? schoolId, BulkPaySalaryRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<SalaryPaymentDto>> VoidAsync(string? schoolId, long salaryPaymentId, FinanceVoidRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<SalarySlipDto>> GetSlipAsync(string? schoolId, long salaryPaymentId, CancellationToken ct);
    }
}
