using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // The public "Register free" form. ANONYMOUS and platform-level: the form writes only tb_school_registration_requests; confirming the emailed code creates the school
    // (or, with SchoolRegistration:AutoApprove off or if creation fails, leaves it for the Super Admin). Rate limited per client address (appsettings RateLimiting:PublicRegistration / PublicRegistrationVerify), on top of the
    // per-email and site-wide email limits in the service.
    [ApiController]
    [Route("api/public/school-registrations")]
    [AllowAnonymous]
    public class PublicSchoolRegistrationsController : ControllerBase
    {
        public const string SendRateLimitPolicy = "PublicRegistration";
        public const string VerifyRateLimitPolicy = "PublicRegistrationVerify";

        private readonly ISchoolRegistrationRequestService _service;
        public PublicSchoolRegistrationsController(ISchoolRegistrationRequestService service) => _service = service;

        private IActionResult Reply<T>(ApiResponse<T> response)
        {
            Response.Headers.CacheControl = "no-store";
            return StatusCode(response.StatusCode, response);
        }

        // POST api/public/school-registrations   (saves the request and emails a code)
        [HttpPost]
        [EnableRateLimiting(SendRateLimitPolicy)]
        [RequestSizeLimit(16 * 1024)]
        public async Task<IActionResult> Submit([FromBody] PublicSchoolRegistrationRequest request, CancellationToken ct) =>
            Reply(await _service.SubmitAsync(request, HttpContext.Connection.RemoteIpAddress?.ToString(), Request.Headers.UserAgent.ToString(), ct));

        // POST api/public/school-registrations/verify   Body: { requestToken, code }
        [HttpPost("verify")]
        [EnableRateLimiting(VerifyRateLimitPolicy)]
        [RequestSizeLimit(4 * 1024)]
        public async Task<IActionResult> Verify([FromBody] VerifyRegistrationCodeRequest request, CancellationToken ct) =>
            Reply(await _service.VerifyAsync(request, ct));

        // POST api/public/school-registrations/resend   Body: { requestToken }
        [HttpPost("resend")]
        [EnableRateLimiting(SendRateLimitPolicy)]
        [RequestSizeLimit(4 * 1024)]
        public async Task<IActionResult> Resend([FromBody] ResendRegistrationCodeRequest request, CancellationToken ct) =>
            Reply(await _service.ResendAsync(request, ct));
    }
}
