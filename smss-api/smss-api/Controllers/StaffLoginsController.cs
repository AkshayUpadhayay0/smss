using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.helper;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Staff Login (Employees menu): School Admin only; the school always comes from the token. A new password is set through POST api/PasswordReset (unchanged).
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    [RequireFeature(FeatureCodes.Employees)]
    public class StaffLoginsController : ControllerBase
    {
        private readonly IStaffLoginService _service;
        public StaffLoginsController(IStaffLoginService service) => _service = service;

        private IActionResult? Refuse() => User.IsSchoolAdmin() ? null : this.Forbidden("Only a School Admin can manage staff logins.");
        private IActionResult Reply<T>(ApiResponse<T> r) => StatusCode(r.StatusCode, r);

        // GET api/StaffLogins?search=&roleId=
        [HttpGet]
        public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] long? roleId, CancellationToken ct) =>
            Refuse() ?? Reply(await _service.ListAsync(User.GetSchoolId(), search, roleId, ct));

        // GET api/StaffLogins/{loginId}/password   (only while the person is still on the temporary password)
        [HttpGet("{loginId:length(1,100)}/password")]
        public async Task<IActionResult> GetPassword(string loginId, CancellationToken ct)
        {
            var refused = Refuse();
            if (refused != null) return refused;
            var result = await _service.GetPasswordAsync(User.GetSchoolId(), loginId, ct);
            Response.Headers.CacheControl = "no-store";
            return Reply(result);
        }
    }
}
