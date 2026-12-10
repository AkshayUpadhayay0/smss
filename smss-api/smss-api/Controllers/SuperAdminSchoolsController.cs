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
        public SuperAdminSchoolsController(IPartnerSchoolService service, IFeatureAccessService features) { _service = service; _features = features; }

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

        // POST api/superadmin/schools/{schoolId}/website-visibility   Body: { show: true | false }
        [HttpPost("{schoolId}/website-visibility")]
        public async Task<IActionResult> SetWebsiteVisibility(string schoolId, [FromBody] SetWebsiteVisibilityRequest request, CancellationToken ct)
        {
            var response = await _service.SetVisibilityAsync(schoolId, request, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
