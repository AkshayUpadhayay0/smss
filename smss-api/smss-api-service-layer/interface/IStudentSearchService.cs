using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    // schoolId always comes from the caller's token. scope is an allow-list (LIVE, LEFT, PROMOTION_OUTCOME); anything else is a 400.
    public interface IStudentSearchService
    {
        Task<ApiResponse<List<StudentSearchResultDto>>> SearchAsync(string? schoolId, string? q, string? scope, long? yearId, CancellationToken ct);
    }
}
