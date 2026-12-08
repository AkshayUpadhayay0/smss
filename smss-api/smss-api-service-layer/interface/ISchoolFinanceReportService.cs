using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>view: "financial" (default; year = the April it starts in) or "academic" (academicYearId, else the current year).</summary>
    public record FinanceReportQuery(string? View, int? Year, long? AcademicYearId);

    public interface ISchoolFinanceReportService
    {
        /// <param name="detailed">False = totals only (the Principal).</param>
        Task<ApiResponse<FinanceSummaryDto>> GetSummaryAsync(string? schoolId, FinanceReportQuery query, bool detailed, CancellationToken ct);
        Task<ApiResponse<SalaryRegisterDto>> GetSalaryRegisterAsync(string? schoolId, FinanceReportQuery query, CancellationToken ct);
        Task<ApiResponse<FinanceDashboardDto>> GetDashboardAsync(string? schoolId, long userId, bool isSchoolAdmin, CancellationToken ct);
    }
}
