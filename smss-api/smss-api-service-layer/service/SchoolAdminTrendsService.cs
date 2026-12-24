using System.Globalization;
using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The attendance and fee charts of the School Admin dashboard. Attendance = present / marked school-wide on each of the last 14 SCHOOL days (the Attendance day rule: no Sunday, no Holiday event, nothing outside the
    /// year), exactly as the Today's Attendance card. Fees = what the Fee Collected card counts, month by month, for the viewed academic year only. "Today" and the month edges are India time.
    /// </summary>
    public class SchoolAdminTrendsService : ISchoolAdminTrendsService
    {
        public const int SchoolDays = 14, Months = 6, LookbackDays = 60;
        private const string PresentCode = "PRESENT";
        private readonly ISchoolAdminDashboardRepository _repo;
        private readonly ISchoolDashboardRepository _attendance;
        private readonly IAttendanceRepository _calendar;
        private readonly ILogger<SchoolAdminTrendsService> _logger;

        public SchoolAdminTrendsService(ISchoolAdminDashboardRepository repo, ISchoolDashboardRepository attendance, IAttendanceRepository calendar, ILogger<SchoolAdminTrendsService> logger)
        {
            _repo = repo; _attendance = attendance; _calendar = calendar; _logger = logger;
        }

        public async Task<ApiResponse<SchoolAdminAttendanceTrendDto>> GetAttendanceTrendAsync(string? schoolId, long? academicYearId, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SchoolAdminAttendanceTrendDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var active = await _repo.ActiveStatusIdAsync(ct) ?? throw new InvalidOperationException("The Active status is missing from lut_status.");
                var day = today ?? SchoolClock.Today();
                var (year, notFound) = await YearAsync(schoolId, active, academicYearId, ct);
                if (notFound) return Result<SchoolAdminAttendanceTrendDto>(404, "Academic year not found.", null);

                var dto = new SchoolAdminAttendanceTrendDto { Today = day, Session = Session(year) };
                if (year == null) { dto.EmptyReason = TrendEmptyReasons.NoYear; return Result(200, "Successfully fetched", dto); }
                // like the Today's Attendance card: today's marks belong to the viewed year only when today is inside it
                if (day < year.StartDate || day > year.EndDate) { dto.EmptyReason = TrendEmptyReasons.OutsideYear; return Result(200, "Successfully fetched", dto); }

                var holidays = await _calendar.GetHolidaysAsync(schoolId, day.AddDays(-(LookbackDays - 1)), day, active, ct);
                var days = SchoolAdminTrends.LastSchoolDays(day, SchoolDays, LookbackDays, d => AttendanceDayRules.Classify(d, year.StartDate, year.EndDate, holidays).IsWorkingDay);
                if (days.Count == 0) { dto.EmptyReason = TrendEmptyReasons.NoSchoolDays; return Result(200, "Successfully fetched", dto); }

                var rows = await _attendance.GetAttendanceByDayAsync(schoolId, days[0], day, PresentCode, ct);
                dto.Days = SchoolAdminTrends.Points(days, rows);
                dto.DaysMarked = dto.Days.Count(p => p.Marked > 0);
                dto.AveragePercent = SchoolAdminTrends.Average(dto.Days);
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error while building the School Admin attendance trend");
                return Result<SchoolAdminAttendanceTrendDto>(500, "Something went wrong. Please try again later.", null);
            }
        }

        public async Task<ApiResponse<SchoolAdminFeeTrendDto>> GetFeeTrendAsync(string? schoolId, long? academicYearId, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SchoolAdminFeeTrendDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var active = await _repo.ActiveStatusIdAsync(ct) ?? throw new InvalidOperationException("The Active status is missing from lut_status.");
                var day = today ?? SchoolClock.Today();
                var (year, notFound) = await YearAsync(schoolId, active, academicYearId, ct);
                if (notFound) return Result<SchoolAdminFeeTrendDto>(404, "Academic year not found.", null);

                var dto = new SchoolAdminFeeTrendDto { Today = day, Session = Session(year) };
                if (year == null) { dto.EmptyReason = TrendEmptyReasons.NoYear; return Result(200, "Successfully fetched", dto); }
                if (!await _repo.HasFeeItemsAsync(schoolId, year.AcademicYearId, ct)) { dto.EmptyReason = TrendEmptyReasons.NoFeeSetup; return Result(200, "Successfully fetched", dto); }

                // the month the Fee Collected card shows (today's month, moved into the year when today is outside it)
                var monthDay = SchoolAdminDashboardService.MonthDay(day, year, out _);
                var viewed = new DateOnly(monthDay.Year, monthDay.Month, 1);
                dto.ViewedMonth = viewed;
                foreach (var month in SchoolAdminTrends.FeeMonths(viewed, year.StartDate, Months))
                {
                    // the same India day edges and the same query as the card: the running month stops at today, any other month at its own last day
                    var monthEnd = month.AddMonths(1).AddDays(-1);
                    var upTo = day >= month && day <= monthEnd ? SchoolClock.StartOfDayUtc(day.AddDays(1)) : SchoolClock.StartOfDayUtc(monthEnd.AddDays(1));
                    var amount = await _repo.CollectedAsync(schoolId, year.AcademicYearId, SchoolClock.StartOfDayUtc(month), upTo, ct);
                    dto.Months.Add(new SchoolAdminFeeTrendMonthDto { Month = month, Label = month.ToString("MMM yyyy", CultureInfo.InvariantCulture), Amount = amount, IsCurrent = month == viewed });
                }
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error while building the School Admin fee trend");
                return Result<SchoolAdminFeeTrendDto>(500, "Something went wrong. Please try again later.", null);
            }
        }

        /// <summary>The year being viewed: the one asked for (notFound when it is not this school's), else the current one (null when the school has none).</summary>
        private async Task<(DashboardYearRow? Year, bool NotFound)> YearAsync(string schoolId, int active, long? academicYearId, CancellationToken ct)
        {
            if (academicYearId == null) return (await _repo.CurrentYearAsync(schoolId, active, ct), false);
            var year = await _repo.YearAsync(schoolId, academicYearId.Value, ct);
            return (year, year == null);
        }

        private static DashboardSessionDto? Session(DashboardYearRow? y) =>
            y == null ? null : new DashboardSessionDto { AcademicYearId = y.AcademicYearId, Name = y.YearName, StartDate = y.StartDate, EndDate = y.EndDate, IsCurrent = y.IsCurrent, IsClosed = y.IsClosed };

        private static ApiResponse<T> Result<T>(int code, string message, T? data) where T : class =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };
    }
}
