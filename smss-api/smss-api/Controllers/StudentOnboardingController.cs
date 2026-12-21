using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    [RequireFeature(FeatureCodes.Students)]
    public class StudentOnboardingController : ControllerBase
    {
        private readonly IStudentOnboardingService _service;
        private readonly IOnboardingService _onboarding;
        public StudentOnboardingController(IStudentOnboardingService service, IOnboardingService onboarding) { _service = service; _onboarding = onboarding; }

        // The route carries {schoolId}, but it is never trusted: the caller can only reach their OWN school (the JWT
        // "school_id" claim) and the service is always called with the token's value. TODO: drop {schoolId} from the
        // route once the frontend stops sending it (same pending item as Document Type and Admission).
        [HttpPost("{schoolId}/existing-student")]
        public async Task<IActionResult> CreateExistingStudent(string schoolId, [FromBody] DirectStudentEntryRequestDto request, CancellationToken ct)
        {
            var own = User.GetSchoolId() ?? string.Empty;
            if (own.Length == 0) return Reject(400, TenantMessages.NoSchool);
            if (!string.Equals(schoolId, own, StringComparison.OrdinalIgnoreCase))
                return Reject(403, "You can only onboard students into your own school.");

            // Creating a student straight in is a School Admin or Admission Staff job (an admission application becomes a student through Confirm Admission instead).
            if (!User.CanOnboardStudents()) return Reject(403, "Only a School Admin or Admission Staff can add a student directly.");

            if (await this.RequireSetupAsync(_onboarding, ct) is { } setupIncomplete) return setupIncomplete;

            long.TryParse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var userId);
            var response = await _service.CreateDirectEntryAsync(own, request, ct, userId);
            return StatusCode(response.StatusCode, response);
        }

        private IActionResult Reject(int code, string message) =>
            StatusCode(code, new ApiResponse<object> { Status = false, StatusCode = code, Message = message, Data = null });
    }
}
