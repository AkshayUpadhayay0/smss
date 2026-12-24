using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>The lists of the School Admin dashboard that no existing endpoint gives. The school always comes from the token.</summary>
    public interface ISchoolAdminListsService
    {
        public const int DefaultTake = 5, MaxTake = 20;
        /// <summary>The newest applications, newest first. <paramref name="take"/> below 1 is a 400; above <see cref="MaxTake"/> is cut to it.</summary>
        Task<ApiResponse<List<SchoolAdminRecentAdmissionDto>>> GetRecentAdmissionsAsync(string? schoolId, int take, CancellationToken ct);
    }
}
