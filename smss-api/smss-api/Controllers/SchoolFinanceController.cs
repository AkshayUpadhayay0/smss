using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using System.Security.Claims;

namespace smss_api.Controllers
{
    // A school's own finance: salaries and payroll (Docs/school-finance-design.md). The school and the recording user always come from the token.
    // These are the ONLY endpoints that return a school employee's salary: School Admin and Accountant. Only a School Admin sets or revises a salary.
    // The Principal gets totals only, in the reports; nothing here. No employee sees a slip through a login of their own.
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    [RequireFeature(FeatureCodes.Finance)]
    public class SchoolFinanceController : ControllerBase
    {
        private readonly IEmployeeSalaryService _salaries;
        private readonly IPayrollService _payroll;
        public SchoolFinanceController(IEmployeeSalaryService salaries, IPayrollService payroll) { _salaries = salaries; _payroll = payroll; }

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private bool SeesSalaries => User.IsSchoolAdmin() || User.IsAccountant();
        private IActionResult NoSalaries() => this.Forbidden("Only a School Admin or an Accountant can see salaries and payroll.");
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

        // GET api/SchoolFinance/payroll?month=&year=
        [HttpGet("payroll")]
        public async Task<IActionResult> GetPayroll([FromQuery] int month, [FromQuery] int year, CancellationToken ct)
        {
            if (!SeesSalaries) return NoSalaries();
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _payroll.GetMonthAsync(User.GetSchoolId(), month, year, userId, User.IsSchoolAdmin(), ct));
        }

        // GET api/SchoolFinance/payroll/payments/{salaryPaymentId}/slip   (one employee, one month; a paid, not voided salary)
        [HttpGet("payroll/payments/{salaryPaymentId:long}/slip")]
        public async Task<IActionResult> GetSalarySlip(long salaryPaymentId, CancellationToken ct) =>
            !SeesSalaries ? NoSalaries() : Reply(await _payroll.GetSlipAsync(User.GetSchoolId(), salaryPaymentId, ct));

        // POST api/SchoolFinance/payroll/payments   (mark one salary paid; an Accountant can't mark their own)
        [HttpPost("payroll/payments")]
        public async Task<IActionResult> Pay([FromBody] PaySalaryRequest request, CancellationToken ct)
        {
            if (!SeesSalaries) return NoSalaries();
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _payroll.PayAsync(User.GetSchoolId(), request, userId, User.IsSchoolAdmin(), ct));
        }

        // POST api/SchoolFinance/payroll/payments/bulk   (each salary its own record; per-row results)
        [HttpPost("payroll/payments/bulk")]
        public async Task<IActionResult> PayBulk([FromBody] BulkPaySalaryRequest request, CancellationToken ct)
        {
            if (!SeesSalaries) return NoSalaries();
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _payroll.PayBulkAsync(User.GetSchoolId(), request, userId, User.IsSchoolAdmin(), ct));
        }

        // POST api/SchoolFinance/payroll/payments/{salaryPaymentId}/void   Body: { reason }   (the Accountant's own, or dated in an earlier month: School Admin only)
        [HttpPost("payroll/payments/{salaryPaymentId:long}/void")]
        public async Task<IActionResult> VoidPayment(long salaryPaymentId, [FromBody] FinanceVoidRequest request, CancellationToken ct)
        {
            if (!SeesSalaries) return NoSalaries();
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _payroll.VoidAsync(User.GetSchoolId(), salaryPaymentId, request, userId, User.IsSchoolAdmin(), ct));
        }
    }
}
