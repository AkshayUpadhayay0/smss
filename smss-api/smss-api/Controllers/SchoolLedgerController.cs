using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using System.Security.Claims;

namespace smss_api.Controllers
{
    // A school's transactions list and daily cash book (Docs/school-finance-design.md). School Admin and Accountant only (the lines include salaries);
    // only the School Admin sets the opening balance. The school and the recording user come from the token.
    [ApiController]
    [Route("api/SchoolFinance")]
    [Authorize]
    [RequireFeature(FeatureCodes.Finance)]
    public class SchoolLedgerController : ControllerBase
    {
        private readonly ISchoolLedgerService _ledger;
        public SchoolLedgerController(ISchoolLedgerService ledger) => _ledger = ledger;

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private IActionResult? Refuse() => User.IsSchoolAdmin() || User.IsAccountant() ? null : this.Forbidden("Only a School Admin or an Accountant can use school finance.");
        private bool TryUserId(out long userId) => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

        // GET api/SchoolFinance/transactions?from=&to=&type=&direction=&mode=&categoryId=&search=&includeVoided=&page=&pageSize=
        [HttpGet("transactions")]
        public async Task<IActionResult> GetTransactions([FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? type, [FromQuery] string? direction,
            [FromQuery] string? mode, [FromQuery] long? categoryId, [FromQuery] string? search, CancellationToken ct,
            [FromQuery] bool includeVoided = false, [FromQuery] int page = 1, [FromQuery] int pageSize = 25) =>
            Refuse() ?? Reply(await _ledger.GetTransactionsAsync(User.GetSchoolId(), new LedgerQuery(from, to, type, direction, mode, categoryId, search, includeVoided, page, pageSize), ct));

        // GET api/SchoolFinance/cashbook?date=
        [HttpGet("cashbook")]
        public async Task<IActionResult> GetCashBook([FromQuery] DateOnly? date, CancellationToken ct) =>
            Refuse() ?? Reply(await _ledger.GetCashBookAsync(User.GetSchoolId(), date, User.IsSchoolAdmin(), ct));

        [HttpGet("settings")]
        public async Task<IActionResult> GetSettings(CancellationToken ct) =>
            Refuse() ?? Reply(await _ledger.GetSettingsAsync(User.GetSchoolId(), User.IsSchoolAdmin(), ct));

        [HttpPut("settings")]
        public async Task<IActionResult> SaveSettings([FromBody] FinanceSettingsRequest request, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only the School Admin can set the opening balance.");
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _ledger.SaveSettingsAsync(User.GetSchoolId(), request, userId, ct));
        }

        [HttpPost("transfers")]
        public async Task<IActionResult> AddTransfer([FromBody] CashTransferRequest request, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _ledger.AddTransferAsync(User.GetSchoolId(), request, userId, User.IsSchoolAdmin(), ct));
        }

        [HttpPost("transfers/{transferId:long}/void")]
        public async Task<IActionResult> VoidTransfer(long transferId, [FromBody] FinanceVoidRequest request, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _ledger.VoidTransferAsync(User.GetSchoolId(), transferId, request, userId, User.IsSchoolAdmin(), ct));
        }
    }
}
