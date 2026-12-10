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
        public SchoolFinanceReportsController(ISchoolFinanceReportService reports) => _reports = reports;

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
