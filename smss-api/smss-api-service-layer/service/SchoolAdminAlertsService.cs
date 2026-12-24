using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Alerts &amp; Reminders of the School Admin dashboard. Every item is read from the same service or query as the screen it links to (leave queues, the class-teacher list, the Fee dashboard's overdue rule,
    /// "who hasn't marked", the pending-document and parent-detail counts of the Total Students roster, the pending promotion count), so the alert and the screen cannot disagree.
    /// Rules: an item whose feature the school has locked is left out; an item that does not apply (no year, a Sunday or Holiday, nothing to promote) is left out; an item that FAILS is UNAVAILABLE and the others carry on.
    /// Counts and one amount only: no names, no phone numbers, no salary.
    /// </summary>
    public class SchoolAdminAlertsService : ISchoolAdminAlertsService
    {
        /// <summary>"Attendance not marked today" is only raised from this time of day (India), or from the school's first period start when its timetable has one: before that nobody could have marked it yet.</summary>
        public static readonly TimeOnly DefaultAttendanceCutoff = new(10, 0);
        private readonly ISchoolAdminDashboardRepository _repo;
        private readonly IFeatureAccessService _features;
        private readonly IEmployeeLeaveService _employeeLeave;
        private readonly IStudentLeaveService _studentLeave;
        private readonly IClassTeacherService _classTeachers;
        private readonly IAttendanceService _attendance;
        private readonly IStudentDocumentService _documents;
        private readonly IGuardianService _guardians;
        private readonly IPromotionService _promotion;
        private readonly ILogger<SchoolAdminAlertsService> _logger;

        public SchoolAdminAlertsService(ISchoolAdminDashboardRepository repo, IFeatureAccessService features, IEmployeeLeaveService employeeLeave, IStudentLeaveService studentLeave, IClassTeacherService classTeachers,
            IAttendanceService attendance, IStudentDocumentService documents, IGuardianService guardians, IPromotionService promotion, ILogger<SchoolAdminAlertsService> logger)
        {
            _repo = repo; _features = features; _employeeLeave = employeeLeave; _studentLeave = studentLeave; _classTeachers = classTeachers;
            _attendance = attendance; _documents = documents; _guardians = guardians; _promotion = promotion; _logger = logger;
        }

        public async Task<ApiResponse<SchoolAdminAlertsDto>> GetAsync(string? schoolId, long? academicYearId, CancellationToken ct, DateOnly? today = null, TimeOnly? now = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            try
            {
                var active = await _repo.ActiveStatusIdAsync(ct) ?? throw new InvalidOperationException("The Active status is missing from lut_status.");
                var day = today ?? SchoolClock.Today();
                var time = now ?? SchoolClock.TimeNow();
                var year = academicYearId == null ? await _repo.CurrentYearAsync(schoolId, active, ct) : await _repo.YearAsync(schoolId, academicYearId.Value, ct);
                if (academicYearId != null && year == null) return Result(404, "Academic year not found.", null);

                var dto = new SchoolAdminAlertsDto
                {
                    Today = day,
                    Session = year == null ? null : new DashboardSessionDto { AcademicYearId = year.AcademicYearId, Name = year.YearName, StartDate = year.StartDate, EndDate = year.EndDate, IsCurrent = year.IsCurrent, IsClosed = year.IsClosed },
                };
                async Task Add(string code, string? feature, Func<Task<SchoolAdminAlertItemDto?>> build)
                {
                    try
                    {
                        if (feature != null && !await _features.IsOpenAsync(schoolId, feature, ct)) return;   // locked: not in the list at all
                        var item = await build();
                        if (item != null) dto.Items.Add(item);
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        _logger.LogWarning(ex, "School Admin alerts: {Code} could not be worked out", code);
                        dto.Items.Add(new SchoolAdminAlertItemDto { Code = code, Severity = AlertSeverities.Unavailable });   // never a guessed 0 or OK
                    }
                }

                // one after another: they share the request's DbContext
                await Add(AlertCodes.EmployeeLeavePending, FeatureCodes.Leave, async () =>
                    Counted(AlertCodes.EmployeeLeavePending, Need(await _employeeLeave.ListAsync(schoolId, true, LeaveStatuses.Pending, null, ct)).Count));
                await Add(AlertCodes.StudentLeavePending, FeatureCodes.Leave, async () =>
                    Counted(AlertCodes.StudentLeavePending, Need(await _studentLeave.ListAsync(schoolId, 0, true, null, LeaveStatuses.Pending, ct)).Count));
                await Add(AlertCodes.SectionsWithoutClassTeacher, null, async () =>
                    year == null ? null : Counted(AlertCodes.SectionsWithoutClassTeacher, Need(await _classTeachers.ListAsync(schoolId, year.AcademicYearId, ct)).UnassignedCount));
                await Add(AlertCodes.FeesOverdue, FeatureCodes.Fees, async () =>
                {
                    if (year == null || !await _repo.HasFeeItemsAsync(schoolId, year.AcademicYearId, ct)) return null;
                    var o = await _repo.OverdueFeesAsync(schoolId, year.AcademicYearId, day, ct);
                    return new SchoolAdminAlertItemDto { Code = AlertCodes.FeesOverdue, Severity = o.Students > 0 ? AlertSeverities.Attention : AlertSeverities.Ok, Count = o.Students, Amount = o.Amount };
                });
                await Add(AlertCodes.AttendanceNotMarkedToday, FeatureCodes.Attendance, async () =>
                {
                    // like the Today's Attendance card and the trend: today must be inside the viewed year, and a Sunday, a Holiday event or any non-working day is nobody's "unmarked" day
                    if (year == null || day < year.StartDate || day > year.EndDate) return null;
                    if (time < await AttendanceCutoffAsync(schoolId, active, ct)) return null;   // too early in the day: nobody has had the chance to mark yet
                    var missing = Need(await _attendance.GetMissingAsync(schoolId, day, year.AcademicYearId, ct));
                    return missing.IsWorkingDay ? Counted(AlertCodes.AttendanceNotMarkedToday, missing.Sections.Count) : null;
                });
                await Add(AlertCodes.PendingDocuments, FeatureCodes.Students, async () =>
                    Counted(AlertCodes.PendingDocuments, Need(year != null ? await _documents.CountPendingInYearAsync(schoolId, year.AcademicYearId, ct) : await _documents.CountPendingAsync(schoolId, ct))));
                await Add(AlertCodes.PromotionPending, FeatureCodes.Promotion, async () =>
                {
                    var p = Need(await _promotion.GetPendingAsync(schoolId, false, ct));
                    return p.HasPair ? Counted(AlertCodes.PromotionPending, p.Total) : null;
                });
                await Add(AlertCodes.ParentDetailsIncomplete, FeatureCodes.Students, async () =>
                {
                    var n = Need(year != null ? await _guardians.CountIncompleteInYearAsync(schoolId, year.AcademicYearId, ct) : await _guardians.CountIncompleteAsync(schoolId, ct));
                    return n > 0 ? Counted(AlertCodes.ParentDetailsIncomplete, n) : null;   // only ever listed when there is something to complete
                });

                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error while building the School Admin alerts");
                return Result(500, "Something went wrong. Please try again later.", null);
            }
        }

        /// <summary>The time of day from which an unmarked section is worth a reminder: the first period start of the school's default bell schedule, else 10:00. A failed read falls back to 10:00 rather than losing the alert.</summary>
        private async Task<TimeOnly> AttendanceCutoffAsync(string schoolId, int activeStatusId, CancellationToken ct)
        {
            try { return await _repo.FirstPeriodStartAsync(schoolId, activeStatusId, ct) ?? DefaultAttendanceCutoff; }
            catch (Exception ex) when (ex is not OperationCanceledException) { _logger.LogWarning(ex, "School Admin alerts: the first period start could not be read, using {Cutoff}", DefaultAttendanceCutoff); return DefaultAttendanceCutoff; }
        }

        private static SchoolAdminAlertItemDto Counted(string code, int count) =>
            new() { Code = code, Severity = count > 0 ? AlertSeverities.Attention : AlertSeverities.Ok, Count = count };

        /// <summary>The data of a service answer, or an exception (= this one item is UNAVAILABLE) when the answer was an error.</summary>
        private static T Need<T>(ApiResponse<T> r) =>
            r.Status && r.Data != null ? r.Data : throw new InvalidOperationException($"The answer was {r.StatusCode}: {r.Message}");

        private static ApiResponse<SchoolAdminAlertsDto> Result(int code, string message, SchoolAdminAlertsDto? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };
    }
}
