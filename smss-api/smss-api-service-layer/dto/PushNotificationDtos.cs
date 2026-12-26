using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    /// <summary>POST api/Device/register. The school and the user come from the token, never from here.</summary>
    public class RegisterDeviceRequest
    {
        [Required][StringLength(1024)] public string FcmToken { get; set; } = null!;
        /// <summary>ANDROID or IOS (any case).</summary>
        [Required][StringLength(10)] public string Platform { get; set; } = null!;
        [StringLength(100)] public string? DeviceLabel { get; set; }
        [StringLength(30)] public string? AppVersion { get; set; }
    }

    public class UnregisterDeviceRequest
    {
        [Required][StringLength(1024)] public string FcmToken { get; set; } = null!;
    }

    /// <summary>Answer to register / unregister. Carries nothing about the token.</summary>
    public class DeviceResultDto
    {
        public bool Registered { get; set; }
    }

    public class NotificationSettingsDto
    {
        public bool FeeReminderEnabled { get; set; }
        /// <summary>HH:mm, India time.</summary>
        public string FeeReminderSendTime { get; set; } = "09:00";
        public int FeeReminderGraceDays { get; set; }
        public DateOnly? LastFeeReminderRunDate { get; set; }
        /// <summary>Parent notice: a WhatsApp message to the primary guardian of a student marked absent today. Off by default.</summary>
        public bool AbsentAlertEnabled { get; set; }
        /// <summary>HH:mm, India time (default 11:00).</summary>
        public string AbsentAlertSendTime { get; set; } = "11:00";
        public DateOnly? LastAbsentAlertRunDate { get; set; }
        /// <summary>Parent notice: a WhatsApp message to the primary guardian of a student with an unpaid installment due this month. Off by default.</summary>
        public bool FeeDueAlertEnabled { get; set; }
        /// <summary>The day of the month, 1 to 28.</summary>
        public int FeeDueAlertDay { get; set; } = 1;
        /// <summary>HH:mm, India time (default 10:00).</summary>
        public string FeeDueAlertSendTime { get; set; } = "10:00";
        /// <summary>The first day of the last month whose full run finished.</summary>
        public DateOnly? LastFeeDueAlertRunMonth { get; set; }
        /// <summary>HH:mm, India time; null = no 2nd reminder.</summary>
        public string? FeeReminderTime2 { get; set; } = "14:00";
        /// <summary>HH:mm, India time; null = no 3rd reminder.</summary>
        public string? FeeReminderTime3 { get; set; } = "18:00";
        /// <summary>0 = no "due soon" message.</summary>
        public int FeeDueSoonDays { get; set; } = 4;
        /// <summary>null = no cap.</summary>
        public int? FeeOverdueMaxDays { get; set; }
        public bool AbsentPushEnabled { get; set; }
        public bool NoticePushEnabled { get; set; }
    }

    public class NotificationSettingsRequest
    {
        public bool FeeReminderEnabled { get; set; }
        /// <summary>HH:mm, India time.</summary>
        [Required] public string? FeeReminderSendTime { get; set; }
        public int FeeReminderGraceDays { get; set; }
        /// <summary>Optional: left out (null) = unchanged, so an older client that only knows the fee reminder never switches a parent notice by accident.</summary>
        public bool? AbsentAlertEnabled { get; set; }
        /// <summary>Optional, HH:mm India time; null = unchanged.</summary>
        public string? AbsentAlertSendTime { get; set; }
        /// <summary>Optional: null = unchanged.</summary>
        public bool? FeeDueAlertEnabled { get; set; }
        /// <summary>Optional, 1 to 28; null = unchanged.</summary>
        public int? FeeDueAlertDay { get; set; }
        /// <summary>Optional, HH:mm India time; null = unchanged.</summary>
        public string? FeeDueAlertSendTime { get; set; }
        /// <summary>Optional, HH:mm India time; null = unchanged, "" = no 2nd reminder.</summary>
        public string? FeeReminderTime2 { get; set; }
        /// <summary>Optional, HH:mm India time; null = unchanged, "" = no 3rd reminder.</summary>
        public string? FeeReminderTime3 { get; set; }
        /// <summary>Optional, 0 to 30 (0 = off); null = unchanged.</summary>
        public int? FeeDueSoonDays { get; set; }
        /// <summary>Optional, 1 to 365, or 0 = no cap; null = unchanged.</summary>
        public int? FeeOverdueMaxDays { get; set; }
        /// <summary>Optional: null = unchanged.</summary>
        public bool? AbsentPushEnabled { get; set; }
        /// <summary>Optional: null = unchanged.</summary>
        public bool? NoticePushEnabled { get; set; }
    }

    /// <summary>The dry run: who would be reminded today. Sends nothing, writes nothing.</summary>
    public class FeeReminderPreviewDto
    {
        public DateOnly Date { get; set; }
        public int GraceDays { get; set; }
        /// <summary>Parents who would get the first message of the day.</summary>
        public int ParentsToRemind { get; set; }
        /// <summary>The children those messages speak about (only those whose primary guardian has an app login).</summary>
        public int StudentsToRemind { get; set; }
        /// <summary>Of <see cref="ParentsToRemind"/>.</summary>
        public int WithDevice { get; set; }
        public int WithoutDevice { get; set; }
    }

    public class PushLogItemDto
    {
        public long NotificationId { get; set; }
        public string? StudentId { get; set; }
        /// <summary>The children a parent's message spoke about.</summary>
        public string[]? StudentIds { get; set; }
        public string NotificationType { get; set; } = null!;
        public DateOnly NotifyDate { get; set; }
        public string Title { get; set; } = null!;
        public string Status { get; set; } = null!;
        public int AttemptCount { get; set; }
        public int DevicesTargeted { get; set; }
        public int DevicesSucceeded { get; set; }
        public string? ErrorSummary { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? SentAt { get; set; }
    }
}
