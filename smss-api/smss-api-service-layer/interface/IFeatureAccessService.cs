using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>The ONE place that decides whether a school may use a feature (Docs/feature-lock-design.md).</summary>
    public interface IFeatureAccessService
    {
        Task<bool> IsOpenAsync(string? schoolId, string featureCode, CancellationToken ct);
        Task<ApiResponse<List<string>>> GetOpenCodesAsync(string? schoolId, CancellationToken ct);
        Task<ApiResponse<List<SchoolFeatureDto>>> GetForSchoolAsync(string schoolId, CancellationToken ct);
        Task<ApiResponse<List<SchoolFeatureDto>>> ChangeAsync(string schoolId, ChangeSchoolFeatureRequest request, long userId, CancellationToken ct);
    }
}
