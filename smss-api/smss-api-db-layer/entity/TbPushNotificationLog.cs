using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    /// <summary>The audit trail and idempotency record of the push jobs. A fee reminder is one row per PARENT login, India day and time slot (student_id empty, the children in student_ids).</summary>
    [Table("tb_push_notification_log", Schema = "public")]
    public class TbPushNotificationLog
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("notification_id")] public long NotificationId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("user_id")] public long? UserId { get; set; }
        [Column("student_id")][StringLength(20)] public string? StudentId { get; set; }
        [Column("notification_type")][StringLength(30)] public string NotificationType { get; set; } = null!;
        [Column("notify_date", TypeName = "date")] public DateOnly NotifyDate { get; set; }
        [Column("title")][StringLength(100)] public string Title { get; set; } = null!;
        [Column("body")][StringLength(300)] public string Body { get; set; } = null!;
        /// <summary>PENDING | SENT | FAILED | NO_DEVICE</summary>
        [Column("status")][StringLength(20)] public string Status { get; set; } = "PENDING";
        [Column("attempt_count")] public short AttemptCount { get; set; }
        [Column("devices_targeted")] public short DevicesTargeted { get; set; }
        [Column("devices_succeeded")] public short DevicesSucceeded { get; set; }
        [Column("error_summary")][StringLength(500)] public string? ErrorSummary { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("sent_at")] public DateTime? SentAt { get; set; }
        /// <summary>Which of the school's reminder times (1 to 3); 0 on rows of the older one-a-day student reminder.</summary>
        [Column("slot")] public short Slot { get; set; }
        [Column("student_ids", TypeName = "character varying(20)[]")] public string[]? StudentIds { get; set; }
        [Column("notice_id")] public long? NoticeId { get; set; }
    }
}
