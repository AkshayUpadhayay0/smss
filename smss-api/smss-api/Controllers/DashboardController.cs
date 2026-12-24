using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // The redesigned School Admin dashboard. School Admin only; the school always comes from the token (there is no id anywhere in the request).
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class DashboardController : ControllerBase
    {
        private readonly ISchoolAdminDashboardService _service;
        private readonly ISchoolAdminTrendsService _trends;
        private readonly ISchoolAdminAlertsService _alerts;
        private readonly ISchoolAdminListsService _lists;
        public DashboardController(ISchoolAdminDashboardService service, ISchoolAdminTrendsService trends, ISchoolAdminAlertsService alerts, ISchoolAdminListsService lists) { _service = service; _trends = trends; _alerts = alerts; _lists = lists; }

        // GET api/Dashboard/school-admin?academicYearId=   (the year to VIEW; omitted = the current year. Not the same as setting the current year.)
        [HttpGet("school-admin")]
        public async Task<IActionResult> SchoolAdmin([FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can see the school dashboard.");
            var response = await _service.GetAsync(User.GetSchoolId(), ct, null, academicYearId);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Dashboard/school-admin/attendance-trend?academicYearId=   (the last 14 school days; locked with Attendance)
        [HttpGet("school-admin/attendance-trend")]
        [RequireFeature(FeatureCodes.Attendance)]
        public async Task<IActionResult> AttendanceTrend([FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can see the school dashboard.");
            var response = await _trends.GetAttendanceTrendAsync(User.GetSchoolId(), academicYearId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Dashboard/school-admin/fee-trend?academicYearId=   (the last 6 months of the viewed year; locked with Fees)
        [HttpGet("school-admin/fee-trend")]
        [RequireFeature(FeatureCodes.Fees)]
        public async Task<IActionResult> FeeTrend([FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can see the school dashboard.");
            var response = await _trends.GetFeeTrendAsync(User.GetSchoolId(), academicYearId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Dashboard/school-admin/recent-admissions?take=5   (the newest applications: name, number, class, date, status. Locked with Students.)
        [HttpGet("school-admin/recent-admissions")]
        [RequireFeature(FeatureCodes.Students)]
        public async Task<IActionResult> RecentAdmissions([FromQuery] int take = ISchoolAdminListsService.DefaultTake, CancellationToken ct = default)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can see the school dashboard.");
            var response = await _lists.GetRecentAdmissionsAsync(User.GetSchoolId(), take, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Dashboard/school-admin/whatsapp-usage   (the school's own WhatsApp message counts. Never locked: it is part of the dashboard.)
        [HttpGet("school-admin/whatsapp-usage")]
        public async Task<IActionResult> WhatsAppUsage([FromServices] IWhatsAppUsageService usage, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can see the school dashboard.");
            var response = await usage.GetAsync(User.GetSchoolId(), ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Dashboard/school-admin/alerts?academicYearId=   (Alerts & Reminders: counts only. NOT gated as a whole: each item checks its own feature lock and is left out when locked.)
        [HttpGet("school-admin/alerts")]
        public async Task<IActionResult> Alerts([FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can see the school dashboard.");
            var response = await _alerts.GetAsync(User.GetSchoolId(), academicYearId, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
