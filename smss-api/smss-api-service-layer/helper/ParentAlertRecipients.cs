using smss_api_db_layer.@interface;

namespace smss_api_service_layer.helper
{
    /// <summary>Why a notice was not sent (stored in the alert log as skip_reason; also the delivery log's wording where a channel refuses).</summary>
    public static class AlertSkipReasons
    {
        public const string NoGuardian = "NO_GUARDIAN", Inactive = "INACTIVE", NoConsent = "NO_CONSENT", NoNumber = "NO_NUMBER";
    }

    /// <summary>The kinds of automatic notice (the alert log's alert_type).</summary>
    public static class AlertTypes
    {
        public const string Absent = "ABSENT", FeeDue = "FEE_DUE";
        public const string Pending = "PENDING", Sent = "SENT", Skipped = "SKIPPED", Failed = "FAILED";
    }

    /// <summary>The ONE rule for "may this student's primary guardian be messaged": Active and not merged, consent on record, and a valid WhatsApp number. Shared by every automatic notice.</summary>
    public static class ParentAlertRecipients
    {
        /// <summary>The skip reason, or null when the guardian may be messaged (<paramref name="number"/> is then the stored +country-code number).</summary>
        public static string? Evaluate(AlertGuardianRow? guardian, int activeStatusId, out string? number)
        {
            number = null;
            if (guardian == null) return AlertSkipReasons.NoGuardian;
            if (guardian.StatusId != activeStatusId || guardian.MergedIntoGuardianId != null) return AlertSkipReasons.Inactive;
            if (guardian.ConsentGivenAt == null) return AlertSkipReasons.NoConsent;
            number = PhoneNumbers.Normalise(guardian.WhatsAppNumber);
            return number == null ? AlertSkipReasons.NoNumber : null;
        }

        public static string GuardianName(AlertGuardianRow g) => Join(g.FirstName, null, g.LastName);
        public static string StudentName(AlertCandidate c) => Join(c.FirstName, c.MiddleName, c.LastName);
        public static string StudentName(FeeDueCandidate c) => Join(c.FirstName, c.MiddleName, c.LastName);
        private static string Join(string first, string? middle, string? last) => string.Join(' ', new[] { first, middle, last }.Where(p => !string.IsNullOrWhiteSpace(p)));
    }
}
