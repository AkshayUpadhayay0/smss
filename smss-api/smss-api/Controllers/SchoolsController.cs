using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Super Admin only. The school id comes from the route; the School Admin login, the email and the WhatsApp number are read from the database, never from a body.
    // POST, not PATCH (blocked in this project's dev environment). No response here ever holds the new password: it goes only to the school's email.
    [ApiController]
    [Route("api/Schools")]
    [Authorize]
    [SuperAdminOnly]
    public class SchoolsController : ControllerBase
    {
        private readonly ISchoolWelcomeResendService _service;
        public SchoolsController(ISchoolWelcomeResendService service) => _service = service;

        // GET api/Schools/{schoolId}/resend-welcome   (where the welcome would go, masked, and how many resends are left; sends nothing)
        [HttpGet("{schoolId}/resend-welcome")]
        public async Task<IActionResult> Preview(string schoolId, CancellationToken ct)
        {
            var response = await _service.GetPreviewAsync(schoolId, ct);
            Response.Headers["Cache-Control"] = "private, no-store";
            return StatusCode(response.StatusCode, response);
        }

        // POST api/Schools/{schoolId}/resend-welcome   (a new temporary password by email + the WhatsApp welcome again; 3 per school per 24 hours)
        [HttpPost("{schoolId}/resend-welcome")]
        public async Task<IActionResult> ResendWelcome(string schoolId, CancellationToken ct)
        {
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var roles = User.FindAll(ClaimTypes.Role).Select(c => c.Value).ToList();
            var response = await _service.ResendAsync(schoolId, userId, roles, ct);
            Response.Headers["Cache-Control"] = "private, no-store";
            return StatusCode(response.StatusCode, response);
        }
    }
}
