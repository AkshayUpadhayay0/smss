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
        /// <summary>"Use default": removes the school's own setting.</summary>
        Task<ApiResponse<List<SchoolFeatureDto>>> ResetAsync(string schoolId, ResetSchoolFeatureRequest request, long userId, CancellationToken ct);
        Task<ApiResponse<List<SchoolFeatureDto>>> ChangeAllAsync(string schoolId, ChangeAllSchoolFeaturesRequest request, long userId, CancellationToken ct);
    }
}
