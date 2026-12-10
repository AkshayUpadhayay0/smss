using smss_api_service_layer.helper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Reads: School Admin, Accountant, Principal (CanViewFees); every other role 403. Writes: School Admin only (CanConfigureFees). Everything is scoped to the caller's own school (from the token); no school id is ever accepted.
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    [RequireFeature(FeatureCodes.FeeSetup)]
    public class FeeConcessionController : ControllerBase
    {
        private readonly IFeeConcessionService _service;
        public FeeConcessionController(IFeeConcessionService service) => _service = service;

        // GET api/FeeConcession
        [HttpGet]
        public async Task<IActionResult> GetAll()
        {
            if (!User.CanViewFees()) return this.Forbidden("Only a School Admin, Accountant or Principal can view fee concessions.");
            var response = await _service.GetAllAsync(User.GetSchoolId());
            return StatusCode(response.StatusCode, response);
        }

        // GET api/FeeConcession/5
        [HttpGet("{id:long}")]
        public async Task<IActionResult> GetById(long id)
        {
            if (!User.CanViewFees()) return this.Forbidden("Only a School Admin, Accountant or Principal can view fee concessions.");
            var response = await _service.GetByIdAsync(User.GetSchoolId(), id);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/FeeConcession
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateFeeConcessionRequest request)
        {
            if (!User.CanConfigureFees()) return this.Forbidden("Only a School Admin can create fee concessions.");
            var response = await _service.CreateAsync(User.GetSchoolId(), request);
            return StatusCode(response.StatusCode, response);
        }

        // PUT api/FeeConcession/5
        [HttpPut("{id:long}")]
        public async Task<IActionResult> Update(long id, [FromBody] UpdateFeeConcessionRequest request)
        {
            if (!User.CanConfigureFees()) return this.Forbidden("Only a School Admin can change fee concessions.");
            var response = await _service.UpdateAsync(User.GetSchoolId(), id, request);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/FeeConcession/5/toggle-status
        [HttpPost("{id:long}/toggle-status")]
        public async Task<IActionResult> ToggleStatus(long id)
        {
            if (!User.CanConfigureFees()) return this.Forbidden("Only a School Admin can activate or deactivate fee concessions.");
            var response = await _service.ToggleStatusAsync(User.GetSchoolId(), id);
            return StatusCode(response.StatusCode, response);
        }
    }
}
