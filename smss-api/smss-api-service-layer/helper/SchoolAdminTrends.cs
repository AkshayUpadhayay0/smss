using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>Pure pieces of the School Admin trend charts (no database).</summary>
    public static class SchoolAdminTrends
    {
        /// <summary>
        /// The last <paramref name="count"/> school days up to and including <paramref name="today"/>, oldest first. A day is a school day when <paramref name="isSchoolDay"/> says so (the Attendance
        /// day rule: not a Sunday, not a Holiday event, inside the year). Looks back at most <paramref name="lookbackDays"/> calendar days, so a long holiday cannot make it run on.
        /// </summary>
        public static List<DateOnly> LastSchoolDays(DateOnly today, int count, int lookbackDays, Func<DateOnly, bool> isSchoolDay)
        {
            var days = new List<DateOnly>();
            for (var i = 0; i < lookbackDays && days.Count < count; i++)
            {
                var d = today.AddDays(-i);
                if (isSchoolDay(d)) days.Add(d);
            }
            days.Reverse();
            return days;
        }

        /// <summary>One point per school day. A day with no marks is Marked = 0 with a null percentage (a gap). Marks on a day that is not in <paramref name="days"/> (a Sunday) are ignored.</summary>
        public static List<AttendanceTrendPointDto> Points(IEnumerable<DateOnly> days, IEnumerable<SchoolAttendanceDayRow> rows)
        {
            var byDate = rows.GroupBy(r => r.Date).ToDictionary(g => g.Key, g => (Marked: g.Sum(r => r.Marked), Present: g.Sum(r => r.Present)));
            return days.Select(d =>
            {
                byDate.TryGetValue(d, out var r);
                return new AttendanceTrendPointDto { Date = d, Marked = r.Marked, Present = r.Present, PresentPercent = DashboardTrends.PresentPercent(r.Present, r.Marked) };
            }).ToList();
        }

        /// <summary>Present / marked over all the marks of the days (null when nothing is marked).</summary>
        public static decimal? Average(IReadOnlyCollection<AttendanceTrendPointDto> points) =>
            DashboardTrends.PresentPercent(points.Sum(p => p.Present), points.Sum(p => p.Marked));

        /// <summary>The first day of each of the last <paramref name="months"/> months ending with <paramref name="viewedMonth"/>, minus those that ended before <paramref name="yearStart"/>.</summary>
        public static List<DateOnly> FeeMonths(DateOnly viewedMonth, DateOnly yearStart, int months) =>
            Enumerable.Range(0, months).Select(i => viewedMonth.AddMonths(i - (months - 1))).Where(m => m.AddMonths(1).AddDays(-1) >= yearStart).ToList();
    }
}
