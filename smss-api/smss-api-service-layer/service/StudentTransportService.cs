using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Npgsql;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>Which transport area a student uses (School Admin writes, Principal reads) and the student's own "Where is my bus" answer.</summary>
    public class StudentTransportService : TransportServiceBase, IStudentTransportService
    {
        private const string UniqueIndex = "uq_tb_student_transport_student_year";

        private readonly IStudentTransportRepository _repo;
        private readonly IDriverDutyRepository _duty;
        private readonly TransportLiveOptions _o;
        private readonly TimeProvider _clock;
        private readonly IStudentFeeBillingService _billing;

        public StudentTransportService(IStudentTransportRepository repo, IDriverDutyRepository duty, IOptions<TransportLiveOptions> options, TimeProvider clock, ILogger<StudentTransportService> logger, IStudentFeeBillingService billing) : base(logger)
        {
            _billing = billing;
            _repo = repo;
            _duty = duty;
            _o = options.Value;
            _clock = clock;
        }

        private DateTime Now => _clock.GetUtcNow().UtcDateTime;
        private Task<int?> ActiveIdAsync(CancellationToken ct) => _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);

        /// <summary>The year to work with: the given one (404 when it is not this school's) or the school's current one (409 when none is set).</summary>
        private async Task<(TransportYearRef? Year, ApiResponse<StudentTransportDto>? Error)> ResolveYearAsync(string schoolId, long? academicYearId, CancellationToken ct)
        {
            if (academicYearId != null)
            {
                var y = await _repo.GetYearAsync(schoolId, academicYearId.Value, ct);
                return y == null ? (null, Result<StudentTransportDto>(404, "Academic year not found.", null)) : (y, null);
            }
            var current = await _repo.GetCurrentYearAsync(schoolId, ct);
            return current == null ? (null, Result<StudentTransportDto>(409, "No current academic year is set. Set one first (School Setup > Academic Year).", null)) : (current, null);
        }

        private async Task<StudentTransportDto> BuildAsync(string schoolId, TransportStudentRef student, TransportYearRef year, int activeId, bool includeFees, bool includeOverride, CancellationToken ct)
        {
            var row = await _repo.GetAssignmentAsync(schoolId, student.StudentId, year.AcademicYearId, ct);
            var active = row != null && row.Row.StatusId == activeId;
            return new StudentTransportDto
            {
                StudentId = student.StudentId, StudentName = student.FullName, AcademicYearId = year.AcademicYearId, AcademicYearName = year.YearName, IsCurrentYear = year.IsCurrent, IsClosedYear = year.IsClosed, AcademicYearStart = year.StartDate, AcademicYearEnd = year.EndDate,
                Assignment = !active ? null : new StudentTransportAssignmentDto
                {
                    AreaId = row!.Row.AreaId, AreaName = row.AreaName, AreaIsActive = row.AreaStatusId == activeId,
                    StartDate = includeFees ? row.Row.StartDate : null, FeeAmount = includeFees ? (includeOverride ? row.Row.FeeAmount : row.Row.EffectiveFee) : null, OverrideAmount = includeOverride ? row.Row.OverrideAmount : null,
                    OverrideReason = includeOverride ? row.Row.OverrideReason : null, EffectiveFee = includeFees ? row.Row.EffectiveFee : null
                }
            };
        }

        // ---------------------------------------------------------------- School Admin / Principal
        public async Task<ApiResponse<StudentTransportDto>> GetAsync(string? schoolId, string studentId, long? academicYearId, CancellationToken ct, bool includeFees = false, bool includeOverride = false)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentTransportDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var activeId = await ActiveIdAsync(ct);
                if (activeId == null) return ConfigError<StudentTransportDto>($"Status '{StatusNames.Active}' ({StatusNames.GeneralType}) is missing in lut_status");
                var student = await _repo.GetStudentAsync(schoolId, studentId, ct);
                if (student == null) return Result<StudentTransportDto>(404, "Student not found.", null);
                var (year, error) = await ResolveYearAsync(schoolId, academicYearId, ct);
                if (error != null) return error;
                return Result(200, "Successfully fetched", await BuildAsync(schoolId, student, year!, activeId.Value, includeFees, includeOverride, ct));
            }
            catch (Exception ex) { return Error<StudentTransportDto>(ex, "fetching a student's transport"); }
        }

        /// <summary>
        /// Assign, change the area, reactivate, or set / clear the per-student amount override. Every outcome is ONE transaction: the assignment row, a history row and the fee sync that bills it
        /// (the shared generator: StudentFeeBillingService.SyncAsync). A closed year refuses all of it. What the student pays comes from the fee LOCKED on the row (copied from the area now), never read live.
        /// </summary>
        private async Task<ApiResponse<StudentTransportDto>> AssignCoreAsync(string? schoolId, string studentId, StudentTransportRequest? request, long userId, TransportChangePreviewDto? previewTo, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentTransportDto>(400, TenantMessages.NoSchool, null);
            if (request?.AreaId == null) return Result<StudentTransportDto>(400, "Choose a transport area.", null);
            var overrideProblem = OverrideProblem(request);
            if (overrideProblem != null) return Result<StudentTransportDto>(400, overrideProblem, null);
            try
            {
                var activeId = await ActiveIdAsync(ct);
                var inactiveId = await _repo.GetStatusIdByNameAsync(StatusNames.Inactive, StatusNames.GeneralType, ct);
                if (activeId == null || inactiveId == null) return ConfigError<StudentTransportDto>("Active / Inactive status is missing in lut_status");
                var student = await _repo.GetStudentAsync(schoolId, studentId, ct);
                if (student == null) return Result<StudentTransportDto>(404, "Student not found.", null);
                var (year, error) = await ResolveYearAsync(schoolId, request.AcademicYearId, ct);
                if (error != null) return error;
                if (year!.IsClosed) return Result<StudentTransportDto>(409, ClosedYear.Message, null);
                var area = await _repo.GetAreaAsync(schoolId, request.AreaId.Value, ct);
                if (area == null) return Result<StudentTransportDto>(404, "Transport area not found.", null);        // another school's area looks exactly like a missing one
                var areaFee = await _repo.GetAreaFeeAsync(schoolId, area.AreaId, ct) ?? 0m;
                var today = SchoolClock.Today();
                var existing = await _repo.GetForUpdateAsync(schoolId, studentId, year.AcademicYearId, ct);
                var isActiveNow = existing != null && existing.StatusId == activeId.Value;

                // the same area again with nothing to change is allowed even when the area has since been switched off; every other outcome needs an Active area
                var sameArea = isActiveNow && existing!.AreaId == area.AreaId;
                if (area.StatusId != activeId && !(sameArea && request.OverrideAmount == null && !request.ClearOverride))
                    return Result<StudentTransportDto>(400, $"The area '{area.Name}' is inactive. Choose an active area.", null);

                var starting = !isActiveNow;                                   // a first assignment or a reactivation: it has a start date
                var start = starting ? (request.StartDate ?? ClampToYear(today, year)) : existing!.StartDate;
                if (starting && (start < year.StartDate || start > year.EndDate))
                    return Result<StudentTransportDto>(400, $"The start date must be inside the academic year ({year.StartDate:dd MMM yyyy} to {year.EndDate:dd MMM yyyy}).", null);

                await using var tx = await _repo.BeginTransactionAsync(ct);
                if (previewTo != null) await _repo.LockBillingAsync(schoolId, ct);   // a preview runs the real thing and rolls it back, so it queues behind a billing action like any other
                var beforeDues = previewTo != null ? await _repo.GetTransportDuesAsync(schoolId, new[] { studentId }, ct) : null;
                var previousAreaName = existing != null && isActiveNow ? (await _repo.GetAreaAsync(schoolId, existing.AreaId, ct))?.Name : null;
                var previousFeeShown = existing != null && isActiveNow ? existing.FeeAmount : (decimal?)null;
                var action = "NONE";
                var feeType = await _repo.EnsureTransportFeeTypeAsync(schoolId, ct);
                if (!feeType.IsActive) return Result<StudentTransportDto>(409, "The Transport fee type is switched off. Switch it on in Fee Setup > Fee Types first.", null);
                var hadItem = starting && await _repo.HasStructureTransportItemWithDuesAsync(schoolId, studentId, year.AcademicYearId, feeType.FeeTypeId, ct);
                if (hadItem) return Result<StudentTransportDto>(409, $"{student.FullName} already has a Transport fee from the class fee structure for {year.YearName}. Remove the Transport line from that fee structure first (Fee Setup > Fee Structures), then assign the area here.", null);

                var now = Now;
                var created = existing == null;
                var events = new List<TbStudentTransportHistory>();
                TbStudentTransportHistory Event(string type, decimal? fee, decimal? previousFee, long? previousArea, string? reason) => new()
                {
                    SchoolId = schoolId, StudentId = studentId, AcademicYearId = year.AcademicYearId, EventType = type, AreaId = area.AreaId, PreviousAreaId = previousArea,
                    FeeAmount = fee, PreviousFeeAmount = previousFee, EffectiveDate = type == TbStudentTransportHistory.Assign || type == TbStudentTransportHistory.Reactivate ? start : today,
                    Reason = reason, CreatedBy = userId, CreatedAt = now
                };

                if (existing == null)
                {
                    existing = new TbStudentTransport
                    {
                        SchoolId = schoolId, StudentId = studentId, AcademicYearId = year.AcademicYearId, AreaId = area.AreaId, StatusId = activeId.Value, StartDate = start, FeeAmount = areaFee,
                        ChangedBy = userId, CreatedAt = now, UpdatedAt = now
                    };
                    ApplyOverride(existing, request, userId, now);
                    await _repo.AddAsync(existing, ct);
                    action = "ASSIGN";
                    var e = Event(TbStudentTransportHistory.Assign, areaFee, null, null, existing.OverrideReason);
                    e.OverrideAmount = existing.OverrideAmount;
                    events.Add(e);
                }
                else if (!isActiveNow)
                {
                    // assigning again after a stop reuses THE row; a fresh start: today's area fee, no earlier override unless one is given now
                    var previousArea = existing.AreaId; var previousFee = existing.FeeAmount;
                    existing.AreaId = area.AreaId; existing.StatusId = activeId.Value; existing.StartDate = start; existing.EndDate = null; existing.FeeAmount = areaFee;
                    existing.OverrideAmount = null; existing.OverrideReason = null; existing.OverrideBy = null; existing.OverrideAt = null;
                    ApplyOverride(existing, request, userId, now);
                    existing.ChangedBy = userId; existing.UpdatedAt = now;
                    action = "REACTIVATE";
                    var e = Event(TbStudentTransportHistory.Reactivate, areaFee, previousFee, previousArea, existing.OverrideReason);
                    e.OverrideAmount = existing.OverrideAmount;
                    events.Add(e);
                }
                else if (existing.AreaId != area.AreaId)
                {
                    // change of area: the new area's fee is locked from now; unpaid, not-yet-due installments are re-priced by the sync, paid and already-due ones stay as they are. An override belonged to the old area: it is cleared.
                    var previousArea = existing.AreaId; var previousFee = existing.FeeAmount;
                    existing.AreaId = area.AreaId; existing.FeeAmount = areaFee;
                    existing.OverrideAmount = null; existing.OverrideReason = null; existing.OverrideBy = null; existing.OverrideAt = null;
                    ApplyOverride(existing, request, userId, now);
                    existing.ChangedBy = userId; existing.UpdatedAt = now;
                    action = "CHANGE_AREA";
                    var e = Event(TbStudentTransportHistory.ChangeArea, areaFee, previousFee, previousArea, existing.OverrideReason);
                    e.OverrideAmount = existing.OverrideAmount;
                    events.Add(e);
                }
                else
                {
                    // the same area: only the override can change
                    if (request.ClearOverride && existing.OverrideAmount != null)
                    {
                        action = "OVERRIDE";
                        var e = Event(TbStudentTransportHistory.OverrideClear, existing.FeeAmount, existing.OverrideAmount, null, null);
                        existing.OverrideAmount = null; existing.OverrideReason = null; existing.OverrideBy = null; existing.OverrideAt = null; existing.ChangedBy = userId; existing.UpdatedAt = now;
                        events.Add(e);
                    }
                    else if (request.OverrideAmount != null && (existing.OverrideAmount != request.OverrideAmount || existing.OverrideReason != request.OverrideReason!.Trim()))
                    {
                        var previous = existing.OverrideAmount;
                        ApplyOverride(existing, request, userId, now);
                        existing.ChangedBy = userId; existing.UpdatedAt = now;
                        action = "OVERRIDE";
                        var e = Event(TbStudentTransportHistory.OverrideSet, existing.FeeAmount, previous, null, existing.OverrideReason);
                        e.OverrideAmount = existing.OverrideAmount;
                        events.Add(e);
                    }
                }

                try { await _repo.SaveChangesAsync(ct); }
                catch (DbUpdateException ex) when (ConstraintOf(ex) == UniqueIndex) { return Result<StudentTransportDto>(409, "This student's transport was just changed by someone else. Reload and try again.", null); }
                foreach (var e in events) { e.StudentTransportId = existing.StudentTransportId; await _repo.AddHistoryAsync(e, ct); }
                if (events.Count > 0) await _repo.SaveChangesAsync(ct);

                await _billing.SyncAsync(schoolId, studentId, year.AcademicYearId, null, ct);   // items + installments, in the same transaction
                if (previewTo != null)
                {
                    await FillPreviewAsync(previewTo, action, student.FullName, area.Name, previousAreaName, existing.FeeAmount, previousFeeShown, existing.OverrideAmount, existing.EffectiveFee, existing.StartDate, schoolId, studentId, beforeDues!, ct);
                    return Result<StudentTransportDto>(200, "Preview", null);   // the transaction is disposed without a commit: nothing above is kept
                }
                await tx.CommitAsync(ct);

                var message = created ? "Transport assigned" : events.Count == 0 ? "Transport unchanged" : "Transport updated";
                return Result(created ? 201 : 200, message, await BuildAsync(schoolId, student, year, activeId.Value, includeFees: true, includeOverride: true, ct));
            }
            catch (Exception ex) { return Error<StudentTransportDto>(ex, "assigning a student's transport"); }
        }

        /// <summary>Stops transport from today: the row goes Inactive with an end date; unpaid FUTURE installments are removed, paid and already-due ones stay. A closed year refuses it.</summary>
        private async Task<ApiResponse<StudentTransportDto>> RemoveCoreAsync(string? schoolId, string studentId, long? academicYearId, long userId, TransportChangePreviewDto? previewTo, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentTransportDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var activeId = await ActiveIdAsync(ct);
                var inactiveId = await _repo.GetStatusIdByNameAsync(StatusNames.Inactive, StatusNames.GeneralType, ct);
                if (activeId == null || inactiveId == null) return ConfigError<StudentTransportDto>("Active / Inactive status is missing in lut_status");
                var student = await _repo.GetStudentAsync(schoolId, studentId, ct);
                if (student == null) return Result<StudentTransportDto>(404, "Student not found.", null);
                var (year, error) = await ResolveYearAsync(schoolId, academicYearId, ct);
                if (error != null) return error;
                if (year!.IsClosed) return Result<StudentTransportDto>(409, ClosedYear.Message, null);

                var existing = await _repo.GetForUpdateAsync(schoolId, studentId, year.AcademicYearId, ct);
                if (existing != null && existing.StatusId != inactiveId.Value)
                {
                    var today = SchoolClock.Today();
                    var now = Now;
                    await using var tx = await _repo.BeginTransactionAsync(ct);
                    if (previewTo != null) await _repo.LockBillingAsync(schoolId, ct);
                    var beforeDues = previewTo != null ? await _repo.GetTransportDuesAsync(schoolId, new[] { studentId }, ct) : null;
                    var stoppedAreaName = (await _repo.GetAreaAsync(schoolId, existing.AreaId, ct))?.Name;
                    var stoppedFee = existing.FeeAmount;
                    existing.StatusId = inactiveId.Value;
                    existing.EndDate = today < existing.StartDate ? existing.StartDate : today;
                    existing.ChangedBy = userId;
                    existing.UpdatedAt = now;
                    await _repo.AddHistoryAsync(new TbStudentTransportHistory
                    {
                        SchoolId = schoolId, StudentTransportId = existing.StudentTransportId, StudentId = studentId, AcademicYearId = year.AcademicYearId, EventType = TbStudentTransportHistory.Stop,
                        AreaId = existing.AreaId, PreviousAreaId = existing.AreaId, FeeAmount = existing.FeeAmount, EffectiveDate = existing.EndDate.Value, CreatedBy = userId, CreatedAt = now
                    }, ct);
                    await _repo.SaveChangesAsync(ct);
                    await _billing.SyncAsync(schoolId, studentId, year.AcademicYearId, null, ct);
                    if (previewTo != null)
                    {
                        await FillPreviewAsync(previewTo, "STOP", student.FullName, null, stoppedAreaName, null, stoppedFee, null, null, null, schoolId, studentId, beforeDues!, ct);
                        return Result<StudentTransportDto>(200, "Preview", null);
                    }
                    await tx.CommitAsync(ct);
                }
                if (previewTo != null)
                {
                    previewTo.Action = "NONE"; previewTo.StudentName = student.FullName; previewTo.Message = "This student is not using school transport, so there is nothing to stop.";
                    return Result<StudentTransportDto>(200, "Preview", null);
                }
                return Result(200, existing == null ? "No transport was assigned" : "Transport removed", await BuildAsync(schoolId, student, year, activeId.Value, includeFees: true, includeOverride: true, ct));
            }
            catch (Exception ex) { return Error<StudentTransportDto>(ex, "removing a student's transport"); }
        }

        public Task<ApiResponse<StudentTransportDto>> AssignAsync(string? schoolId, string studentId, StudentTransportRequest? request, long userId, CancellationToken ct) =>
            AssignCoreAsync(schoolId, studentId, request, userId, null, ct);

        public Task<ApiResponse<StudentTransportDto>> RemoveAsync(string? schoolId, string studentId, long? academicYearId, long userId, CancellationToken ct) =>
            RemoveCoreAsync(schoolId, studentId, academicYearId, userId, null, ct);

        /// <summary>What an assign / change / override would do, worked out by doing it for real inside a transaction that is then rolled back: the fee, and which installments would be created, removed or kept.</summary>
        public async Task<ApiResponse<TransportChangePreviewDto>> PreviewAssignAsync(string? schoolId, string studentId, StudentTransportRequest? request, long userId, CancellationToken ct)
        {
            var box = new TransportChangePreviewDto();
            var r = await AssignCoreAsync(schoolId, studentId, request, userId, box, ct);
            return r.StatusCode == 200 ? Result(200, "Preview", box) : Result<TransportChangePreviewDto>(r.StatusCode, r.Message, null);
        }

        public async Task<ApiResponse<TransportChangePreviewDto>> PreviewRemoveAsync(string? schoolId, string studentId, long? academicYearId, long userId, CancellationToken ct)
        {
            var box = new TransportChangePreviewDto();
            var r = await RemoveCoreAsync(schoolId, studentId, academicYearId, userId, box, ct);
            return r.StatusCode == 200 ? Result(200, "Preview", box) : Result<TransportChangePreviewDto>(r.StatusCode, r.Message, null);
        }

        private async Task FillPreviewAsync(TransportChangePreviewDto to, string action, string studentName, string? areaName, string? previousAreaName, decimal? fee, decimal? previousFee, decimal? overrideAmount, decimal? effectiveFee,
            DateOnly? start, string schoolId, string studentId, List<TransportDueRow> before, CancellationToken ct)
        {
            var after = await _repo.GetTransportDuesAsync(schoolId, new[] { studentId }, ct);
            var setting = await _repo.GetBillingSettingAsync(schoolId, ct);
            to.Action = action; to.StudentName = studentName; to.AreaName = areaName; to.PreviousAreaName = previousAreaName; to.FeeAmount = fee; to.PreviousFeeAmount = previousFee;
            to.OverrideAmount = overrideAmount; to.EffectiveFee = effectiveFee; to.StartDate = start; to.Frequency = setting.FrequencyName; to.DueDay = setting.DueDay;
            TransportDiff.Fill(to, before, after, SchoolClock.Today());
        }

        // ---------------------------------------------------------------- helpers
        private static DateOnly ClampToYear(DateOnly day, TransportYearRef year) => day < year.StartDate ? year.StartDate : day > year.EndDate ? year.EndDate : day;

        /// <summary>The override rules (checked before anything is read): an amount needs a reason of at least 10 characters, 0 to 99,999,999.99 with at most 2 decimals; setting and clearing together is refused.</summary>
        private static string? OverrideProblem(StudentTransportRequest r)
        {
            if (r.OverrideAmount == null) return r.OverrideReason != null && !r.ClearOverride && !string.IsNullOrWhiteSpace(r.OverrideReason) ? "A reason is only used together with an override amount." : null;
            if (r.ClearOverride) return "Set an override amount or clear it, not both.";
            if (r.OverrideAmount < 0 || r.OverrideAmount > 99999999.99m || decimal.Round(r.OverrideAmount.Value, 2) != r.OverrideAmount) return "Enter an amount of 0 or more with at most 2 decimals.";
            if (string.IsNullOrWhiteSpace(r.OverrideReason) || r.OverrideReason.Trim().Length < OverrideReasonMinLength) return $"Give a reason of at least {OverrideReasonMinLength} characters for the amount.";
            if (r.OverrideReason.Trim().Length > 500) return "The reason can have at most 500 characters.";
            return null;
        }
        private const int OverrideReasonMinLength = 10;

        private static void ApplyOverride(TbStudentTransport row, StudentTransportRequest r, long userId, DateTime now)
        {
            if (r.OverrideAmount == null) return;
            row.OverrideAmount = r.OverrideAmount;
            row.OverrideReason = r.OverrideReason!.Trim();
            row.OverrideBy = userId;
            row.OverrideAt = now;
        }

        // ---------------------------------------------------------------- the student's own view
        public async Task<ApiResponse<MyBusDto>> GetMyBusAsync(string? schoolId, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<MyBusDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var now = Now;
                var activeId = await ActiveIdAsync(ct);
                if (activeId == null) return ConfigError<MyBusDto>($"Status '{StatusNames.Active}' ({StatusNames.GeneralType}) is missing in lut_status");

                // who: the student is the caller (the login id IS the student id); nothing in the request names a student
                var studentId = await _repo.GetStudentIdForLoginAsync(schoolId, userId, ct);
                if (studentId == null) return Result<MyBusDto>(404, "Your student record was not found.", null);

                var notAssigned = Result(200, "Not assigned", new MyBusDto { Assigned = false, ServerTime = now, Message = "You are not assigned to a school bus yet. Ask your school office." });
                var year = await _repo.GetCurrentYearAsync(schoolId, ct);
                if (year == null) return notAssigned;
                var row = await _repo.GetAssignmentAsync(schoolId, studentId, year.AcademicYearId, ct);
                if (row == null || row.Row.StatusId != activeId.Value) return notAssigned;

                var dto = new MyBusDto { Assigned = true, Area = new MyBusAreaDto { AreaName = row.AreaName }, ServerTime = now };
                if (row.AreaStatusId != activeId.Value)
                {
                    dto.Message = "Your bus area is not running right now. Ask your school office.";
                    return Result(200, "Successfully fetched", dto);
                }

                // every driver ON DUTY (an open session, Active driver) who covers the student's area: the same school, the same area
                var open = await _duty.ListOpenAsync(schoolId, row.Row.AreaId, null, activeId.Value, ct);
                var times = (await _duty.GetAreaTimesAsync(schoolId, row.Row.AreaId, open.Select(o => o.DriverId).ToList(), ct)).ToDictionary(t => t.DriverId);   // THIS area's link rows only
                var shown = new HashSet<string>();
                var buses = new List<(int Rank, MyBusItemDto Item)>();
                foreach (var r in open)
                {
                    var status = DutyRules.Status(r.ReceivedAt, now, _o);
                    if (status == DutyStatuses.Offline && (now - (r.ReceivedAt ?? r.SessionStartedAt)).TotalMinutes > _o.HideOfflineAfterMinutes) continue;   // the same hiding rule as the school's live board
                    var item = new MyBusItemDto { DriverName = r.DriverName, VehicleLabel = r.VehicleLabel, VehiclePlate = r.VehiclePlate, Status = status };
                    if (times.TryGetValue(r.DriverId, out var t))
                    {
                        item.MorningPickupTime = TransportRules.FormatTime(t.MorningPickupTime);
                        item.AfternoonDropTime = TransportRules.FormatTime(t.AfternoonDropTime);
                    }
                    shown.Add(r.DriverId);
                    if (status != DutyStatuses.Offline && r.ReceivedAt != null && r.Latitude != null && r.Longitude != null)
                    {
                        // OFFLINE never carries a position; STALE carries the last one and the app marks it clearly
                        item.Latitude = r.Latitude;
                        item.Longitude = r.Longitude;
                        item.AgeSeconds = DutyRules.AgeSeconds(r.ReceivedAt.Value, now);
                    }
                    buses.Add((status == DutyStatuses.Live ? 0 : status == DutyStatuses.Stale ? 1 : 2, item));
                }
                dto.Buses = buses.OrderBy(b => b.Rank).ThenBy(b => b.Item.DriverName).Select(b => b.Item).ToList();
                // everyone else with times on this area (not on duty, or an old offline session that is hidden above): the schedule, never a second entry for a driver already shown
                dto.Scheduled = (await _duty.ListScheduledAsync(schoolId, row.Row.AreaId, activeId.Value, ct)).Where(s => !shown.Contains(s.DriverId))
                    .Select(s => new MyBusScheduledDto { DriverName = s.DriverName, VehicleLabel = s.VehicleLabel, VehiclePlate = s.VehiclePlate,
                        MorningPickupTime = TransportRules.FormatTime(s.MorningPickupTime), AfternoonDropTime = TransportRules.FormatTime(s.AfternoonDropTime) }).ToList();
                if (dto.Buses.Count == 0) dto.Message = "No bus is on duty for your area right now.";
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<MyBusDto>(ex, "fetching a student's bus"); }
        }
    }
}
