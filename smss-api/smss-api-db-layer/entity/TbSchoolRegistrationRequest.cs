using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    /// <summary>The status codes of a self-service registration request (script 40 has the matching CHECK).</summary>
    public static class RegistrationRequestStatuses
    {
        public const string AwaitingCode = "AWAITING_CODE";
        public const string Pending = "PENDING";
        /// <summary>The short claim held while the school is being created, so one request can never create two schools. Shown as pending.</summary>
        public const string Approving = "APPROVING";
        public const string Approved = "APPROVED";
        public const string Rejected = "REJECTED";
    }

    /// <summary>A public "Register free" request. Platform-level: there is no school_id, the school does not exist yet.</summary>
    [Table("tb_school_registration_requests", Schema = "public")]
    public class TbSchoolRegistrationRequest
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        [Column("request_id")] public long RequestId { get; set; }

        [Column("status")][StringLength(20)] public string Status { get; set; } = RegistrationRequestStatuses.AwaitingCode;

        [Column("school_name")][StringLength(250)] public string SchoolName { get; set; } = null!;
        [Column("school_code")][StringLength(100)] public string SchoolCode { get; set; } = null!;
        [Column("academic_start_year")] public short AcademicStartYear { get; set; }
        [Column("school_mobile")][StringLength(20)] public string? SchoolMobile { get; set; }
        [Column("whatsapp_number")][StringLength(20)] public string WhatsAppNumber { get; set; } = null!;
        [Column("contact_type")][StringLength(100)] public string ContactType { get; set; } = null!;
        [Column("contact_name")][StringLength(200)] public string ContactName { get; set; } = null!;
        [Column("contact_email")][StringLength(150)] public string ContactEmail { get; set; } = null!;
        [Column("contact_mobile")][StringLength(20)] public string ContactMobile { get; set; } = null!;
        [Column("consent_given")] public bool ConsentGiven { get; set; }

        [Column("request_token_hash")][StringLength(64)] public string RequestTokenHash { get; set; } = null!;
        [Column("code_hash")][StringLength(64)] public string? CodeHash { get; set; }
        [Column("code_expires_at")] public DateTime? CodeExpiresAt { get; set; }
        [Column("code_attempts")] public int CodeAttempts { get; set; }
        [Column("code_sends")] public int CodeSends { get; set; }
        [Column("last_code_sent_at")] public DateTime? LastCodeSentAt { get; set; }
        [Column("email_verified_at")] public DateTime? EmailVerifiedAt { get; set; }

        [Column("ip_address")][StringLength(45)] public string? IpAddress { get; set; }
        [Column("user_agent")][StringLength(500)] public string? UserAgent { get; set; }

        [Column("decided_by_user_id")] public long? DecidedByUserId { get; set; }
        [Column("decided_at")] public DateTime? DecidedAt { get; set; }
        [Column("reject_reason")][StringLength(500)] public string? RejectReason { get; set; }
        [Column("created_school_id")][StringLength(100)] public string? CreatedSchoolId { get; set; }

        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime? UpdatedAt { get; set; }
    }
}
