namespace smss_api_service_layer.dto
{
    /// <summary>Why a trend has nothing to draw. The client says it in words; a trend is never drawn from invented zeros.</summary>
    public static class TrendEmptyReasons
    {
        /// <summary>The school has no academic year to look at.</summary>
        public const string NoYear = "NO_YEAR";
        /// <summary>Attendance only: today is outside the viewed year (the same answer as the Today's Attendance card).</summary>
        public const string OutsideYear = "OUTSIDE_YEAR";
        /// <summary>Attendance only: the viewed year has no school day up to today.</summary>
        public const string NoSchoolDays = "NO_SCHOOL_DAYS";
        /// <summary>Fees only: no fee was ever assigned in the viewed year (the card says "No fee structure yet").</summary>
        public const string NoFeeSetup = "NO_FEE_SETUP";
    }

    /// <summary>GET api/Dashboard/school-admin/attendance-trend: the last 14 SCHOOL days (no Sundays, Holiday events or days outside the year), oldest first. Numbers only.</summary>
    public class SchoolAdminAttendanceTrendDto
    {
        /// <summary>Today in India.</summary>
        public DateOnly Today { get; set; }
        /// <summary>The academic year being viewed; null when the school has none.</summary>
        public DashboardSessionDto? Session { get; set; }
        /// <summary>The school days, oldest first (at most 14, fewer early in a year). A school day nobody has marked has Marked = 0 and a null percentage: a gap, never 0%.</summary>
        public List<AttendanceTrendPointDto> Days { get; set; } = new();
        /// <summary>How many of those days have at least one mark.</summary>
        public int DaysMarked { get; set; }
        /// <summary>Present / marked over every mark of those days, school-wide (so a big day weighs more than a small one), one decimal; null when no day is marked.</summary>
        public decimal? AveragePercent { get; set; }
        /// <summary>Set (see <see cref="TrendEmptyReasons"/>) when there is nothing to draw.</summary>
        public string? EmptyReason { get; set; }
    }

    public class SchoolAdminFeeTrendMonthDto
    {
        /// <summary>The first day of the month.</summary>
        public DateOnly Month { get; set; }
        /// <summary>"Nov 2026".</summary>
        public string Label { get; set; } = null!;
        /// <summary>Fees received that month against the viewed year's installments: the Fee Collected card's own definition, so for the highlighted month it is the card's figure.</summary>
        public decimal Amount { get; set; }
        /// <summary>The month the Fee Collected card shows (the last bar).</summary>
        public bool IsCurrent { get; set; }
    }

    /// <summary>GET api/Dashboard/school-admin/fee-trend: the last 6 months of the VIEWED academic year, oldest first; a month that ended before the year began is left out, not drawn as 0.</summary>
    public class SchoolAdminFeeTrendDto
    {
        public DateOnly Today { get; set; }
        public DashboardSessionDto? Session { get; set; }
        /// <summary>The month the Fee Collected card shows: this month, or the year's first / last month when today is outside the year.</summary>
        public DateOnly ViewedMonth { get; set; }
        public List<SchoolAdminFeeTrendMonthDto> Months { get; set; } = new();
        public string? EmptyReason { get; set; }
    }
}
