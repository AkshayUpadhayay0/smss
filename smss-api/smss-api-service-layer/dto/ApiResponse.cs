using System;
using System.Collections.Generic;
using System.Text;

namespace smss_api_service_layer.dto
{
    public class ApiResponse<T>
    {
        public bool Status { get; set; }

        public int StatusCode { get; set; }

        public string Message { get; set; } = string.Empty;
        public T? Data { get; set; }

        /// <summary>A machine-readable reason, only where a client must react to it (FEATURE_LOCKED). Left out of the JSON otherwise.</summary>
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        public string? Code { get; set; }
    }


    public class SchoolContactResponse
    {
        public long ContactId { get; set; }
        public string ContactType { get; set; } = null!;
        public string ContactName { get; set; } = null!;
        public string? Designation { get; set; }
        public string? Email { get; set; }
        public string? MobileNumber { get; set; }
        public string? AlternateMobileNumber { get; set; }
        public bool IsPrimary { get; set; }
        public int? StatusId { get; set; }
    }

    public class SchoolResponse
    {
        public string SchoolId { get; set; } = null!;
        public string SchoolCode { get; set; } = null!;
        public string SchoolName { get; set; } = null!;
        public string? SchoolShortName { get; set; }
        public long? SchoolTypeId { get; set; }
        public long? SchoolLevelId { get; set; }
        public long? BoardTypeId { get; set; }
        public short? SchoolEstablishYear { get; set; }
        public string? SchoolGstin { get; set; }
        public string? SchoolPan { get; set; }
        public string? AffiliationNumber { get; set; }
        public string? UdiseCode { get; set; }
        public string? BoardSchoolCode { get; set; }
        public int? CountryId { get; set; }
        public int? StateId { get; set; }
        public int? DistrictId { get; set; }
        public int? CityId { get; set; }
        public string? AddressLine1 { get; set; }
        public string? AddressLine2 { get; set; }
        public string? Pincode { get; set; }
        public string? Email { get; set; }
        public string? MobileNumber { get; set; }
        /// <summary>With the country code; null for a school registered before it was collected (the page asks for it).</summary>
        public string? WhatsAppNumber { get; set; }
        /// <summary>Set by the Super Admin only; read-only for the school.</summary>
        public decimal? Latitude { get; set; }
        public decimal? Longitude { get; set; }
        public string? Website { get; set; }
        public string? LogoUrl { get; set; }
        public int? SchoolStatusId { get; set; }
        public bool ShowOnWebsite { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
        public List<SchoolContactResponse> Contacts { get; set; } = new();
    }

    // Returned once, right after registration
    public class SchoolRegistrationResponse
    {
        public SchoolResponse School { get; set; } = null!;
        /// <summary>The login id (org_user_id) to sign in with — the same value as the school id.</summary>
        public string LoginId { get; set; } = null!;
        public string TemporaryPassword { get; set; } = null!;
        public bool EmailSent { get; set; }
        public string? EmailSentTo { get; set; }
        /// <summary>The academic year created with the school (always current), named by the server, e.g. "2026-27".</summary>
        public string? AcademicYearName { get; set; }
        /// <summary>Things the registrar should know but that did not stop the registration (for example: today is not inside the year).</summary>
        public List<string> Warnings { get; set; } = new();
    }
}
