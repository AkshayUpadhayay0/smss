using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Student Login and Guardian Login screens (Students menu): School Admin and Admission Staff, school from the token. Read-only: creating a login / sending a link / resetting
    // go through the existing endpoints (api/Student/.../create-login, resend-login-link, api/ParentAccounts/...), which never return a password.
    [ApiController]
    [Authorize]
    [RequireFeature(FeatureCodes.Students)]
    public class LoginDirectoryController : ControllerBase
    {
        private readonly ILoginDirectoryService _service;
        public LoginDirectoryController(ILoginDirectoryService service) => _service = service;

        private IActionResult? Refuse() => User.CanManageEmployees() && !User.IsStudentOrGuardianLogin() ? null : this.Forbidden("Only a School Admin or Admission Staff can manage student and guardian logins.");
        private IActionResult Reply<T>(ApiResponse<T> r) => StatusCode(r.StatusCode, r);

        // GET api/StudentLogins?search=&classId=
        [HttpGet("api/StudentLogins")]
        public async Task<IActionResult> Students([FromQuery] string? search, [FromQuery] long? classId, CancellationToken ct) =>
            Refuse() ?? Reply(await _service.ListStudentsAsync(User.GetSchoolId(), search, classId, ct));

        // GET api/GuardianLogins?search=
        [HttpGet("api/GuardianLogins")]
        public async Task<IActionResult> Guardians([FromQuery] string? search, CancellationToken ct) =>
            Refuse() ?? Reply(await _service.ListGuardiansAsync(User.GetSchoolId(), search, ct));
    }
}
