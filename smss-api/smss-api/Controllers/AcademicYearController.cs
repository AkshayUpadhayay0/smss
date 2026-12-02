using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Everything here is scoped to the caller's own school (from the token); no school id is ever accepted.
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class AcademicYearController : ControllerBase
    {
        private readonly IAcademicYearService _service;
        public AcademicYearController(IAcademicYearService service) => _service = service;

        // GET api/AcademicYear
        [HttpGet]
        public async Task<IActionResult> GetAll()
        {
            var response = await _service.GetAllAsync(User.GetSchoolId());
            return StatusCode(response.StatusCode, response);
        }

        // GET api/AcademicYear/5
        [HttpGet("{id:long}")]
        public async Task<IActionResult> GetById(long id)
        {
            var response = await _service.GetByIdAsync(User.GetSchoolId(), id);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/AcademicYear/5/setup-summary   (School Admin and Principal: what the year has set up + the previous year to copy from; the school comes from the token)
        [HttpGet("{id:long}/setup-summary")]
        public async Task<IActionResult> GetSetupSummary(long id, CancellationToken ct)
        {
            if (!User.IsSchoolAdmin() && !User.IsPrincipal()) return this.Forbidden("Only a School Admin or a Principal can see what an academic year has set up.");
            var response = await _service.GetSetupSummaryAsync(User.GetSchoolId(), id, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/AcademicYear
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateAcademicYearRequest request)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can change academic years.");
            var response = await _service.CreateAsync(User.GetSchoolId(), request);
            return StatusCode(response.StatusCode, response);
        }

        // PUT api/AcademicYear/5
        [HttpPut("{id:long}")]
        public async Task<IActionResult> Update(long id, [FromBody] UpdateAcademicYearRequest request)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can change academic years.");
            var response = await _service.UpdateAsync(User.GetSchoolId(), id, request);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/AcademicYear/5/toggle-status
        [HttpPost("{id:long}/toggle-status")]
        public async Task<IActionResult> ToggleStatus(long id)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can change academic years.");
            var response = await _service.ToggleStatusAsync(User.GetSchoolId(), id);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/AcademicYear/5/set-current
        [HttpPost("{id:long}/set-current")]
        public async Task<IActionResult> SetCurrent(long id)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can change academic years.");
            var response = await _service.SetCurrentAsync(User.GetSchoolId(), id);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/AcademicYear/5/close   body { note? }   (the current year can't be closed: 409)
        [HttpPost("{id:long}/close")]
        public async Task<IActionResult> Close(long id, [FromBody] CloseAcademicYearRequest? request)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can close an academic year.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _service.CloseAsync(User.GetSchoolId(), id, userId, request ?? new CloseAcademicYearRequest());
            return StatusCode(response.StatusCode, response);
        }

        // POST api/AcademicYear/5/reopen
        [HttpPost("{id:long}/reopen")]
        public async Task<IActionResult> Reopen(long id)
        {
            if (!User.IsSchoolAdmin()) return this.Forbidden("Only a School Admin can reopen an academic year.");
            var response = await _service.ReopenAsync(User.GetSchoolId(), id);
            return StatusCode(response.StatusCode, response);
        }
    }
}
