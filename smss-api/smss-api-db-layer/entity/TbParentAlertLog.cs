using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    /// <summary>
    /// One automatic WhatsApp notice to a student's primary guardian (an absence on a date, a fee due in a month). The UNIQUE key (student_id, alert_type, period_key) is the database's guarantee of
    /// "one message per student per date / month": a notice is CLAIMED by inserting its row first, and only the claimer sends. It holds no number, no name and no message text.
    /// Status: PENDING (claimed, being sent), SENT (handed to the sender, or logged by the log-only sender), SKIPPED (with a reason, nothing was sent) or FAILED (retried until the attempt cap).
    /// </summary>
    [Table("tb_parent_alert_log", Schema = "public")]
    public class TbParentAlertLog
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("alert_id")] public long AlertId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("student_id")][StringLength(20)] public string StudentId { get; set; } = null!;
        [Column("guardian_id")] public long? GuardianId { get; set; }
        /// <summary>ABSENT or FEE_DUE.</summary>
        [Column("alert_type")][StringLength(12)] public string AlertType { get; set; } = null!;
        /// <summary>The India date of an absence, or the first day of the India month of a fee notice.</summary>
        [Column("period_key", TypeName = "date")] public DateOnly PeriodKey { get; set; }
        [Column("status")][StringLength(10)] public string Status { get; set; } = null!;
        [Column("skip_reason")][StringLength(30)] public string? SkipReason { get; set; }
        [Column("attempts")] public short Attempts { get; set; }
        [Column("delivery_id")] public long? DeliveryId { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }
}
