using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using System.Security.Claims;

namespace smss_api.Controllers
{
    // School finance reports (Docs/school-finance-design.md). School Admin and Accountant see everything here; the Principal sees the summary TOTALS only
    // (one salary total, no month or category breakdown, no register). Nobody else. The school comes from the token.
    [ApiController]
    [Route("api/SchoolFinance")]
    [Authorize]
    [RequireFeature(FeatureCodes.Finance)]
    public class SchoolFinanceReportsController : ControllerBase
    {
        private readonly ISchoolFinanceReportService _reports;
        private readonly IVehicleEarningsService _vehicles;
        public SchoolFinanceReportsController(ISchoolFinanceReportService reports, IVehicleEarningsService vehicles) { _reports = reports; _vehicles = vehicles; }

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private bool Detailed => User.IsSchoolAdmin() || User.IsAccountant();
        private IActionResult DetailOnly() => this.Forbidden("Only a School Admin or an Accountant can use this.");

        // GET api/SchoolFinance/reports/summary?view=financial|academic&year=&academicYearId=
        [HttpGet("reports/summary")]
        public async Task<IActionResult> GetSummary([FromQuery] string? view, [FromQuery] int? year, [FromQuery] long? academicYearId, CancellationToken ct) =>
            !Detailed && !User.IsPrincipal()
                ? this.Forbidden("Only a School Admin, an Accountant or a Principal can see finance reports.")
                : Reply(await _reports.GetSummaryAsync(User.GetSchoolId(), new FinanceReportQuery(view, year, academicYearId), Detailed, ct));

        // GET api/SchoolFinance/reports/salary-register?view=&year=&academicYearId=
        [HttpGet("reports/salary-register")]
        public async Task<IActionResult> GetSalaryRegister([FromQuery] string? view, [FromQuery] int? year, [FromQuery] long? academicYearId, CancellationToken ct) =>
            !Detailed ? DetailOnly() : Reply(await _reports.GetSalaryRegisterAsync(User.GetSchoolId(), new FinanceReportQuery(view, year, academicYearId), ct));

        // Vehicle earnings (Docs/vehicle-earnings-design.md): carries driver salaries, so School Admin and Accountant only; needs Transport as well as Finance.
        // GET api/SchoolFinance/reports/vehicle-earnings?view=month|academic&month=&year=&academicYearId=
        [HttpGet("reports/vehicle-earnings")]
        [RequireFeature(FeatureCodes.Transport)]
        public async Task<IActionResult> GetVehicleEarnings([FromQuery] string? view, [FromQuery] int? month, [FromQuery] int? year, [FromQuery] long? academicYearId, CancellationToken ct) =>
            !Detailed ? DetailOnly() : Reply(await _vehicles.GetAsync(User.GetSchoolId(), new VehicleEarningsQuery(view, month, year, academicYearId), ct));

        // GET api/SchoolFinance/reports/vehicle-earnings/details?...&vehicleId=   (no vehicleId = "Not assigned to a vehicle")
        [HttpGet("reports/vehicle-earnings/details")]
        [RequireFeature(FeatureCodes.Transport)]
        public async Task<IActionResult> GetVehicleEarningDetails([FromQuery] string? view, [FromQuery] int? month, [FromQuery] int? year, [FromQuery] long? academicYearId,
            [FromQuery] long? vehicleId, CancellationToken ct) =>
            !Detailed ? DetailOnly() : Reply(await _vehicles.GetDetailsAsync(User.GetSchoolId(), new VehicleEarningsQuery(view, month, year, academicYearId), vehicleId, ct));

        // GET api/SchoolFinance/dashboard
        [HttpGet("dashboard")]
        public async Task<IActionResult> GetDashboard(CancellationToken ct)
        {
            if (!Detailed) return DetailOnly();
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _reports.GetDashboardAsync(User.GetSchoolId(), userId, User.IsSchoolAdmin(), ct));
        }
    }
}
