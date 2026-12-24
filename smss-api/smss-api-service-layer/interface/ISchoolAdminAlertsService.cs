using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>Alerts &amp; Reminders of the School Admin dashboard. The school comes from the token; one item failing is that item's UNAVAILABLE, never a failed call.</summary>
    public interface ISchoolAdminAlertsService
    {
        /// <summary><paramref name="academicYearId"/> = the year being viewed (404 when it is not this school's); null = the current year. <paramref name="today"/> and <paramref name="now"/> (India date and time of day) are for tests.</summary>
        Task<ApiResponse<SchoolAdminAlertsDto>> GetAsync(string? schoolId, long? academicYearId, CancellationToken ct, DateOnly? today = null, TimeOnly? now = null);
    }
}
