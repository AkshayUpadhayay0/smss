using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using System.Security.Claims;

namespace smss_api.Controllers
{
    // A school's expenses, other income and their categories (Docs/school-finance-design.md). School Admin and Accountant only; the school and the
    // recording user come from the token. No approval step. A saved entry's amount, date, mode and category never change: void and enter again.
    [ApiController]
    [Route("api/SchoolFinance")]
    [Authorize]
    [RequireFeature(FeatureCodes.Finance)]
    public class SchoolFinanceBooksController : ControllerBase
    {
        private readonly IFinanceCategoryService _categories;
        private readonly IFinanceEntryService _entries;
        public SchoolFinanceBooksController(IFinanceCategoryService categories, IFinanceEntryService entries) { _categories = categories; _entries = entries; }

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private IActionResult? Refuse() => User.IsSchoolAdmin() || User.IsAccountant() ? null : this.Forbidden("Only a School Admin or an Accountant can use school finance.");
        private bool TryUserId(out long userId) => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);
        private IActionResult BadRequestMessage(string message) => BadRequest(new ApiResponse<object> { Status = false, StatusCode = 400, Message = message });

        // ---------------------------------------------------------------- categories
        // GET api/SchoolFinance/categories?kind=EXPENSE|INCOME
        [HttpGet("categories")]
        public async Task<IActionResult> GetCategories([FromQuery] string? kind, CancellationToken ct) =>
            Refuse() ?? Reply(await _categories.GetAsync(User.GetSchoolId(), kind, ct));

        [HttpPost("categories")]
        public async Task<IActionResult> CreateCategory([FromBody] FinanceCategoryRequest request, CancellationToken ct) =>
            Refuse() ?? Reply(await _categories.CreateAsync(User.GetSchoolId(), request, ct));

        [HttpPut("categories/{categoryId:long}")]
        public async Task<IActionResult> RenameCategory(long categoryId, [FromBody] FinanceCategoryRequest request, CancellationToken ct) =>
            Refuse() ?? Reply(await _categories.RenameAsync(User.GetSchoolId(), categoryId, request, ct));

        [HttpPost("categories/{categoryId:long}/toggle-status")]
        public async Task<IActionResult> ToggleCategory(long categoryId, CancellationToken ct) =>
            Refuse() ?? Reply(await _categories.ToggleStatusAsync(User.GetSchoolId(), categoryId, ct));

        // ---------------------------------------------------------------- vehicle costs (the screens show these only when Transport is open)
        [HttpPost("categories/{categoryId:long}/toggle-transport")]
        public async Task<IActionResult> ToggleTransport(long categoryId, CancellationToken ct) =>
            Refuse() ?? Reply(await _categories.ToggleTransportAsync(User.GetSchoolId(), categoryId, ct));

        // GET api/SchoolFinance/vehicles : what an expense can be marked for
        [HttpGet("vehicles")]
        public async Task<IActionResult> GetVehicles(CancellationToken ct) =>
            Refuse() ?? Reply(await _entries.VehiclesAsync(User.GetSchoolId(), ct));

