using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Super Admin only: another school's WhatsApp message counts, for the school profile page. Counts only. The School Admin's own counts are on DashboardController.
    [ApiController]
    [Route("api/Schools")]
    [Authorize]
    [SuperAdminOnly]
    public class SchoolWhatsAppUsageController : ControllerBase
    {
        private readonly IWhatsAppUsageService _service;
        public SchoolWhatsAppUsageController(IWhatsAppUsageService service) => _service = service;

        // GET api/Schools/{schoolId}/whatsapp-usage
        [HttpGet("{schoolId}/whatsapp-usage")]
        public async Task<IActionResult> Usage(string schoolId, CancellationToken ct)
        {
            var response = await _service.GetAsync(schoolId, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
