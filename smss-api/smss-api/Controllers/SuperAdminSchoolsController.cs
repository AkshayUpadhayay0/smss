using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Super Admin controls over how a school appears on the public site. The school id comes from the route only.
    // A POST, not a PATCH: PATCH is blocked in this project's dev environment (see CLAUDE.md).
    [ApiController]
    [Route("api/superadmin/schools")]
    [Authorize]
    [SuperAdminOnly]
    public class SuperAdminSchoolsController : ControllerBase
    {
        private readonly IPartnerSchoolService _service;
        private readonly IFeatureAccessService _features;
        private readonly ISchoolDeletionService _deletion;
        public SuperAdminSchoolsController(IPartnerSchoolService service, IFeatureAccessService features, ISchoolDeletionService deletion) { _service = service; _features = features; _deletion = deletion; }

        // GET api/superadmin/schools/{schoolId}/deletion-preview   (what a permanent delete would remove, or why it is refused; changes nothing)
        [HttpGet("{schoolId}/deletion-preview")]
        public async Task<IActionResult> DeletionPreview(string schoolId, CancellationToken ct)
        {
            var response = await _deletion.GetPreviewAsync(schoolId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/superadmin/schools/{schoolId}/delete   Body: { schoolCode, password, reason }   (PERMANENT: only an Inactive school; see script 44)
        [HttpPost("{schoolId}/delete")]
        public async Task<IActionResult> Delete(string schoolId, [FromBody] DeleteSchoolRequest request, CancellationToken ct)
        {
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _deletion.DeleteAsync(schoolId, request, userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/superadmin/schools/{schoolId}/features   (every feature with its state for this school)
        [HttpGet("{schoolId}/features")]
        public async Task<IActionResult> GetFeatures(string schoolId, CancellationToken ct)
        {
            var response = await _features.GetForSchoolAsync(schoolId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // PUT api/superadmin/schools/{schoolId}/features   Body: { featureCode, unlocked, enabledUntil? }   (one feature; both directions are audited)
        [HttpPut("{schoolId}/features")]
        public async Task<IActionResult> ChangeFeature(string schoolId, [FromBody] ChangeSchoolFeatureRequest request, CancellationToken ct)
        {
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _features.ChangeAsync(schoolId, request, userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/superadmin/schools/{schoolId}/features/reset   Body: { featureCode }   ("Use default"; audited as RESET)
        [HttpPost("{schoolId}/features/reset")]
        public async Task<IActionResult> ResetFeature(string schoolId, [FromBody] ResetSchoolFeatureRequest request, CancellationToken ct)
        {
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _features.ResetAsync(schoolId, request, userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/superadmin/schools/{schoolId}/features/all   Body: { action: UNLOCK_ALL | LOCK_ALL | TRIAL_ALL, enabledUntil? }   (one audit row per feature changed)
        [HttpPost("{schoolId}/features/all")]
        public async Task<IActionResult> ChangeAllFeatures(string schoolId, [FromBody] ChangeAllSchoolFeaturesRequest request, CancellationToken ct)
        {
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _features.ChangeAllAsync(schoolId, request, userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/superadmin/schools/{schoolId}/website-visibility   Body: { show: true | false }
        [HttpPost("{schoolId}/website-visibility")]
        public async Task<IActionResult> SetWebsiteVisibility(string schoolId, [FromBody] SetWebsiteVisibilityRequest request, CancellationToken ct)
        {
            var response = await _service.SetVisibilityAsync(schoolId, request, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
