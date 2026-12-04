using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class StudentController : ControllerBase
    {
        private readonly IStudentService _service;
        private readonly IStudentLoginService _loginService;
        private readonly IMyStudentsService _myStudents;
        private readonly IStudentMyFeesService _myFees;
        private readonly IStudentIdCardService _idCards;
        private readonly IStudentPhotoService _photos;

        public StudentController(IStudentService service, IStudentLoginService loginService, IMyStudentsService myStudents, IStudentMyFeesService myFees, IStudentIdCardService idCards, IStudentPhotoService photos)
        {
            _photos = photos;
            _myFees = myFees;
            _idCards = idCards;
            _service = service;
            _loginService = loginService;
            _myStudents = myStudents;
        }

        // The routes carry {schoolId}, but it is never trusted: the caller can only reach their OWN school (the JWT
        // "school_id" claim) and the service is always called with the token's value. TODO: drop {schoolId} from the
        // routes once the frontend stops sending it (same pending item as Document Type, Admission, Onboarding).
        private IActionResult? RejectForeignSchool(string routeSchoolId, out string schoolId)
        {
            schoolId = User.GetSchoolId() ?? string.Empty;
            if (schoolId.Length == 0) return Respond(400, TenantMessages.NoSchool);
            if (!string.Equals(routeSchoolId, schoolId, StringComparison.OrdinalIgnoreCase))
                return Respond(403, "You can only view your own school's students.");
            return null;
        }

        private IActionResult Respond(int code, string message) =>
            StatusCode(code, new ApiResponse<object> { Status = false, StatusCode = code, Message = message, Data = null });

        // Reads (list, profile): every staff role keeps the access it had (an Accountant still gets the limited view, handled below), but a Student or Guardian login is
        // refused outright - a student account must never be able to pull up another student's record.
        private IActionResult? RefuseStudentLogin() =>
            User.IsStudentOrGuardianLogin() || User.IsDriver() ? this.Forbidden("Student, Guardian and Driver accounts can't view student records.") : null;

        // A Teacher-only login reads students through GET api/Student/my-class (the sections they are class teacher of or teach in), never through the school-wide reads below.
        // A user who is ALSO a School Admin or Principal keeps the wider access those roles have.
        private IActionResult? RefuseTeacherOnly() =>
            User.IsTeacher() && !User.IsSchoolAdmin() && !User.IsPrincipal() ? this.Forbidden("Teachers see their own students under My Students.") : null;

        // Student logins: a School Admin, or a Teacher (the service then limits a teacher to the sections they are class teacher of). Nobody else, and never a Student, Guardian or Driver login.
        private IActionResult? RefuseUnlessAdminOrTeacher(string what) =>
            (User.IsSchoolAdmin() || User.IsTeacher()) && !User.IsStudentOrGuardianLogin() && !User.IsDriver() ? null : this.Forbidden($"Only a School Admin or a class teacher can {what}.");

        // Writes (photo upload / remove): School Admin only.
        private IActionResult? RefuseUnlessSchoolAdmin(string what) =>
            User.IsSchoolAdmin() ? null : this.Forbidden($"Only a School Admin can {what}.");

        // GET api/Student/{studentId}/photo   (the photo, from PRIVATE storage; there is no public URL for a student photo)
        // Who: a Student login only for their own photo; a Teacher only for students in their own sections (same scope as My Students); every other staff role as for the student
        // profile; a Guardian login never. Another school's student is a 404. The answer carries a content type, Cache-Control: private and an ETag (If-None-Match gives a 304).
        // A literal "photo" segment beats the {schoolId}/{studentId} route parameters below it.
        [HttpGet("{studentId:length(1,20)}/photo")]
        public async Task<IActionResult> GetPhoto(string studentId, CancellationToken ct)
        {
            if (User.IsGuardianLogin() || User.IsDriver()) return this.Forbidden("Guardian and Driver accounts cannot view student photos.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var viewer = User.IsStudent() ? PhotoViewer.Student : User.IsTeacher() && !User.IsSchoolAdmin() && !User.IsPrincipal() ? PhotoViewer.Teacher : PhotoViewer.Staff;
            var r = await _photos.GetAsync(User.GetSchoolId(), userId, viewer, studentId, ct);
            if (r.Content == null) return Respond(r.StatusCode, r.Message);
            Response.Headers.CacheControl = "private, no-cache";   // the browser may keep it but must revalidate (a cheap 304 through the ETag); no shared cache may store it
            return File(r.Content, r.ContentType, lastModified: null, entityTag: new Microsoft.Net.Http.Headers.EntityTagHeaderValue(r.ETag));
        }

        // GET api/Student/me   (a Student login's OWN profile only; there is no id to change: school and student come from the token)
        // Declared apart from the staff reads on purpose: those stay closed to Student logins (section 36's lockdown). Same pattern as GET api/Employee/me.
        [HttpGet("me")]
        public async Task<IActionResult> GetMe(CancellationToken ct)
        {
            if (!User.IsStudent()) return Respond(403, "Only a Student can see their own profile here.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _service.GetMyProfileAsync(User.GetSchoolId(), userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/me/year   (a Student login: which academic year their screens show, and the banner when it is not the current one)
        [HttpGet("me/year")]
        public async Task<IActionResult> GetMyYear([FromServices] IStudentAccessService access, CancellationToken ct)
        {
            if (!User.IsStudent()) return Respond(403, "Only a Student can see their own year here.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var d = await access.ResolveAsync(new AccessCaller(User.GetSchoolId(), userId, true, false), null, ct);
            if (d.Access == null) return Respond(d.StatusCode, d.Message);
            return Ok(new ApiResponse<StudentYear> { Status = true, StatusCode = 200, Message = "Successfully fetched", Data = await access.YearAsync(d.Access.SchoolId, d.Access.StudentId, ct) });
        }

        // GET api/Student/me/fees   (a Student login's OWN fees: items, instalments with status, totals, payment history; read-only)
        // Same pattern as /me: school and student come from the token, nothing in the request selects a student. The staff fee endpoints stay closed to Student logins.
        [HttpGet("me/fees")]
        public async Task<IActionResult> GetMyFees(CancellationToken ct)
        {
            if (!User.IsStudent()) return Respond(403, "Only a Student can see their own fees here.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _myFees.GetMyFeesAsync(User.GetSchoolId(), userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/me/id-card   (a Student login's OWN ID card as a PDF; the school's saved template and settings)
        // Success: the PDF itself. Nothing in the request selects the student (the id comes from the token). The staff ID-card endpoints stay School Admin only.
        // 404 with a calm message when the card cannot be issued (left / inactive / not enrolled this year). The photo is read server-side; no new public URL.
        [HttpGet("me/id-card")]
        public async Task<IActionResult> GetMyIdCard(CancellationToken ct)
        {
            if (!User.IsStudent()) return Respond(403, "Only a Student can download their own ID card here.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _idCards.GetMyCardAsync(User.GetSchoolId(), userId, ct);
            if (!response.Status || response.Data == null) return StatusCode(response.StatusCode, response);
            return File(response.Data.Content, "application/pdf", response.Data.FileName);
        }

        // GET api/Student/me/id-card/preview   (both faces of the same card as PNG, base64 in the usual envelope; same rules as the PDF)
        [HttpGet("me/id-card/preview")]
        public async Task<IActionResult> GetMyIdCardPreview(CancellationToken ct)
        {
            if (!User.IsStudent()) return Respond(403, "Only a Student can see their own ID card here.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _idCards.GetMyCardPreviewAsync(User.GetSchoolId(), userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/my-class   (a Teacher's OWN students: the sections they are the Active class teacher of, plus the sections they are timetabled to teach in)
        // Self-scoped on purpose: it takes no school or section id (both come from the token and the Class-Teacher / Timetable modules), so it cannot be pointed
        // anywhere else. The broad {schoolId} reads below are left exactly as they were. Literal routes beat {schoolId}, so "my-class" is never read as a school id.
        [HttpGet("my-class")]
        public async Task<IActionResult> GetMyClass(CancellationToken ct)
        {
            if (!User.IsTeacher()) return Respond(403, "Only a Teacher can see their own class list.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _myStudents.GetMyClassAsync(User.GetSchoolId(), userId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/my-class/{studentId}   (read-only profile of one student in the caller's own sections; Aadhaar and login id are not sent; 404 for anyone else)
        [HttpGet("my-class/{studentId:length(1,20)}")]
        public async Task<IActionResult> GetMyClassStudent(string studentId, CancellationToken ct)
        {
            if (!User.IsTeacher()) return Respond(403, "Only a Teacher can see their own class list.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _myStudents.GetMyClassStudentAsync(User.GetSchoolId(), userId, studentId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/{schoolId}?academicYearId=1&classSectionId=5&feeStatus=Overdue   (feeStatus is optional; classSectionId = tb_sections.section_id)
        [HttpGet("{schoolId}")]
        public async Task<IActionResult> GetStudents(string schoolId, [FromQuery] long? academicYearId, [FromQuery] long? classSectionId, [FromQuery] string? feeStatus, CancellationToken ct)
        {
            if (RefuseStudentLogin() is { } blocked) return blocked;
            if (RefuseTeacherOnly() is { } teacherOnly) return teacherOnly;
            if (RejectForeignSchool(schoolId, out var own) is { } rejected) return rejected;
            if (academicYearId is null or <= 0) return Respond(400, "academicYearId is required.");
            if (classSectionId is null or <= 0) return Respond(400, "classSectionId is required.");

            var response = await _service.GetStudentsAsync(own, academicYearId.Value, classSectionId.Value, feeStatus, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/Student/{schoolId}/{studentId}/photo   (multipart/form-data, field name: file)
        [HttpPost("{schoolId}/{studentId:length(1,20)}/photo")]
        [RequestSizeLimit(LogoRules.MaxRequestBytes)]
        public async Task<IActionResult> UploadPhoto(string schoolId, string studentId, IFormFile? file, CancellationToken ct)
        {
            if (RefuseUnlessSchoolAdmin("change a student's photo") is { } refusedWrite) return refusedWrite;
            if (RejectForeignSchool(schoolId, out var own) is { } rejected) return rejected;
            if (file == null) return Respond(400, "Photo file is required.");

            await using var stream = file.OpenReadStream();
            var response = await _service.UploadPhotoAsync(own, studentId, stream, file.FileName, file.Length, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/Student/{schoolId}/{studentId}/photo/remove
        [HttpPost("{schoolId}/{studentId:length(1,20)}/photo/remove")]
        public async Task<IActionResult> RemovePhoto(string schoolId, string studentId, CancellationToken ct)
        {
            if (RefuseUnlessSchoolAdmin("change a student's photo") is { } refusedWrite) return refusedWrite;
            if (RejectForeignSchool(schoolId, out var own) is { } rejected) return rejected;
            var response = await _service.RemovePhotoAsync(own, studentId, ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/Student/{schoolId}/{studentId}/create-login
        // Creates the login WITHOUT a password and sends the primary guardian a one-time link to set it (WhatsApp / email): no password, token or link is returned.
        // School Admin for any student of the school; a class teacher only for students of a section they are class teacher of (the service decides).
        [HttpPost("{schoolId}/{studentId:length(1,20)}/create-login")]
        public async Task<IActionResult> CreateLogin(string schoolId, string studentId, CancellationToken ct)
        {
            if (RefuseUnlessAdminOrTeacher("create a student login") is { } refusedWrite) return refusedWrite;
            if (RejectForeignSchool(schoolId, out var own) is { } rejected) return rejected;
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _loginService.CreateStudentLoginAsync(own, studentId, userId, User.IsSchoolAdmin(), ct);
            return StatusCode(response.StatusCode, response);
        }

        // POST api/Student/{schoolId}/{studentId}/resend-login-link   (a new set-password link for a login whose password was never chosen; 3 resends per 24 hours)
        [HttpPost("{schoolId}/{studentId:length(1,20)}/resend-login-link")]
        public async Task<IActionResult> ResendLoginLink(string schoolId, string studentId, CancellationToken ct)
        {
            if (RefuseUnlessAdminOrTeacher("resend a student login link") is { } refusedWrite) return refusedWrite;
            if (RejectForeignSchool(schoolId, out var own) is { } rejected) return rejected;
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            var response = await _loginService.ResendLoginLinkAsync(own, studentId, userId, User.IsSchoolAdmin(), ct);
            return StatusCode(response.StatusCode, response);
        }

        // GET api/Student/{schoolId}/{studentId}
        [HttpGet("{schoolId}/{studentId:length(1,20)}")]
        public async Task<IActionResult> GetStudentProfile(string schoolId, string studentId, CancellationToken ct)
        {
            if (RefuseStudentLogin() is { } blocked) return blocked;
            if (RefuseTeacherOnly() is { } teacherOnly) return teacherOnly;
            if (RejectForeignSchool(schoolId, out var own) is { } rejected) return rejected;
            var response = await _service.GetStudentProfileAsync(own, studentId, limited: User.IsAccountantOnly(), ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}
