using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The redesigned School Admin dashboard: database aggregates only, one query after another on the request's context. "Today" and "this month" are India dates.
    /// Definitions: collected = cash received (allocations of Active payments minus the discounted part, by India payment date); a due is cleared when amount_paid >= amount_due
    /// (a discount counts as paid); session = the current Active academic year from its start to today.
    /// </summary>
    public class SchoolAdminDashboardService : ISchoolAdminDashboardService
    {
        private const string PresentCode = "PRESENT";
        private readonly ISchoolAdminDashboardRepository _repo;
        private readonly ISchoolDashboardRepository _attendance;
        private readonly ILogger<SchoolAdminDashboardService> _logger;
        private readonly IStudentDocumentService? _documents;
        private readonly IGuardianService? _guardians;
        private readonly ILateFeeReportRepository? _lateFees;
        private readonly ISchoolLedgerRepository? _ledger;
        private readonly IFeatureAccessService? _features;
        private readonly IFeeReportService? _feeReport;

        public SchoolAdminDashboardService(ISchoolAdminDashboardRepository repo, ISchoolDashboardRepository attendance, ILogger<SchoolAdminDashboardService> logger, IStudentDocumentService? documents = null, IGuardianService? guardians = null, ILateFeeReportRepository? lateFees = null, ISchoolLedgerRepository? ledger = null, IFeatureAccessService? features = null, IFeeReportService? feeReport = null)
        {
            _features = features; _feeReport = feeReport;
            _repo = repo; _attendance = attendance; _logger = logger; _documents = documents; _guardians = guardians; _lateFees = lateFees; _ledger = ledger;
        }

        public async Task<ApiResponse<SchoolAdminDashboardDto>> GetAsync(string? schoolId, CancellationToken ct, DateOnly? todayOverride = null, long? academicYearId = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            try
            {
                var active = await _repo.ActiveStatusIdAsync(ct) ?? throw new InvalidOperationException("The Active status is missing from lut_status.");
                var today = todayOverride ?? SchoolClock.Today();
                var dto = new SchoolAdminDashboardDto { Today = today };

                var current = await _repo.CurrentYearAsync(schoolId, active, ct);
                dto.CurrentYearName = current?.YearName;
                // the year being VIEWED: the one asked for (404 for another school's, like any foreign id), else the current one
                var year = current;
                if (academicYearId != null)
                {
                    year = await _repo.YearAsync(schoolId, academicYearId.Value, ct);
                    if (year == null) return Result(404, "Academic year not found.", null);
                }
                if (year != null) dto.Session = new DashboardSessionDto { AcademicYearId = year.AcademicYearId, Name = year.YearName, StartDate = year.StartDate, EndDate = year.EndDate, IsCurrent = year.IsCurrent, IsClosed = year.IsClosed };

                // "this month" is the calendar month of today, moved INTO the viewed year's range when today is outside it
                var monthDay = MonthDay(today, year, out var clampedNote);
                var monthStart = new DateOnly(monthDay.Year, monthDay.Month, 1);
                var monthEnd = monthStart.AddMonths(1).AddDays(-1);
                dto.MonthStart = monthStart; dto.MonthEnd = monthEnd;
                dto.MonthClamped = clampedNote != null; dto.MonthNote = clampedNote;

                if (year != null)
                {
                    dto.TotalStudents = await _repo.EnrolledStudentsAsync(schoolId, active, year.AcademicYearId, ct);
                    dto.HasFeeSetup = await _repo.HasFeeItemsAsync(schoolId, year.AcademicYearId, ct);
                    if (dto.HasFeeSetup)
                    {
                        var fee = await _repo.FeeMonthAsync(schoolId, active, year.AcademicYearId, monthStart, monthEnd, ct);
                        dto.StudentsNotPaidThisMonth = fee.StudentsNotPaid;
                        dto.StudentsPaidThisMonth = fee.StudentsWithDues - fee.StudentsNotPaid;
                        dto.FeeOutstandingThisMonth = fee.Outstanding;
                        // India day boundaries as UTC instants: a payment at 23:30 IST on the last evening of the month belongs to that month.
                        // The running month stops at today; a past or future month is bounded by its own last day.
                        var monthEndExclusive = SchoolClock.StartOfDayUtc(monthEnd.AddDays(1));
                        var upTo = today >= monthStart && today <= monthEnd ? SchoolClock.StartOfDayUtc(today.AddDays(1)) : monthEndExclusive;
                        dto.FeeCollectedThisMonth = await _repo.CollectedAsync(schoolId, year.AcademicYearId, SchoolClock.StartOfDayUtc(monthStart), upTo, ct);
                        dto.IncomeThisMonth = dto.FeeCollectedThisMonth;   // this "Fees received" is fee collection only (a late fee is on its own tile, never added here). Other income does exist (tb_school_incomes) and is in Net this month, which reads the ledger.
                        if (_lateFees != null)
                        {
                            try { dto.LateFeeCollectedThisMonth = await _lateFees.GetLateFeeCollectedAsync(schoolId, year.AcademicYearId, SchoolClock.StartOfDayUtc(monthStart), upTo, ct); }
                            catch (Exception ex) { _logger.LogWarning(ex, "School Admin dashboard: could not read the late fee collected this month"); dto.LateFeeCollectedThisMonth = null; }
                        }
                        dto.IncomeThisSession = await _repo.CollectedAsync(schoolId, year.AcademicYearId, null, null, ct);
                        // the year-wide unpaid balance: the Fee dashboard's own figure, so this card and the Principal's agree
                        if (_feeReport != null)
                        {
                            try
                            {
                                var feeYear = await _feeReport.GetDashboardAsync(schoolId, year.AcademicYearId, null, null, 7, false, ct);
                                if (feeYear.Status && feeYear.Data != null) dto.FeeOutstandingYear = feeYear.Data.TotalOutstanding;
                                else _logger.LogWarning("School Admin dashboard: could not read the year-wide outstanding ({StatusCode})", feeYear.StatusCode);
                            }
                            catch (Exception ex) when (ex is not OperationCanceledException) { _logger.LogWarning(ex, "School Admin dashboard: could not read the year-wide outstanding"); }   // the card says Unavailable
                        }
                    }
                }
                dto.FinanceLocked = _features != null && !await _features.IsOpenAsync(schoolId, FeatureCodes.Finance, ct);
                if (!dto.FinanceLocked) await FillMoneyAsync(schoolId, year, monthStart, monthEnd, dto, ct);

                // today's marks belong to the viewed year only when today is inside it
                var att = year != null && (today < year.StartDate || today > year.EndDate) ? null
                    : (await _attendance.GetAttendanceByDayAsync(schoolId, today, today, PresentCode, ct)).FirstOrDefault();
                dto.AttendanceMarkedToday = att?.Marked ?? 0;
                dto.AttendancePresentToday = att?.Present ?? 0;

                // pending documents and parent details count the SAME students as "Total students" (Active, enrolled in the viewed year); with no year there is no roster, so the older whole-school count stands
                if (_documents != null)
                {
                    try
                    {
                        var pending = year != null ? await _documents.CountPendingInYearAsync(schoolId, year.AcademicYearId, ct) : await _documents.CountPendingAsync(schoolId, ct);
                        if (pending.Status) dto.StudentsWithPendingDocuments = pending.Data;
                        else _logger.LogWarning("School admin dashboard: could not count pending documents ({StatusCode}: {Message})", pending.StatusCode, pending.Message);
                    }
                    catch (Exception ex) { _logger.LogWarning(ex, "School admin dashboard: could not count pending documents"); }   // the tile says Unavailable; the rest of the dashboard is unaffected
                }

                if (_guardians != null)
                {
                    try
                    {
                        var incomplete = year != null ? await _guardians.CountIncompleteInYearAsync(schoolId, year.AcademicYearId, ct) : await _guardians.CountIncompleteAsync(schoolId, ct);
                        if (incomplete.Status) dto.ParentDetailsToComplete = incomplete.Data;
                        else _logger.LogWarning("School admin dashboard: could not count parent details to complete ({StatusCode}: {Message})", incomplete.StatusCode, incomplete.Message);
                    }
                    catch (Exception ex) { _logger.LogWarning(ex, "School admin dashboard: could not count parent details to complete"); }   // the tile says Unavailable; the rest of the dashboard is unaffected
                }

                if (year != null) dto.NewAdmissionsThisSession = await _repo.NewAdmissionsAsync(schoolId, active, year.StartDate, year.EndDate, ct);

                var emp = await _repo.EmployeesAsync(schoolId, active, ct);
                dto.Employees = new DashboardEmployeesDto
                {
                    Total = emp.Total, Teachers = emp.Teachers, Accountants = emp.Accountants, AdmissionStaff = emp.AdmissionStaff, Drivers = emp.Drivers,
                    Other = emp.Total - emp.Teachers - emp.Accountants - emp.AdmissionStaff - emp.Drivers,
                };
                dto.ActiveVehicles = await _repo.ActiveVehiclesAsync(schoolId, active, ct);
                try { dto.PendingAdmissions = await _repo.PendingAdmissionsAsync(schoolId, ct); }
                catch (Exception ex) when (ex is not OperationCanceledException) { _logger.LogWarning(ex, "School Admin dashboard: could not count the pending admissions"); }   // the card says Unavailable; the rest is unaffected
                dto.WhatsAppMissing = await _repo.WhatsAppMissingAsync(schoolId, ct);

                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error while building the School Admin dashboard");
                return Result(500, "Something went wrong. Please try again later.", null);
            }
        }

        /// <summary>
        /// Money out and the month's net, from the ONE ledger query behind the transactions list and the finance reports, so they cannot disagree. Voided entries are
        /// in no figure. Cash basis: by the date paid, so "this session" is every date of the viewed academic year, and the month is cut to the year's own dates.
        /// </summary>
        private async Task FillMoneyAsync(string schoolId, DashboardYearRow? year, DateOnly monthStart, DateOnly monthEnd, SchoolAdminDashboardDto dto, CancellationToken ct)
        {
            if (_ledger == null) return;
            try
            {
                Task<List<LedgerTotal>> Totals(DateOnly from, DateOnly to) => _ledger.GetTotalsAsync(schoolId, new LedgerFilter(from, to, null, null, null, null, null, false), ct);
                static decimal Out(List<LedgerTotal> t) => t.Where(x => x.Direction == "OUT").Sum(x => x.Amount);
                static decimal Salary(List<LedgerTotal> t) => t.Where(x => x.SourceType == "SALARY").Sum(x => x.Amount);

                var month = await Totals(year != null && year.StartDate > monthStart ? year.StartDate : monthStart, year != null && year.EndDate < monthEnd ? year.EndDate : monthEnd);
                var session = year == null ? null : await Totals(year.StartDate, year.EndDate);

                var moneyIn = month.Where(x => x.Direction == "IN").Sum(x => x.Amount);
                dto.ExpensesThisMonth = Out(month);
                dto.ExpensesThisSession = session == null ? null : Out(session);
                dto.Money = new SchoolAdminDashboardMoneyDto
                {
                    SalaryThisMonth = Salary(month), SalaryThisSession = session == null ? null : Salary(session),
                    MoneyInThisMonth = moneyIn, NetThisMonth = moneyIn - Out(month)
                };
                dto.ExpensesSetUp = true;
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { _logger.LogWarning(ex, "School Admin dashboard: could not read the expense figures"); }   // the tiles say Unavailable
        }

        /// <summary>The day whose calendar month is "this month": today when it is inside the year, else the year's first / last day, with a sentence saying so.</summary>
        public static DateOnly MonthDay(DateOnly today, DashboardYearRow? year, out string? note)
        {
            note = null;
            if (year == null || (today >= year.StartDate && today <= year.EndDate)) return today;
            var day = today < year.StartDate ? year.StartDate : year.EndDate;
            note = "Showing " + day.ToString("MMMM yyyy", System.Globalization.CultureInfo.InvariantCulture) + ": today is " + (today < year.StartDate ? "before" : "after") + " the academic year " + year.YearName + ".";
            return day;
        }

        private static ApiResponse<SchoolAdminDashboardDto> Result(int code, string message, SchoolAdminDashboardDto? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };
    }
}
