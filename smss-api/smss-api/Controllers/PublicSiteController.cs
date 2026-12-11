using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;

namespace smss_api.Controllers
{
    // Read-only facts for the public website. ANONYMOUS and takes NO input: a visitor cannot pick or probe a school.
    // Same per-address limit as the other public read (RateLimiting:PublicPartnerSchools).
    [ApiController]
    [Route("api/public")]
    [AllowAnonymous]
    public class PublicSiteController : ControllerBase
    {
        private readonly IPartnerSchoolService _schools;
        private readonly ISchoolRegistrationRequestService _registrations;
        private readonly IConfiguration _config;

        public PublicSiteController(IPartnerSchoolService schools, ISchoolRegistrationRequestService registrations, IConfiguration config)
        {
            _schools = schools;
            _registrations = registrations;
            _config = config;
        }

        private void Cache(int statusCode) =>
            Response.Headers.CacheControl = statusCode == 200 ? $"public, max-age={PartnerSchoolService.CacheSecondsOf(_config)}" : "no-store";

        // GET api/public/school-map   (latitude and longitude only)
        [HttpGet("school-map")]
        [EnableRateLimiting(PublicPartnerSchoolsController.RateLimitPolicy)]
        public async Task<IActionResult> SchoolMap(CancellationToken ct)
        {
            var response = await _schools.GetPublicMapAsync(ct);
            Cache(response.StatusCode);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/public/site-settings   (the free trial's length)
        [HttpGet("site-settings")]
        [EnableRateLimiting(PublicPartnerSchoolsController.RateLimitPolicy)]
        public async Task<IActionResult> Settings(CancellationToken ct)
        {
            var response = await _registrations.GetPublicSettingsAsync(ct);
            Cache(response.StatusCode);
            return StatusCode(response.StatusCode, response);
        }
    }
}
