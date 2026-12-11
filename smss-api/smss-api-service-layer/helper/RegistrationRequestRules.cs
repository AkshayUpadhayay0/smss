using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>Cleaning and validation of the public registration form, and the email code. Pure functions (no database), so they are unit tested.</summary>
    public static class RegistrationRequestRules
    {
        public const int MaxRejectReason = 500;

        /// <summary>The same list the Super Admin's registration screen offers (CONTACT_TYPES in the web app).</summary>
        public static readonly IReadOnlyList<string> ContactTypes = new[] { "School Owner", "Principal", "Accountant", "Admin Staff" };

        private static readonly Regex Udise = new("^[0-9]{11}$", RegexOptions.Compiled);
        private static readonly Regex Mobile = new(Rx.Mobile, RegexOptions.Compiled);
        private static readonly Regex CodeShape = new("^[0-9]{6}$", RegexOptions.Compiled);

        /// <summary>Cleans <paramref name="r"/> in place and returns field -> message for everything wrong (empty when valid).</summary>
        public static Dictionary<string, string> CleanAndValidate(PublicSchoolRegistrationRequest r, DateOnly today)
        {
            var errors = new Dictionary<string, string>();

            r.SchoolName = EnquiryRules.Clean(r.SchoolName);
            r.SchoolCode = EnquiryRules.Clean(r.SchoolCode);
            r.SchoolMobile = EnquiryRules.Clean(r.SchoolMobile);
            r.WhatsAppNumber = EnquiryRules.Clean(r.WhatsAppNumber);
            r.ContactType = EnquiryRules.Clean(r.ContactType);
            r.ContactName = EnquiryRules.Clean(r.ContactName);
            r.ContactEmail = EnquiryRules.Clean(r.ContactEmail)?.ToLowerInvariant();
            r.ContactMobile = EnquiryRules.Clean(r.ContactMobile);

            if (r.SchoolName == null) errors["schoolName"] = "The school's name is required.";
            else if (r.SchoolName.Length > 250) errors["schoolName"] = "The school's name can be at most 250 characters.";

            if (r.SchoolCode == null || !Udise.IsMatch(r.SchoolCode)) errors["schoolCode"] = "UDISE code must be exactly 11 digits.";

            var year = AcademicYearRules.ForRegistration(new CurrentAcademicYearRequest { StartYear = r.AcademicStartYear }, today);
            if (year.Error != null) errors["academicStartYear"] = year.Error;

            if (r.SchoolMobile != null && !Mobile.IsMatch(r.SchoolMobile)) errors["schoolMobile"] = "Enter a valid 10-digit mobile number.";
            var whatsapp = PhoneNumbers.WhatsAppError(r.WhatsAppNumber, r.WhatsAppSameAsMobile, r.SchoolMobile, "The school's");
            if (whatsapp != null) errors["whatsAppNumber"] = whatsapp;

            if (r.ContactType == null || !ContactTypes.Contains(r.ContactType)) errors["contactType"] = "Choose the contact's role.";

            if (r.ContactName == null) errors["contactName"] = "The contact's name is required.";
            else if (r.ContactName.Length > 200) errors["contactName"] = "The contact's name can be at most 200 characters.";

            if (r.ContactEmail == null || r.ContactEmail.Length > 150 || !EnquiryRules.IsValidEmail(r.ContactEmail)) errors["contactEmail"] = "Enter a valid email address.";

            if (r.ContactMobile == null || !Mobile.IsMatch(r.ContactMobile)) errors["contactMobile"] = "Enter a valid 10-digit mobile number.";

            if (!r.Consent) errors["consent"] = "Please accept the privacy policy to continue.";

            return errors;
        }

        public static string NewCode() => RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");

        public static bool LooksLikeCode(string? code) => code != null && CodeShape.IsMatch(code);

        /// <summary>
        /// A 6-digit code has only a million values, so a plain hash could be reversed by anyone holding the table. It is keyed with the server's secret
        /// and bound to the one request it was made for.
        /// </summary>
        public static string HashCode(string serverKey, string requestTokenHash, string code)
        {
            var key = Encoding.UTF8.GetBytes(serverKey);
            return Convert.ToHexString(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes($"school-registration|{requestTokenHash}|{code}"))).ToLowerInvariant();
        }

        public static bool SameHash(string a, string b) => CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(a), Encoding.ASCII.GetBytes(b));
    }
}
