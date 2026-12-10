using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using System.Security.Claims;

namespace smss_api.Controllers
{
    // Fee refunds (Docs/school-finance-design.md 5.7). Recording and voiding a refund: School Admin ONLY (an Accountant is refused). Reading the list: School Admin and
    // Accountant, who already see every refund as a line of money out in the transactions list. The school and the recording user come from the token; a request carries
    // no school id, student id or voucher number. A refund never changes the payment, its allocations or the student's dues.
    [ApiController]
    [Route("api/SchoolFinance")]
    [Authorize]
    [RequireFeature(FeatureCodes.Finance)]
    public class SchoolFinanceRefundsController : ControllerBase
    {
        private readonly IFeeRefundService _refunds;
        public SchoolFinanceRefundsController(IFeeRefundService refunds) => _refunds = refunds;

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private IActionResult? RefuseWrite() => User.IsSchoolAdmin() ? null : this.Forbidden("Only a School Admin can refund a fee payment or void a refund.");
        private IActionResult? RefuseRead() => User.IsSchoolAdmin() || User.IsAccountant() ? null : this.Forbidden("Only a School Admin or an Accountant can see fee refunds.");

        // GET api/SchoolFinance/refunds?from=&to=&studentId=&paymentId=&status=&search=&page=&pageSize=
        [HttpGet("refunds")]
        public async Task<IActionResult> GetRefunds([FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? studentId, [FromQuery] long? paymentId,
            [FromQuery] string? status, [FromQuery] string? search, CancellationToken ct, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
            RefuseRead() ?? Reply(await _refunds.ListAsync(User.GetSchoolId(), from, to, studentId, paymentId, status, search, page, pageSize, ct));

        [HttpGet("refunds/{refundId:long}")]
        public async Task<IActionResult> GetRefund(long refundId, CancellationToken ct) =>
            RefuseRead() ?? Reply(await _refunds.GetAsync(User.GetSchoolId(), refundId, ct));

        // POST api/SchoolFinance/fee-payments/{paymentId}/refunds   Body: { amount, date, paymentMode, reference?, reason, requestId }
        [HttpPost("fee-payments/{paymentId:long}/refunds")]
        public async Task<IActionResult> CreateRefund(long paymentId, [FromBody] FeeRefundRequest request, CancellationToken ct)
        {
            if (RefuseWrite() is { } refused) return refused;
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _refunds.CreateAsync(User.GetSchoolId(), paymentId, request, userId, ct));
        }

        // POST api/SchoolFinance/refunds/{refundId}/void   Body: { reason }   (a POST: PATCH is blocked in the dev environment)
        [HttpPost("refunds/{refundId:long}/void")]
        public async Task<IActionResult> VoidRefund(long refundId, [FromBody] FinanceVoidRequest request, CancellationToken ct)
        {
            if (RefuseWrite() is { } refused) return refused;
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _refunds.VoidAsync(User.GetSchoolId(), refundId, request, userId, ct));
        }
    }
}
