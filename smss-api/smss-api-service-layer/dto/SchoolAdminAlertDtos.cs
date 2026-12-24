namespace smss_api_service_layer.dto
{
    public static class AlertCodes
    {
        public const string EmployeeLeavePending = "EMPLOYEE_LEAVE_PENDING";
        public const string StudentLeavePending = "STUDENT_LEAVE_PENDING";
        public const string SectionsWithoutClassTeacher = "SECTIONS_WITHOUT_CLASS_TEACHER";
        public const string FeesOverdue = "FEES_OVERDUE";
        public const string AttendanceNotMarkedToday = "ATTENDANCE_NOT_MARKED_TODAY";
        public const string PendingDocuments = "PENDING_DOCUMENTS";
        public const string PromotionPending = "PROMOTION_PENDING";
        public const string ParentDetailsIncomplete = "PARENT_DETAILS_INCOMPLETE";
    }

    public static class AlertSeverities
    {
        /// <summary>Something waits for the School Admin.</summary>
        public const string Attention = "ATTENTION";
        /// <summary>Checked, nothing to do.</summary>
        public const string Ok = "OK";
        /// <summary>The check itself failed: say so, never claim OK or 0.</summary>
        public const string Unavailable = "UNAVAILABLE";
    }

    /// <summary>One line of Alerts &amp; Reminders. Numbers only: the client owns the wording and the link. Count = how many (leave requests, sections, students); Amount only on FEES_OVERDUE.</summary>
    public class SchoolAdminAlertItemDto
    {
        public string Code { get; set; } = null!;
        public string Severity { get; set; } = null!;
        public int? Count { get; set; }
        public decimal? Amount { get; set; }
    }

    /// <summary>GET /api/Dashboard/school-admin/alerts. An item whose feature is locked, or that does not apply today (a Sunday, a holiday, no year, nothing to promote), is not in the list at all.</summary>
    public class SchoolAdminAlertsDto
    {
        public DateOnly Today { get; set; }
        public DashboardSessionDto? Session { get; set; }
        public List<SchoolAdminAlertItemDto> Items { get; set; } = new();
    }
}
