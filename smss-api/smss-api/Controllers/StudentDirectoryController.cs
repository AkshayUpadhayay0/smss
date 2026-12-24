using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // The read-only student directory: Admission Staff look up any currently enrolled student without the full student record (which stays with School Admin, Principal and Accountant).
    // The school comes from the token only. It lives at api/Student/directory; the literal segment wins over StudentController's {schoolId} routes. Locked with STUDENTS.
    [ApiController]
    [Route("api/Student/directory")]
    [Authorize]
    [RequireFeature(FeatureCodes.Students)]
    public class StudentDirectoryController : ControllerBase
    {
        private readonly IStudentDirectoryService _service;
        public StudentDirectoryController(IStudentDirectoryService service) => _service = service;

        private IActionResult? Refuse() =>
            !User.IsAdmissionStaff() || User.IsStudentOrGuardianLogin() ? this.Forbidden("Only Admission Staff can use the student directory.") : null;

        // GET api/Student/directory?classId=&sectionId=&search=&page=1&pageSize=25
        [HttpGet]
        public async Task<IActionResult> List([FromQuery] long? classId, [FromQuery] long? sectionId, [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default)
        {
            if (Refuse() is { } refused) return refused;
            var response = await _service.ListAsync(User.GetSchoolId(), classId, sectionId, search, page, pageSize, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/directory/{studentId}
        [HttpGet("{studentId:length(1,20)}")]
        public async Task<IActionResult> Get(string studentId, CancellationToken ct)
        {
            if (Refuse() is { } refused) return refused;
            var response = await _service.GetAsync(User.GetSchoolId(), studentId, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
