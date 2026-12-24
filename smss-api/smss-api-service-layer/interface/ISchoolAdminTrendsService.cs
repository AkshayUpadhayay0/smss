using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>The two trend charts of the School Admin dashboard. Each is its own call, so one failing leaves the page and the other chart alone. The school always comes from the token.</summary>
    public interface ISchoolAdminTrendsService
    {
        /// <summary>The last 14 school days of attendance. <paramref name="academicYearId"/> = the year to view (404 when it is not this school's); null = the current year. <paramref name="today"/> is for tests.</summary>
        Task<ApiResponse<SchoolAdminAttendanceTrendDto>> GetAttendanceTrendAsync(string? schoolId, long? academicYearId, CancellationToken ct, DateOnly? today = null);
        /// <summary>The last 6 months of fees received, viewed year only.</summary>
        Task<ApiResponse<SchoolAdminFeeTrendDto>> GetFeeTrendAsync(string? schoolId, long? academicYearId, CancellationToken ct, DateOnly? today = null);
    }
}
