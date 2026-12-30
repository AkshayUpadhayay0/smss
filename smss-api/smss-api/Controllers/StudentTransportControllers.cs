using smss_api_service_layer.helper;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api.Controllers
{
    // Stage 3: students and transport areas.
    //  - api/StudentTransport/...  School Admin writes (assign, change, remove, per-student amount override), School Admin and Principal read; only the School Admin sees the fee side (locked fee, override). Every other role, a Student and a Driver included, is refused with 403.
    //  - api/Transport/my-bus      Student only. The student comes from the TOKEN; nothing in the request names a student.
    // The role check is the FIRST statement of every action. The school always comes from the token; another school's ids are a 404.

    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    [RequireFeature(FeatureCodes.Transport)]
    public class StudentTransportController : ControllerBase
    {
        private readonly IStudentTransportService _service;
        public StudentTransportController(IStudentTransportService service) => _service = service;
        private IActionResult Reply<T>(ApiResponse<T> r) => StatusCode(r.StatusCode, r);

        // GET api/StudentTransport/{studentId}?academicYearId=   (default: the current academic year)
        [HttpGet("{studentId:length(1,20)}")]
        [OpenWhenLocked("needed to remove a student's transport")]
        public async Task<IActionResult> Get(string studentId, [FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.CanViewTransport()) return this.Forbidden("Only a School Admin or a Principal can view a student's transport.");
            return Reply(await _service.GetAsync(User.GetSchoolId(), studentId, academicYearId, ct, includeFees: true, includeOverride: User.CanConfigureTransport()));   // both viewers see the amount; the override and its reason are the School Admin's
        }

        // PUT api/StudentTransport/{studentId}   body { areaId, academicYearId? }   201 first assignment, 200 change or reactivation
        [HttpPut("{studentId:length(1,20)}")]
        public async Task<IActionResult> Assign(string studentId, [FromBody] StudentTransportRequest? request, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a student's transport.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.AssignAsync(User.GetSchoolId(), studentId, request, userId, ct));
        }

        // POST api/StudentTransport/{studentId}/remove?academicYearId=   (POST, not DELETE: it is a soft delete, and PATCH is blocked in this environment)
        [HttpPost("{studentId:length(1,20)}/remove")]
        [OpenWhenLocked("removing transport stays possible, so billing can be stopped")]
        public async Task<IActionResult> Remove(string studentId, [FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a student's transport.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.RemoveAsync(User.GetSchoolId(), studentId, academicYearId, userId, ct));
        }

        // POST api/StudentTransport/{studentId}/preview-assign   same body as the PUT: what would be created, removed or kept. Nothing is saved.
        [HttpPost("{studentId:length(1,20)}/preview-assign")]
        public async Task<IActionResult> PreviewAssign(string studentId, [FromBody] StudentTransportRequest? request, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a student's transport.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.PreviewAssignAsync(User.GetSchoolId(), studentId, request, userId, ct));
        }

        // POST api/StudentTransport/{studentId}/preview-remove?academicYearId=
        [HttpPost("{studentId:length(1,20)}/preview-remove")]
        [OpenWhenLocked("removing transport stays possible, so billing can be stopped")]
        public async Task<IActionResult> PreviewRemove(string studentId, [FromQuery] long? academicYearId, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a student's transport.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.PreviewRemoveAsync(User.GetSchoolId(), studentId, academicYearId, userId, ct));
        }
    }

    // api/StudentBuses: which bus each transport student uses (vehicle earnings V1). School Admin writes, Principal reads.
    [ApiController]
    [Route("api/StudentBuses")]
    [Authorize]
    [RequireFeature(FeatureCodes.Transport)]
    public class StudentBusesController : ControllerBase
    {
        private readonly IStudentBusService _service;
        public StudentBusesController(IStudentBusService service) => _service = service;
        private IActionResult Reply<T>(ApiResponse<T> r) => StatusCode(r.StatusCode, r);

        // GET api/StudentBuses   every student using transport this year, with their bus (or none)
        [HttpGet]
        public async Task<IActionResult> List(CancellationToken ct)
        {
            if (!User.CanViewTransport()) return this.Forbidden("Only a School Admin or a Principal can view the students' buses.");
            return Reply(await _service.ListAsync(User.GetSchoolId(), ct));
        }

        // POST api/StudentBuses   body { studentIds, vehicleId }
        [HttpPost]
        public async Task<IActionResult> Set([FromBody] SetStudentBusRequest? request, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a student's bus.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.SetAsync(User.GetSchoolId(), request, userId, ct));
        }
    }

    // api/TransportBilling: the previewed School Admin actions of transport billing (an area fee change, billing the assignments that already exist) and the read of the school's billing setting.
    [ApiController]
    [Route("api/TransportBilling")]
    [Authorize]
    [RequireFeature(FeatureCodes.Transport)]
    public class TransportBillingController : ControllerBase
    {
        private readonly ITransportBillingActionsService _service;
        public TransportBillingController(ITransportBillingActionsService service) => _service = service;
        private IActionResult Reply<T>(ApiResponse<T> r) => StatusCode(r.StatusCode, r);

        // GET api/TransportBilling/setting   {frequency, dueDay, isDefault}  (School Admin, Principal)
        [HttpGet("setting")]
        public async Task<IActionResult> Setting(CancellationToken ct)
        {
            if (!User.CanViewTransport()) return this.Forbidden("Only a School Admin or a Principal can view the transport billing setting.");
            return Reply(await _service.GetBillingSettingAsync(User.GetSchoolId(), ct));
        }

        // POST api/TransportBilling/areas/{areaId}/fee-change/preview   body { newFee, expectedCurrentFee, applyToExisting }
        [HttpPost("areas/{areaId:long}/fee-change/preview")]
        public async Task<IActionResult> PreviewAreaFee(long areaId, [FromBody] AreaFeeChangeRequest? request, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a transport fee.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.PreviewAreaFeeChangeAsync(User.GetSchoolId(), areaId, request, userId, ct));
        }

        // POST api/TransportBilling/areas/{areaId}/fee-change/apply   same body plus confirm:true
        [HttpPost("areas/{areaId:long}/fee-change/apply")]
        public async Task<IActionResult> ApplyAreaFee(long areaId, [FromBody] AreaFeeChangeRequest? request, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can change a transport fee.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.ApplyAreaFeeChangeAsync(User.GetSchoolId(), areaId, request, userId, ct));
        }

        // POST api/TransportBilling/existing/preview
        [HttpPost("existing/preview")]
        public async Task<IActionResult> PreviewExisting(CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can bill existing transport assignments.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.PreviewBillExistingAsync(User.GetSchoolId(), userId, ct));
        }

        // POST api/TransportBilling/existing/apply   body { confirm: true }
        [HttpPost("existing/apply")]
        public async Task<IActionResult> ApplyExisting([FromBody] BillExistingRequest? request, CancellationToken ct)
        {
            if (!User.CanConfigureTransport()) return this.Forbidden("Only a School Admin can bill existing transport assignments.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            return Reply(await _service.ApplyBillExistingAsync(User.GetSchoolId(), request, userId, ct));
        }
    }

    [ApiController]
    [Route("api/Transport")]
    [Authorize]
    [RequireFeature(FeatureCodes.LiveTracking)]
    public class StudentBusController : ControllerBase
    {
        private readonly IStudentTransportService _service;
        public StudentBusController(IStudentTransportService service) => _service = service;

        // GET api/Transport/my-bus   Student only. {assigned, area, buses[]}: assigned:false is a 200. Never cached.
        [HttpGet("my-bus")]
        public async Task<IActionResult> MyBus(CancellationToken ct)
        {
            if (!User.IsStudent()) return this.Forbidden("Only a Student can see their own bus.");
            if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
            Response.Headers.CacheControl = "no-store";
            var r = await _service.GetMyBusAsync(User.GetSchoolId(), userId, ct);
            return StatusCode(r.StatusCode, r);
        }
    }
}
