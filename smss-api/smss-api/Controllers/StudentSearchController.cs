using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // The student picker's search (read-only). School Admin, Principal and Admission Staff (Promotion, Student leaving, Change section, Transfer certificates).
    // The school comes from the token only. It lives at api/Student/search; the literal segment wins over StudentController's {schoolId} route.
    [ApiController]
    [Route("api/Student/search")]
    [Authorize]
    public class StudentSearchController : ControllerBase
    {
        private readonly IStudentSearchService _service;
        public StudentSearchController(IStudentSearchService service) => _service = service;

        // GET api/Student/search?q=ann&scope=LIVE|LEFT|PROMOTION_OUTCOME&yearId=3   (yearId is required for PROMOTION_OUTCOME and must be a year of the caller's school)
        [HttpGet]
        public async Task<IActionResult> Search([FromQuery] string? q, [FromQuery] string? scope, [FromQuery] long? yearId, CancellationToken ct)
        {
            if (!User.CanHandleStudentRecords()) return this.Forbidden("Only a School Admin, a Principal or Admission Staff can search students here.");
            var response = await _service.SearchAsync(User.GetSchoolId(), q, scope, yearId, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
