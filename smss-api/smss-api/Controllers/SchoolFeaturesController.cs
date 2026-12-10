using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // What the caller's own school may use. Every signed-in user of a school (staff, student, parent) reads it to know which screens to show; the lock itself is
    // enforced by [RequireFeature] on each endpoint, not by this list.
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class SchoolFeaturesController : ControllerBase
    {
        private readonly IFeatureAccessService _features;
        public SchoolFeaturesController(IFeatureAccessService features) => _features = features;

        // GET api/SchoolFeatures/my   -> ["EXAMINATIONS", "FINANCE", ...] (the open codes)
        [HttpGet("my")]
        public async Task<IActionResult> GetMine(CancellationToken ct)
        {
            var response = await _features.GetOpenCodesAsync(User.GetSchoolId(), ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
