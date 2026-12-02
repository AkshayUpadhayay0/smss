using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    // schoolId always comes from the caller's token; null/empty means the account has no school (400).
    public interface IAcademicYearService
    {
        Task<ApiResponse<object>> GetAllAsync(string? schoolId);
        Task<ApiResponse<object>> GetByIdAsync(string? schoolId, long id);
        /// <summary>What one year has set up, and the school's previous year to copy from. 404 for another school's year.</summary>
        Task<ApiResponse<YearSetupSummaryDto>> GetSetupSummaryAsync(string? schoolId, long id, CancellationToken ct = default);
        Task<ApiResponse<object>> CreateAsync(string? schoolId, CreateAcademicYearRequest request);
        Task<ApiResponse<object>> UpdateAsync(string? schoolId, long id, UpdateAcademicYearRequest request);
        Task<ApiResponse<object>> ToggleStatusAsync(string? schoolId, long id);
        Task<ApiResponse<object>> SetCurrentAsync(string? schoolId, long id);
        Task<ApiResponse<object>> CloseAsync(string? schoolId, long id, long userId, CloseAcademicYearRequest request);
        Task<ApiResponse<object>> ReopenAsync(string? schoolId, long id);
    }
}
