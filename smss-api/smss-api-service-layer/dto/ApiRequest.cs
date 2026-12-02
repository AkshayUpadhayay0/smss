using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Text;
using smss_api_service_layer.helper;

namespace smss_api_service_layer.dto
{
    internal class ApiRequest
    {
    }

    public static class Rx
    {
        public const string Mobile = @"^[6-9][0-9]{9}$";
        public const string Gstin = @"(?i)^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$";
        public const string Pan = @"(?i)^[A-Z]{5}[0-9]{4}[A-Z]$";
        public const string Pincode = @"^[1-9][0-9]{5}$";
    }

    // ---------- Contacts ----------
    public class SchoolContactRequest
    {
        [Required, StringLength(100)] public string ContactType { get; set; } = null!;   // School Owner, Principal, Accountant...
        [Required, StringLength(200)] public string ContactName { get; set; } = null!;
        [StringLength(150)] public string? Designation { get; set; }
        [EmailAddress, StringLength(150)] public string? Email { get; set; }
        [RegularExpression(Rx.Mobile, ErrorMessage = "Enter a valid 10-digit mobile number.")]
        public string? MobileNumber { get; set; }
        [RegularExpression(Rx.Mobile, ErrorMessage = "Enter a valid 10-digit mobile number.")]
        public string? AlternateMobileNumber { get; set; }
        public bool IsPrimary { get; set; }
        public int? StatusId { get; set; }
    }

    public class SchoolContactUpdateRequest : SchoolContactRequest
    {
        public long? ContactId { get; set; }   // present = update, null = add new
    }

    // ---------- School (shared fields) ----------
    public abstract class SchoolBaseRequest : IValidatableObject
    {
        [Required, StringLength(250)] public string SchoolName { get; set; } = null!;
        [StringLength(100)] public string? SchoolShortName { get; set; }

        public long? SchoolTypeId { get; set; }
        public long? SchoolLevelId { get; set; }
        public long? BoardTypeId { get; set; }
        [Range(1800, 32767)] public short? SchoolEstablishYear { get; set; }

        [RegularExpression(Rx.Gstin, ErrorMessage = "Invalid GSTIN.")] public string? SchoolGstin { get; set; }
        [RegularExpression(Rx.Pan, ErrorMessage = "Invalid PAN.")] public string? SchoolPan { get; set; }
        [StringLength(50)] public string? AffiliationNumber { get; set; }
        [StringLength(20)] public string? UdiseCode { get; set; }
        [StringLength(30)] public string? BoardSchoolCode { get; set; }

        public int? CountryId { get; set; }
        public int? StateId { get; set; }
        public int? DistrictId { get; set; }
        public int? CityId { get; set; }

        [StringLength(250)] public string? AddressLine1 { get; set; }
        [StringLength(250)] public string? AddressLine2 { get; set; }
        [RegularExpression(Rx.Pincode, ErrorMessage = "Invalid pincode.")] public string? Pincode { get; set; }

        [EmailAddress, StringLength(150)] public string? Email { get; set; }
        [RegularExpression(Rx.Mobile, ErrorMessage = "Enter a valid 10-digit mobile number.")]
        public string? MobileNumber { get; set; }
        [Url, StringLength(200)] public string? Website { get; set; }
        //public string? LogoUrl { get; set; }

        /// <summary>Mandatory: 10 digits, or with the country code. Not mandatory when <see cref="WhatsAppSameAsMobile"/> is ticked (the mobile number is then used).</summary>
        [StringLength(25)] public string? WhatsAppNumber { get; set; }
        public bool WhatsAppSameAsMobile { get; set; }
        /// <summary>The school's location: Super Admin only (a School Admin's own edit has no such fields). Both or neither.</summary>
        public decimal? Latitude { get; set; }
        public decimal? Longitude { get; set; }

        // The legacy subscription_* fields are no longer part of this request: subscriptions live in
        // tb_school_subscriptions. A client that still sends them has them ignored (unknown JSON members are skipped).
        public int? SchoolStatusId { get; set; }

        public virtual IEnumerable<ValidationResult> Validate(ValidationContext context)
        {
            if (SchoolEstablishYear > DateTime.UtcNow.Year)
                yield return new ValidationResult("Establish year cannot be in the future.", new[] { nameof(SchoolEstablishYear) });

            // Geography: the DB uses composite foreign keys, so parents are required for children
            if (StateId.HasValue && !CountryId.HasValue)
                yield return new ValidationResult("CountryId is required when StateId is given.", new[] { nameof(CountryId) });
            if (DistrictId.HasValue && !StateId.HasValue)
                yield return new ValidationResult("StateId is required when DistrictId is given.", new[] { nameof(StateId) });
            if (CityId.HasValue && !DistrictId.HasValue)
                yield return new ValidationResult("DistrictId is required when CityId is given.", new[] { nameof(DistrictId) });

            var w = PhoneNumbers.WhatsAppError(WhatsAppNumber, WhatsAppSameAsMobile, MobileNumber, "The school's");
            if (w != null) yield return new ValidationResult(w, new[] { nameof(WhatsAppNumber) });
            var l = SchoolLocation.Error(Latitude, Longitude);
            if (l != null) yield return new ValidationResult(l, new[] { nameof(Latitude) });
        }

