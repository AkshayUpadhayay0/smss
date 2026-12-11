using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Self-service registration requests, for the Super Admin only. The deciding user always comes from the token.
    [ApiController]
    [Route("api/superadmin/school-registrations")]
    [Authorize]
    [SuperAdminOnly]
    public class SuperAdminSchoolRegistrationsController : ControllerBase
    {
        private readonly ISchoolRegistrationRequestService _service;
        public SuperAdminSchoolRegistrationsController(ISchoolRegistrationRequestService service) => _service = service;

        private IActionResult Reply<T>(ApiResponse<T> response) => StatusCode(response.StatusCode, response);
        private bool TryUserId(out long userId) => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

        // GET api/superadmin/school-registrations?status=PENDING|APPROVED|REJECTED&search=&page=1&pageSize=10
        [HttpGet]
        public async Task<IActionResult> List([FromQuery] string? status, [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 10, CancellationToken ct = default) =>
            Reply(await _service.ListAsync(status, search, page, pageSize, ct));

        // GET api/superadmin/school-registrations/summary
        [HttpGet("summary")]
        public async Task<IActionResult> Summary(CancellationToken ct) => Reply(await _service.GetSummaryAsync(ct));

        // GET api/superadmin/school-registrations/{id}
        [HttpGet("{id:long}")]
        public async Task<IActionResult> Get(long id, CancellationToken ct) => Reply(await _service.GetAsync(id, ct));

        // POST api/superadmin/school-registrations/{id}/approve
        [HttpPost("{id:long}/approve")]
        public async Task<IActionResult> Approve(long id, CancellationToken ct)
        {
            if (!TryUserId(out var userId)) return Unauthorized();
            var response = await _service.ApproveAsync(id, userId, ct);
            Response.Headers.CacheControl = "private, no-store";   // the body holds the school login's temporary password
            return Reply(response);
        }

        // POST api/superadmin/school-registrations/{id}/reject   Body: { reason? }   (the reason is emailed to the applicant)
        [HttpPost("{id:long}/reject")]
        public async Task<IActionResult> Reject(long id, [FromBody] RejectRegistrationRequest request, CancellationToken ct)
        {
            if (!TryUserId(out var userId)) return Unauthorized();
            return Reply(await _service.RejectAsync(id, userId, request, ct));
        }
    }
}
