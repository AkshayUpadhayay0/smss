using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IPartnerSchoolService
    {
        /// <summary>Anonymous. Marker positions of the Active + opted-in schools that have coordinates, rounded and cached for a short while.</summary>
        Task<ApiResponse<List<SchoolMapPointDto>>> GetPublicMapAsync(CancellationToken ct);

        /// <summary>Super Admin. Sets the website flag of one school and drops the cached map points.</summary>
        Task<ApiResponse<WebsiteVisibilityDto>> SetVisibilityAsync(string schoolId, SetWebsiteVisibilityRequest request, CancellationToken ct);
    }
}