        protected static IEnumerable<ValidationResult> ValidateContacts(IEnumerable<SchoolContactRequest>? contacts, string field)
        {
            var list = contacts?.ToList();
            if (list == null || list.Count == 0) yield break;
            if (list.Count(c => c.IsPrimary) != 1)
                yield return new ValidationResult("Exactly one contact must be marked as primary.", new[] { field });
        }
    }

    // ---------- Create / Update ----------
    /// <summary>The school's first, current academic year (asked at registration). The server derives the NAME from the dates; the client never sends one.</summary>
    public class CurrentAcademicYearRequest
    {
        /// <summary>The calendar year the academic year starts in, e.g. 2026 for 2026-27.</summary>
        [Required(ErrorMessage = "The start year of the current academic year is required.")] public int? StartYear { get; set; }
        /// <summary>Optional: defaults to 1 April of the start year.</summary>
        public DateOnly? StartDate { get; set; }
        /// <summary>Optional: defaults to 31 March of the next year (or one year after a given start date).</summary>
        public DateOnly? EndDate { get; set; }
    }

    public class CreateSchoolRequest : SchoolBaseRequest
    {
        [Required(ErrorMessage = "The school's current academic year is required.")]
        public CurrentAcademicYearRequest? CurrentAcademicYear { get; set; }

        [Required, StringLength(100)]
        [RegularExpression(SchoolCodeRules.Pattern, ErrorMessage = SchoolCodeRules.Message)]
        public string SchoolCode { get; set; } = null!;
        public List<SchoolContactRequest> Contacts { get; set; } = new();

        public override IEnumerable<ValidationResult> Validate(ValidationContext context)
        {
            foreach (var r in base.Validate(context)) yield return r;
            foreach (var r in ValidateContacts(Contacts, nameof(Contacts))) yield return r;
        }
    }

    // A School Admin editing their own school. Deliberately standalone (not a SchoolBaseRequest) so it can
    // never carry subscription or status fields, and has no contacts.
    public class UpdateMySchoolProfileRequest : IValidatableObject
    {
        [Required, StringLength(250)] public string SchoolName { get; set; } = null!;
        [StringLength(100)] public string? SchoolShortName { get; set; }

        public long? SchoolTypeId { get; set; }
        public long? SchoolLevelId { get; set; }
        public long? BoardTypeId { get; set; }
        [Range(1800, 32767)] public short? SchoolEstablishYear { get; set; }

        [RegularExpression(Rx.Gstin, ErrorMessage = "Invalid GSTIN.")] public string? SchoolGstin { get; set; }
        [RegularExpression(Rx.Pan, ErrorMessage = "Invalid PAN.")] public string? SchoolPan { get; set; }
        [StringLength(50)] public string? AffiliationNumber { get; set; }
        [StringLength(20)] public string? UdiseCode { get; set; }
        [StringLength(30)] public string? BoardSchoolCode { get; set; }

        public int? CountryId { get; set; }
        public int? StateId { get; set; }
        public int? DistrictId { get; set; }
        public int? CityId { get; set; }

        [StringLength(250)] public string? AddressLine1 { get; set; }
        [StringLength(250)] public string? AddressLine2 { get; set; }
        [RegularExpression(Rx.Pincode, ErrorMessage = "Invalid pincode.")] public string? Pincode { get; set; }

        [EmailAddress, StringLength(150)] public string? Email { get; set; }
        [RegularExpression(Rx.Mobile, ErrorMessage = "Enter a valid 10-digit mobile number.")]
        public string? MobileNumber { get; set; }
        [Url, StringLength(200)] public string? Website { get; set; }

        /// <summary>Mandatory on every edit: 10 digits, or with the country code. Not mandatory when <see cref="WhatsAppSameAsMobile"/> is ticked.</summary>
        [StringLength(25)] public string? WhatsAppNumber { get; set; }
        public bool WhatsAppSameAsMobile { get; set; }
        // Deliberately NO Latitude / Longitude here: the location is the Super Admin's. A body that carries them is read without them (unknown JSON members are skipped).

        public IEnumerable<ValidationResult> Validate(ValidationContext context)
        {
            var w = PhoneNumbers.WhatsAppError(WhatsAppNumber, WhatsAppSameAsMobile, MobileNumber, "The school's");
            if (w != null) yield return new ValidationResult(w, new[] { nameof(WhatsAppNumber) });
            if (SchoolEstablishYear > DateTime.UtcNow.Year)
                yield return new ValidationResult("Establish year cannot be in the future.", new[] { nameof(SchoolEstablishYear) });

            if (StateId.HasValue && !CountryId.HasValue)
                yield return new ValidationResult("CountryId is required when StateId is given.", new[] { nameof(CountryId) });
            if (DistrictId.HasValue && !StateId.HasValue)
                yield return new ValidationResult("StateId is required when DistrictId is given.", new[] { nameof(StateId) });
            if (CityId.HasValue && !DistrictId.HasValue)
                yield return new ValidationResult("DistrictId is required when CityId is given.", new[] { nameof(DistrictId) });
        }
    }

    public class UpdateSchoolRequest : SchoolBaseRequest
    {
        public List<SchoolContactUpdateRequest> Contacts { get; set; } = new();

        public override IEnumerable<ValidationResult> Validate(ValidationContext context)
        {
            foreach (var r in base.Validate(context)) yield return r;
            foreach (var r in ValidateContacts(Contacts, nameof(Contacts))) yield return r;
        }
    }
}
