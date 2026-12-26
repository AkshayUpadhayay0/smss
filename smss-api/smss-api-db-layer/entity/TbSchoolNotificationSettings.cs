using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    /// <summary>A school's push-notification settings. One row per school (school_id is the key); no row means the defaults (reminders off).</summary>
    [Table("tb_school_notification_settings", Schema = "public")]
    public class TbSchoolNotificationSettings
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.None)][Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("fee_reminder_enabled")] public bool FeeReminderEnabled { get; set; }
        /// <summary>India wall-clock time.</summary>
        [Column("fee_reminder_send_time", TypeName = "time")] public TimeOnly FeeReminderSendTime { get; set; } = new(9, 0);
        [Column("fee_reminder_grace_days")] public short FeeReminderGraceDays { get; set; }
        /// <summary>India date of the last completed run.</summary>
        [Column("last_fee_reminder_run_date", TypeName = "date")] public DateOnly? LastFeeReminderRunDate { get; set; }
        /// <summary>Parent notice: a WhatsApp message to the primary guardian of a student marked absent today. OFF by default.</summary>
        [Column("absent_alert_enabled")] public bool AbsentAlertEnabled { get; set; }
        /// <summary>India wall-clock time after which today's absences are sent (default 11:00).</summary>
        [Column("absent_alert_send_time", TypeName = "time")] public TimeOnly AbsentAlertSendTime { get; set; } = new(11, 0);
        /// <summary>India date of the last completed absence run (later ticks that day only pick up late marks and retries).</summary>
        [Column("last_absent_alert_run_date", TypeName = "date")] public DateOnly? LastAbsentAlertRunDate { get; set; }
        /// <summary>Parent notice: a WhatsApp message to the primary guardian of a student with an unpaid installment due this month. OFF by default.</summary>
        [Column("fee_due_alert_enabled")] public bool FeeDueAlertEnabled { get; set; }
        /// <summary>The day of the month (1 to 28) the notices go out, from the send time on.</summary>
        [Column("fee_due_alert_day")] public short FeeDueAlertDay { get; set; } = 1;
        /// <summary>India wall-clock time on that day (default 10:00). A day that was missed is made up at any time of a later day of the month.</summary>
        [Column("fee_due_alert_send_time", TypeName = "time")] public TimeOnly FeeDueAlertSendTime { get; set; } = new(10, 0);
        /// <summary>The first day of the India month whose full run has finished (later ticks that month only retry FAILED notices).</summary>
        [Column("last_fee_due_alert_run_month", TypeName = "date")] public DateOnly? LastFeeDueAlertRunMonth { get; set; }
        // ---- parent push notifications (Docs/smss-push-parents-RUN-ME.sql) ----
        /// <summary>The 2nd and 3rd fee reminder of the day, India time; null = none. The initialisers are for a school saving its FIRST settings (existing rows stay null).</summary>
        [Column("fee_reminder_time_2", TypeName = "time")] public TimeOnly? FeeReminderTime2 { get; set; } = new TimeOnly(14, 0);
        [Column("fee_reminder_time_3", TypeName = "time")] public TimeOnly? FeeReminderTime3 { get; set; } = new TimeOnly(18, 0);
        /// <summary>Days before the due date from which a "due soon" message goes out once a day; 0 = none.</summary>
        [Column("fee_due_soon_days")] public short FeeDueSoonDays { get; set; } = 4;
        /// <summary>Most days overdue reminders go on after the latest missed due date; null = no cap.</summary>
        [Column("fee_overdue_max_days")] public short? FeeOverdueMaxDays { get; set; }
        /// <summary>The last reminder slot (1 to 3) run on <see cref="LastFeeReminderRunDate"/>.</summary>
        [Column("last_fee_reminder_slot")] public short? LastFeeReminderSlot { get; set; }
        /// <summary>App notification to the primary guardian of a student marked absent. OFF by default.</summary>
        [Column("absent_push_enabled")] public bool AbsentPushEnabled { get; set; }
        /// <summary>App notification to a notice's audience when it is published. OFF by default.</summary>
        [Column("notice_push_enabled")] public bool NoticePushEnabled { get; set; }
        [Column("updated_by")] public long? UpdatedBy { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }
}
