using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>The lockable features. The codes match lut_features.feature_code (scripts 38 and 39); the web and mobile apps use the same strings.</summary>
    public static class FeatureCodes
    {
        public const string Students = "STUDENTS";
        public const string Promotion = "PROMOTION";
        public const string StudentLeaving = "STUDENT_LEAVING";
        public const string SectionChange = "SECTION_CHANGE";
        public const string TransferCertificates = "TRANSFER_CERTIFICATES";
        public const string FeeSetup = "FEE_SETUP";
        public const string Fees = "FEES";
        public const string Finance = "FINANCE";
        public const string Timetable = "TIMETABLE";
        public const string Attendance = "ATTENDANCE";
        public const string Homework = "HOMEWORK";
        public const string Assessments = "ASSESSMENTS";
        public const string Examinations = "EXAMINATIONS";
        public const string Employees = "EMPLOYEES";
        public const string Leave = "LEAVE";
        public const string Notices = "NOTICES";
        public const string Calendar = "CALENDAR";
        public const string Transport = "TRANSPORT";
        public const string LiveTracking = "LIVE_TRACKING";
        public const string Inventory = "INVENTORY";

        /// <summary>
        /// The paid modules: locked for a school until SMSS switches them on (lut_features.is_default = false, scripts 38 and 39). Nothing here gates a call (the
        /// database row does); it is what the website's free/paid list is checked against (smss-web/scripts/plan-rules.mjs).
        /// </summary>
        public static readonly IReadOnlyList<string> PaidByDefault = new[] { Examinations, Finance, Inventory, SectionChange, TransferCertificates };

        public static readonly IReadOnlyList<string> All = new[]
        {
            Students, Promotion, StudentLeaving, SectionChange, TransferCertificates, FeeSetup, Fees, Finance, Timetable, Attendance,
            Homework, Assessments, Examinations, Employees, Leave, Notices, Calendar, Transport, LiveTracking, Inventory,
        };
    }

    public static class FeatureLock
    {
        public const string Code = "FEATURE_LOCKED";
        public const string Message = "This feature is only available in the paid version.";

        /// <summary>
        /// The one rule. With no row for the school (<paramref name="enabled"/> null) the default applies. A row overrides it: locked, or open for good, or open on trial
        /// up to and including <paramref name="enabledUntil"/> (India date). An ended trial is locked, whatever the default.
        /// </summary>
        public static bool IsOpen(bool isDefault, bool? enabled, DateOnly? enabledUntil, DateOnly today) =>
            enabled is not { } on ? isDefault : on && (enabledUntil == null || enabledUntil.Value >= today);

        /// <summary>The 403 every locked call answers with.</summary>
        public static ApiResponse<T> Refusal<T>() => new() { Status = false, StatusCode = 403, Code = Code, Message = Message, Data = default };
    }
}
