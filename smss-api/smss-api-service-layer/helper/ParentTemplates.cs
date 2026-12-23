namespace smss_api_service_layer.helper
{
    /// <summary>The template codes (also what the delivery log stores). The names Meta knows are WhatsAppOptions settings that default to these. The text and variables are in Docs/whatsapp-templates.md; a test keeps the two in step.</summary>
    public static class ParentTemplateCodes
    {
        public const string AccountReady = "parent_account_ready";
        public const string ChildAdded = "parent_child_added";
        public const string LoginHelp = "parent_login_help";
        public const string StudentLoginReady = "parent_student_login_ready";
        /// <summary>Sent to a SCHOOL (not a guardian) when it is registered. Named school_welcome because Meta rejected school_registered.</summary>
        public const string SchoolWelcome = "school_welcome";
        /// <summary>Sent to the primary guardian when an admission is confirmed (the student's name, the school and the student id; no parent name). Stage A.</summary>
        public const string StudentReady = "student_ready";
        /// <summary>Sent to the primary guardian when the student is marked absent today (parent alerts, stage B).</summary>
        public const string StudentAbsent = "parent_student_absent";
        /// <summary>Sent to the primary guardian when the student has a fee installment due this month (parent alerts, stage C).</summary>
        public const string FeeDue = "parent_fee_due";
        /// <summary>The ORDER is the section number in Docs/whatsapp-templates.md (a test checks it): append, never reorder.</summary>
        public static readonly string[] All = { AccountReady, ChildAdded, LoginHelp, StudentLoginReady, SchoolWelcome, StudentReady, StudentAbsent, FeeDue };
    }

    /// <summary>What a purpose is called in the delivery log (the resend limit counts deliveries per guardian and purpose).</summary>
    public static class MessagePurposes
    {
        public const string SetPassword = "SET_PASSWORD";
        public const string ResetPassword = "RESET_PASSWORD";
        public const string ChildAdded = "CHILD_ADDED";
        public const string StudentLogin = "STUDENT_LOGIN";
        /// <summary>A school was registered: the welcome message to the school's own WhatsApp number (no guardian; the delivery row points at the school admin's user).</summary>
        public const string SchoolRegistered = "SCHOOL_REGISTERED";
        /// <summary>An admission was confirmed: the "student_ready" message to the primary guardian.</summary>
        public const string StudentAdmitted = "STUDENT_ADMITTED";
        /// <summary>A student was marked absent today: the "parent_student_absent" message to the primary guardian.</summary>
        public const string AbsentAlert = "ABSENT_ALERT";
        /// <summary>An installment falls due this month: the "parent_fee_due" message to the primary guardian.</summary>
        public const string FeeDueAlert = "FEE_DUE_ALERT";
    }

    /// <summary>The variables of one WhatsApp template: the body variables in order, and the value of the button's URL variable (the token) when the template has one. Built by <see cref="ParentTemplates"/>.</summary>
    public sealed record WhatsAppContent(string TemplateCode, IReadOnlyList<string> BodyParameters, string? ButtonParameter);

    /// <summary>The ONE place that knows each template's variable order. Every template carries the school's name, so a message sent from the platform number still says which school it is from.</summary>
    public static class ParentTemplates
    {
        /// <summary>parent_account_ready: {{1}} guardian, {{2}} child, {{3}} school, {{4}} login id, {{5}} hours the link works; button = the set-password token.</summary>
        public static WhatsAppContent AccountReady(string guardianName, string childName, string schoolName, string loginId, int linkHours, string token) =>
            new(ParentTemplateCodes.AccountReady, new[] { guardianName, childName, schoolName, loginId, linkHours.ToString() }, token);

        /// <summary>parent_child_added: {{1}} guardian, {{2}} child, {{3}} school, {{4}} login id; button = a fixed link to the login page (no variable).</summary>
        public static WhatsAppContent ChildAdded(string guardianName, string childName, string schoolName, string loginId) =>
            new(ParentTemplateCodes.ChildAdded, new[] { guardianName, childName, schoolName, loginId }, null);

        /// <summary>parent_login_help (login help: the login id and a reset link): {{1}} guardian, {{2}} school, {{3}} login id, {{4}} minutes the link works; button = the reset token.</summary>
        public static WhatsAppContent LoginHelp(string guardianName, string schoolName, string loginId, int linkMinutes, string token) =>
            new(ParentTemplateCodes.LoginHelp, new[] { guardianName, schoolName, loginId, linkMinutes.ToString() }, token);

        /// <summary>parent_student_login_ready: {{1}} guardian, {{2}} student, {{3}} school, {{4}} the student's login id, {{5}} hours the link works; button = the set-password token.</summary>
        public static WhatsAppContent StudentLoginReady(string guardianName, string studentName, string schoolName, string studentLoginId, int linkHours, string token) =>
            new(ParentTemplateCodes.StudentLoginReady, new[] { guardianName, studentName, schoolName, studentLoginId, linkHours.ToString() }, token);

        /// <summary>school_welcome: {{1}} school name, {{2}} school id; the button is a fixed link to the login page (no variable), so there is NO button parameter. It never carries a password, token or link.</summary>
        public static WhatsAppContent SchoolWelcome(string schoolName, string schoolId) =>
            new(ParentTemplateCodes.SchoolWelcome, new[] { schoolName, schoolId }, null);

        /// <summary>student_ready: {{1}} student, {{2}} school, {{3}} student id. The approved text has NO parent name and NO button.</summary>
        public static WhatsAppContent StudentReady(string studentName, string schoolName, string studentId) =>
            new(ParentTemplateCodes.StudentReady, new[] { Clean(studentName), Clean(schoolName), Clean(studentId) }, null);

        /// <summary>parent_student_absent: {{1}} guardian, {{2}} student, {{3}} school, {{4}} the date (dd MMM yyyy, for example 23 Dec 2026). No button.</summary>
        public static WhatsAppContent StudentAbsent(string guardianName, string studentName, string schoolName, DateOnly date) =>
            new(ParentTemplateCodes.StudentAbsent, new[] { Clean(guardianName), Clean(studentName), Clean(schoolName), date.ToString("dd MMM yyyy", System.Globalization.CultureInfo.InvariantCulture) }, null);

        /// <summary>parent_fee_due: {{1}} guardian, {{2}} student, {{3}} school, {{4}} month (for example December 2026), {{5}} amount in Rs (see <see cref="Rupees"/>), {{6}} last date (dd MMM yyyy). No button.</summary>
        public static WhatsAppContent FeeDue(string guardianName, string studentName, string schoolName, DateOnly month, decimal amount, DateOnly lastDate) =>
            new(ParentTemplateCodes.FeeDue, new[]
            {
                Clean(guardianName), Clean(studentName), Clean(schoolName),
                month.ToString("MMMM yyyy", System.Globalization.CultureInfo.InvariantCulture), Rupees(amount),
                lastDate.ToString("dd MMM yyyy", System.Globalization.CultureInfo.InvariantCulture),
            }, null);

        /// <summary>The amount without a symbol (the template says "Rs"): whole rupees as "12500", paise only when there are some ("12500.50"). No thousands separator.</summary>
        public static string Rupees(decimal amount)
        {
            var r = Math.Round(amount, 2, MidpointRounding.AwayFromZero);
            return (r == Math.Truncate(r) ? r.ToString("0", System.Globalization.CultureInfo.InvariantCulture) : r.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture));
        }

        /// <summary>Meta refuses a body variable with a line break, a tab or a run of spaces: collapse all white space to single spaces.</summary>
        private static string Clean(string? value) => System.Text.RegularExpressions.Regex.Replace(value ?? "", @"\s+", " ").Trim();

        /// <summary>How many body variables each template has (the documentation must agree).</summary>
        public static int BodyVariableCount(string code) => code switch
        {
            ParentTemplateCodes.AccountReady => 5,
            ParentTemplateCodes.ChildAdded => 4,
            ParentTemplateCodes.LoginHelp => 4,
            ParentTemplateCodes.StudentLoginReady => 5,
            ParentTemplateCodes.SchoolWelcome => 2,
            ParentTemplateCodes.StudentReady => 3,
            ParentTemplateCodes.StudentAbsent => 4,
            ParentTemplateCodes.FeeDue => 6,
            _ => throw new ArgumentOutOfRangeException(nameof(code)),
        };
    }
}
