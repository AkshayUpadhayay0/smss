using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IFinanceCategoryService
    {
        Task<ApiResponse<List<FinanceCategoryDto>>> GetAsync(string? schoolId, string? kind, CancellationToken ct);
        Task<ApiResponse<FinanceCategoryDto>> CreateAsync(string? schoolId, FinanceCategoryRequest request, CancellationToken ct);
        Task<ApiResponse<FinanceCategoryDto>> RenameAsync(string? schoolId, long categoryId, FinanceCategoryRequest request, CancellationToken ct);
        Task<ApiResponse<FinanceCategoryDto>> ToggleStatusAsync(string? schoolId, long categoryId, CancellationToken ct);
        Task<ApiResponse<FinanceCategoryDto>> ToggleTransportAsync(string? schoolId, long categoryId, CancellationToken ct);
    }

    /// <summary>Expenses and other income: <paramref name="kind"/> is FinanceRules.Expense or FinanceRules.Income.</summary>
    public interface IFinanceEntryService
    {
        Task<ApiResponse<List<FinanceVehicleDto>>> VehiclesAsync(string? schoolId, CancellationToken ct);
        Task<ApiResponse<FinanceEntryPageDto>> ListAsync(string? schoolId, string kind, FinanceEntryFilter filter, int page, int pageSize, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<FinanceEntryDto>> GetAsync(string? schoolId, string kind, long entryId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<FinanceEntryDto>> CreateAsync(string? schoolId, string kind, FinanceEntryRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<FinanceEntryDto>> UpdateAsync(string? schoolId, string kind, long entryId, FinanceEntryUpdateRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<FinanceEntryDto>> VoidAsync(string? schoolId, string kind, long entryId, FinanceVoidRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);

        Task<ApiResponse<FinanceEntryDto>> AddAttachmentAsync(string? schoolId, long expenseId, Stream content, string fileName, long length, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<(FinanceFile? File, string? Error)> OpenAttachmentAsync(string? schoolId, long expenseId, long attachmentId, CancellationToken ct);
        Task<ApiResponse<FinanceEntryDto>> RemoveAttachmentAsync(string? schoolId, long expenseId, long attachmentId, long userId, bool isSchoolAdmin, CancellationToken ct);
    }
}