        // ---------------------------------------------------------------- expenses
        // GET api/SchoolFinance/expenses?from=&to=&categoryId=&mode=&status=&search=&page=&pageSize=
        [HttpGet("expenses")]
        public Task<IActionResult> GetExpenses([FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] long? categoryId, [FromQuery] string? mode,
            [FromQuery] string? status, [FromQuery] string? search, CancellationToken ct, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
            List(FinanceRules.Expense, from, to, categoryId, mode, status, search, page, pageSize, ct);

        [HttpGet("expenses/{entryId:long}")]
        public async Task<IActionResult> GetExpense(long entryId, CancellationToken ct) =>
            Refuse() ?? Reply(await _entries.GetAsync(User.GetSchoolId(), FinanceRules.Expense, entryId, User.IsSchoolAdmin(), ct));

        [HttpPost("expenses")]
        public Task<IActionResult> CreateExpense([FromBody] FinanceEntryRequest request, CancellationToken ct) => Create(FinanceRules.Expense, request, ct);

        [HttpPut("expenses/{entryId:long}")]
        public Task<IActionResult> UpdateExpense(long entryId, [FromBody] FinanceEntryUpdateRequest request, CancellationToken ct) => Update(FinanceRules.Expense, entryId, request, ct);

        [HttpPost("expenses/{entryId:long}/void")]
        public Task<IActionResult> VoidExpense(long entryId, [FromBody] FinanceVoidRequest request, CancellationToken ct) => Void(FinanceRules.Expense, entryId, request, ct);

        // POST api/SchoolFinance/expenses/{entryId}/attachments   (multipart/form-data, field name: file)
        [HttpPost("expenses/{entryId:long}/attachments")]
        [RequestSizeLimit(DocumentRules.MaxRequestBytes)]
        public async Task<IActionResult> AddAttachment(long entryId, IFormFile? file, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            if (file == null) return BadRequestMessage("Choose a file to attach.");
            await using var content = file.OpenReadStream();
            return Reply(await _entries.AddAttachmentAsync(User.GetSchoolId(), entryId, content, file.FileName, file.Length, userId, User.IsSchoolAdmin(), ct));
        }

        // GET api/SchoolFinance/expenses/{entryId}/attachments/{attachmentId}/download   (the file is in the private store, never reachable by URL)
        [HttpGet("expenses/{entryId:long}/attachments/{attachmentId:long}/download")]
        public async Task<IActionResult> DownloadAttachment(long entryId, long attachmentId, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            var (file, error) = await _entries.OpenAttachmentAsync(User.GetSchoolId(), entryId, attachmentId, ct);
            if (file == null) return NotFound(new ApiResponse<object> { Status = false, StatusCode = 404, Message = error! });
            Response.Headers["X-Content-Type-Options"] = "nosniff";
            Response.Headers["Cache-Control"] = "private, no-store";
            return File(file.Content, file.ContentType, file.FileName);
        }

        [HttpPost("expenses/{entryId:long}/attachments/{attachmentId:long}/remove")]
        public async Task<IActionResult> RemoveAttachment(long entryId, long attachmentId, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _entries.RemoveAttachmentAsync(User.GetSchoolId(), entryId, attachmentId, userId, User.IsSchoolAdmin(), ct));
        }

        // ---------------------------------------------------------------- other income
        [HttpGet("incomes")]
        public Task<IActionResult> GetIncomes([FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] long? categoryId, [FromQuery] string? mode,
            [FromQuery] string? status, [FromQuery] string? search, CancellationToken ct, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
            List(FinanceRules.Income, from, to, categoryId, mode, status, search, page, pageSize, ct);

        [HttpGet("incomes/{entryId:long}")]
        public async Task<IActionResult> GetIncome(long entryId, CancellationToken ct) =>
            Refuse() ?? Reply(await _entries.GetAsync(User.GetSchoolId(), FinanceRules.Income, entryId, User.IsSchoolAdmin(), ct));

        [HttpPost("incomes")]
        public Task<IActionResult> CreateIncome([FromBody] FinanceEntryRequest request, CancellationToken ct) => Create(FinanceRules.Income, request, ct);

        [HttpPut("incomes/{entryId:long}")]
        public Task<IActionResult> UpdateIncome(long entryId, [FromBody] FinanceEntryUpdateRequest request, CancellationToken ct) => Update(FinanceRules.Income, entryId, request, ct);

        [HttpPost("incomes/{entryId:long}/void")]
        public Task<IActionResult> VoidIncome(long entryId, [FromBody] FinanceVoidRequest request, CancellationToken ct) => Void(FinanceRules.Income, entryId, request, ct);

        // ---------------------------------------------------------------- shared (not actions)
        private async Task<IActionResult> List(string kind, DateOnly? from, DateOnly? to, long? categoryId, string? mode, string? status, string? search, int page, int pageSize, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
            var filter = new FinanceEntryFilter(from, to, categoryId, Clean(mode), Clean(status), Clean(search));
            return Reply(await _entries.ListAsync(User.GetSchoolId(), kind, filter, page, pageSize, User.IsSchoolAdmin(), ct));
        }

        private async Task<IActionResult> Create(string kind, FinanceEntryRequest request, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _entries.CreateAsync(User.GetSchoolId(), kind, request, userId, User.IsSchoolAdmin(), ct));
        }

        private async Task<IActionResult> Update(string kind, long entryId, FinanceEntryUpdateRequest request, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _entries.UpdateAsync(User.GetSchoolId(), kind, entryId, request, userId, User.IsSchoolAdmin(), ct));
        }

        private async Task<IActionResult> Void(string kind, long entryId, FinanceVoidRequest request, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _entries.VoidAsync(User.GetSchoolId(), kind, entryId, request, userId, User.IsSchoolAdmin(), ct));
        }
    }
}
