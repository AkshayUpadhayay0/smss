using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using System.Security.Claims;

namespace smss_api.Controllers
{
    // A school's own finance: salaries (Docs/school-finance-design.md). The school and the recording user always come from the token.
    // These are the ONLY endpoints that return a school employee's salary: School Admin and Accountant. Only a School Admin sets or revises a salary.
    // The Principal gets totals only, in the reports stage; nothing here.
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class SchoolFinanceController : ControllerBase
    {
        private readonly IEmployeeSalaryService _salaries;
        public SchoolFinanceController(IEmployeeSalaryService salaries) { _salaries = salaries; }

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private bool SeesSalaries => User.IsSchoolAdmin() || User.IsAccountant();
        private IActionResult NoSalaries() => this.Forbidden("Only a School Admin or an Accountant can see salaries.");
        private IActionResult NoRevise() => this.Forbidden("Only a School Admin can set or revise a salary.");
        private bool TryUserId(out long userId) => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

        // GET api/SchoolFinance/salaries/{employeeId}   (current, upcoming and history)
        [HttpGet("salaries/{employeeId:length(1,20)}")]
        public async Task<IActionResult> GetSalary(string employeeId, CancellationToken ct) =>
            !SeesSalaries ? NoSalaries() : Reply(await _salaries.GetAsync(User.GetSchoolId(), employeeId, ct));

        // POST api/SchoolFinance/salaries/{employeeId}   Body: { monthlyAmount, effectiveFrom?, note? }
        [HttpPost("salaries/{employeeId:length(1,20)}")]
        public async Task<IActionResult> AddSalary(string employeeId, [FromBody] SalaryRevisionRequest request, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return NoRevise();
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _salaries.AddRevisionAsync(User.GetSchoolId(), employeeId, request, userId, ct));
        }

        // POST api/SchoolFinance/salaries/revisions/{salaryId}/void   Body: { reason }
        [HttpPost("salaries/revisions/{salaryId:long}/void")]
        public async Task<IActionResult> VoidSalary(long salaryId, [FromBody] FinanceVoidRequest request, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return NoRevise();
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _salaries.VoidRevisionAsync(User.GetSchoolId(), salaryId, request, userId, ct));
        }
    }
}
