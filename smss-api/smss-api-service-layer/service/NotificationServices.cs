using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>Validation shared by the notification endpoints (the server is the authority).</summary>
    public static class NotificationRules
    {
        public const int MaxLogDays = 92, MaxLogRows = 500, DefaultLogDays = 7, MaxGraceDays = 30, MaxFeeDueDay = 28, MaxDueSoonDays = 30, MaxOverdueDays = 365;

        /// <summary>Quiet hours: a push may only be timed between these (India time, both allowed).</summary>
        public static readonly TimeOnly EarliestPush = new(7, 0), LatestPush = new(21, 0);
        public static bool InPushHours(TimeOnly t) => t >= EarliestPush && t <= LatestPush;

        public static string? NormalizePlatform(string? value)
        {
            var p = value?.Trim().ToUpperInvariant();
            return p is "ANDROID" or "IOS" ? p : null;
        }

        public static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        public static bool TryParseSendTime(string? value, out TimeOnly time) =>
            TimeOnly.TryParseExact(value?.Trim(), "HH:mm", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out time);
    }

    public class DeviceService : IDeviceService
    {
        private readonly INotificationRepository _repo;
        private readonly ILogger<DeviceService> _logger;
        public DeviceService(INotificationRepository repo, ILogger<DeviceService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<DeviceResultDto>> RegisterAsync(string? schoolId, long callerUserId, RegisterDeviceRequest request, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Reply<DeviceResultDto>(400, TenantMessages.NoSchool, null);
            var token = request.FcmToken?.Trim();
            if (string.IsNullOrEmpty(token) || token.Length > 1024) return Reply<DeviceResultDto>(400, "A valid device token is required.", null);
            var platform = NotificationRules.NormalizePlatform(request.Platform);
            if (platform == null) return Reply<DeviceResultDto>(400, "Platform must be ANDROID or IOS.", null);
            var label = NotificationRules.Blank(request.DeviceLabel);
            var version = NotificationRules.Blank(request.AppVersion);
            if (label is { Length: > 100 }) return Reply<DeviceResultDto>(400, "The device label is too long (100 characters at most).", null);
            if (version is { Length: > 30 }) return Reply<DeviceResultDto>(400, "The app version is too long (30 characters at most).", null);
            try
            {
                await _repo.UpsertDeviceAsync(schoolId, callerUserId, token, platform, label, version, ct);
                return Reply(200, "Device registered.", new DeviceResultDto { Registered = true });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error while registering a device for user {UserId}", callerUserId);   // never the token
                return Reply<DeviceResultDto>(500, "Something went wrong. Please try again later.", null);
            }
        }

        public async Task<ApiResponse<DeviceResultDto>> UnregisterAsync(string? schoolId, long callerUserId, UnregisterDeviceRequest request, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Reply<DeviceResultDto>(400, TenantMessages.NoSchool, null);
            var token = request.FcmToken?.Trim();
            if (string.IsNullOrEmpty(token) || token.Length > 1024) return Reply<DeviceResultDto>(400, "A valid device token is required.", null);
            try
            {
                await _repo.DeactivateOwnDeviceAsync(callerUserId, token, ct);
                return Reply(200, "Device unregistered.", new DeviceResultDto { Registered = false });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error while unregistering a device for user {UserId}", callerUserId);
                return Reply<DeviceResultDto>(500, "Something went wrong. Please try again later.", null);
            }
        }

        private static ApiResponse<T> Reply<T>(int code, string message, T? data) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };
    }

    public class NotificationSettingsService : INotificationSettingsService
    {
        private readonly INotificationRepository _repo;
        private readonly ILogger<NotificationSettingsService> _logger;
        public NotificationSettingsService(INotificationRepository repo, ILogger<NotificationSettingsService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<NotificationSettingsDto>> GetAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Reply<NotificationSettingsDto>(400, TenantMessages.NoSchool, null);
            try { return Reply(200, "Successfully fetched", ToDto(await _repo.GetSettingsAsync(schoolId, ct))); }
            catch (Exception ex) { return Error<NotificationSettingsDto>(ex, "fetching notification settings"); }
        }

        public async Task<ApiResponse<NotificationSettingsDto>> SaveAsync(string? schoolId, long callerUserId, NotificationSettingsRequest request, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Reply<NotificationSettingsDto>(400, TenantMessages.NoSchool, null);
            if (!NotificationRules.TryParseSendTime(request.FeeReminderSendTime, out var sendTime))
                return Reply<NotificationSettingsDto>(400, "The send time must look like 09:00 (24-hour, India time).", null);
            if (request.FeeReminderGraceDays is < 0 or > NotificationRules.MaxGraceDays)
                return Reply<NotificationSettingsDto>(400, $"Grace days must be between 0 and {NotificationRules.MaxGraceDays}.", null);
            TimeOnly absentTime = default;
            if (request.AbsentAlertSendTime != null && !NotificationRules.TryParseSendTime(request.AbsentAlertSendTime, out absentTime))
                return Reply<NotificationSettingsDto>(400, "The absence notice time must look like 11:00 (24-hour, India time).", null);
            if (request.FeeDueAlertDay is { } dueDay and (< 1 or > NotificationRules.MaxFeeDueDay))
                return Reply<NotificationSettingsDto>(400, $"The fee notice day must be between 1 and {NotificationRules.MaxFeeDueDay} (every month has these days).", null);
            TimeOnly dueTime = default;
            if (request.FeeDueAlertSendTime != null && !NotificationRules.TryParseSendTime(request.FeeDueAlertSendTime, out dueTime))
                return Reply<NotificationSettingsDto>(400, "The fee notice time must look like 10:00 (24-hour, India time).", null);
            if (!TryParseOptionalTime(request.FeeReminderTime2, out var time2) || !TryParseOptionalTime(request.FeeReminderTime3, out var time3))
                return Reply<NotificationSettingsDto>(400, "A reminder time must look like 14:00 (24-hour, India time), or be left empty.", null);
            if (request.FeeDueSoonDays is { } soon and (< 0 or > NotificationRules.MaxDueSoonDays))
                return Reply<NotificationSettingsDto>(400, $"Due-soon days must be between 0 and {NotificationRules.MaxDueSoonDays}.", null);
            if (request.FeeOverdueMaxDays is { } cap and (< 0 or > NotificationRules.MaxOverdueDays))
                return Reply<NotificationSettingsDto>(400, $"The overdue day limit must be between 1 and {NotificationRules.MaxOverdueDays}, or empty for no limit.", null);
            try
            {
                var row = await _repo.GetSettingsForUpdateAsync(schoolId, ct);
                var now = DateTime.UtcNow;
                var isNew = row == null;
                row ??= new TbSchoolNotificationSettings { SchoolId = schoolId, CreatedAt = now };

                // checked against what will be stored: a field left out of the request keeps the school's value
                var second = request.FeeReminderTime2 == null ? row.FeeReminderTime2 : time2;
                var third = request.FeeReminderTime3 == null ? row.FeeReminderTime3 : time3;
                // a slot this caller never mentioned (a default, or an older screen's blind spot) must not block its choice of first time: it gives way
                if (request.FeeReminderTime2 == null && second == sendTime) second = null;
                if (request.FeeReminderTime3 == null && third == sendTime) third = null;

                // The time rules apply to a time that is being CHANGED, or whose feature is being SWITCHED ON. A value saved before the rules existed
                // never blocks a save of something else.
                var remindersSwitchedOn = request.FeeReminderEnabled && !row.FeeReminderEnabled;
                var slots = new (TimeOnly? Next, TimeOnly? Stored)[] { (sendTime, row.FeeReminderSendTime), (second, row.FeeReminderTime2), (third, row.FeeReminderTime3) };
                if (slots.Any(s => s.Next is { } t && (remindersSwitchedOn || s.Next != s.Stored) && !NotificationRules.InPushHours(t)))
                    return Reply<NotificationSettingsDto>(400, "Reminder times must be between 07:00 and 21:00.", null);
                var times = slots.Where(s => s.Next != null).Select(s => s.Next!.Value).ToList();
                if ((remindersSwitchedOn || slots.Any(s => s.Next != s.Stored)) && times.Distinct().Count() != times.Count)
                    return Reply<NotificationSettingsDto>(400, "The reminder times must all be different.", null);

                var absentAt = request.AbsentAlertSendTime != null ? absentTime : row.AbsentAlertSendTime;
                var absentPushOn = request.AbsentPushEnabled ?? row.AbsentPushEnabled;
                if (absentPushOn && (!row.AbsentPushEnabled || absentAt != row.AbsentAlertSendTime) && !NotificationRules.InPushHours(absentAt))
                    return Reply<NotificationSettingsDto>(400, "With absence app notifications on, the absence time must be between 07:00 and 21:00.", null);

                if (isNew) _repo.AddSettings(row);
                row.FeeReminderTime2 = second;
                row.FeeReminderTime3 = third;
                if (request.FeeDueSoonDays is { } dueSoon) row.FeeDueSoonDays = (short)dueSoon;
                if (request.FeeOverdueMaxDays is { } maxDays) row.FeeOverdueMaxDays = maxDays == 0 ? null : (short)maxDays;
                if (request.AbsentPushEnabled is { } absentPush) row.AbsentPushEnabled = absentPush;
                if (request.NoticePushEnabled is { } noticePush) row.NoticePushEnabled = noticePush;
                row.FeeReminderEnabled = request.FeeReminderEnabled;
                row.FeeReminderSendTime = sendTime;
                row.FeeReminderGraceDays = (short)request.FeeReminderGraceDays;
                if (request.AbsentAlertEnabled is { } absentOn) row.AbsentAlertEnabled = absentOn;
                if (request.AbsentAlertSendTime != null) row.AbsentAlertSendTime = absentTime;
                if (request.FeeDueAlertEnabled is { } dueOn) row.FeeDueAlertEnabled = dueOn;
                if (request.FeeDueAlertDay is { } day) row.FeeDueAlertDay = (short)day;
                if (request.FeeDueAlertSendTime != null) row.FeeDueAlertSendTime = dueTime;
                row.UpdatedBy = callerUserId;
                row.UpdatedAt = now;
                await _repo.SaveChangesAsync(ct);
                return Reply(200, "Notification settings saved.", ToDto(row));
            }
            catch (Exception ex) { return Error<NotificationSettingsDto>(ex, "saving notification settings"); }
        }

        /// <summary>Null or blank is a valid "no time"; anything else must be HH:mm.</summary>
        private static bool TryParseOptionalTime(string? value, out TimeOnly? time)
        {
            time = null;
            if (string.IsNullOrWhiteSpace(value)) return true;
            if (!NotificationRules.TryParseSendTime(value, out var parsed)) return false;
            time = parsed;
            return true;
        }

        private static NotificationSettingsDto ToDto(TbSchoolNotificationSettings? r) => r == null
            ? new NotificationSettingsDto()
            : new NotificationSettingsDto
            {
                FeeReminderEnabled = r.FeeReminderEnabled,
                FeeReminderSendTime = r.FeeReminderSendTime.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
                FeeReminderGraceDays = r.FeeReminderGraceDays,
                LastFeeReminderRunDate = r.LastFeeReminderRunDate,
                AbsentAlertEnabled = r.AbsentAlertEnabled,
                AbsentAlertSendTime = r.AbsentAlertSendTime.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
                LastAbsentAlertRunDate = r.LastAbsentAlertRunDate,
                FeeDueAlertEnabled = r.FeeDueAlertEnabled,
                FeeDueAlertDay = r.FeeDueAlertDay,
                FeeDueAlertSendTime = r.FeeDueAlertSendTime.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
                LastFeeDueAlertRunMonth = r.LastFeeDueAlertRunMonth,
                FeeReminderTime2 = r.FeeReminderTime2?.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
                FeeReminderTime3 = r.FeeReminderTime3?.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
                FeeDueSoonDays = r.FeeDueSoonDays,
                FeeOverdueMaxDays = r.FeeOverdueMaxDays,
                AbsentPushEnabled = r.AbsentPushEnabled,
                NoticePushEnabled = r.NoticePushEnabled
            };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Reply<T>(500, "Something went wrong. Please try again later.", default);
        }

        private static ApiResponse<T> Reply<T>(int code, string message, T? data) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };
    }

    public class NotificationLogService : INotificationLogService
    {
        private readonly INotificationRepository _repo;
        private readonly ILogger<NotificationLogService> _logger;
        public NotificationLogService(INotificationRepository repo, ILogger<NotificationLogService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<List<PushLogItemDto>>> ListAsync(string? schoolId, string? studentId, DateOnly? from, DateOnly? to, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Reply<List<PushLogItemDto>>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            var end = to ?? today;
            var start = from ?? end.AddDays(-(NotificationRules.DefaultLogDays - 1));
            if (start > end) return Reply<List<PushLogItemDto>>(400, "'from' must not be after 'to'.", null);
            if (end.DayNumber - start.DayNumber >= NotificationRules.MaxLogDays) return Reply<List<PushLogItemDto>>(400, $"Choose a range of at most {NotificationRules.MaxLogDays} days.", null);
            var student = NotificationRules.Blank(studentId);
            if (student is { Length: > 20 }) return Reply<List<PushLogItemDto>>(404, "Student not found.", null);
            try
            {
                // A student of another school looks exactly like one that does not exist
                if (student != null && !await _repo.StudentBelongsToSchoolAsync(schoolId, student, ct)) return Reply<List<PushLogItemDto>>(404, "Student not found.", null);
                var rows = await _repo.GetLogAsync(schoolId, student, start, end, NotificationRules.MaxLogRows, ct);
                return Reply(200, "Successfully fetched", rows.Select(r => new PushLogItemDto
                {
                    NotificationId = r.NotificationId, StudentId = r.StudentId, StudentIds = r.StudentIds, NotificationType = r.NotificationType, NotifyDate = r.NotifyDate,
                    Title = r.Title, Status = r.Status, AttemptCount = r.AttemptCount, DevicesTargeted = r.DevicesTargeted, DevicesSucceeded = r.DevicesSucceeded,
                    ErrorSummary = r.ErrorSummary, CreatedAt = r.CreatedAt, SentAt = r.SentAt
                }).ToList());
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error while fetching the notification log");
                return Reply<List<PushLogItemDto>>(500, "Something went wrong. Please try again later.", null);
            }
        }

        private static ApiResponse<T> Reply<T>(int code, string message, T? data) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };
    }
}
