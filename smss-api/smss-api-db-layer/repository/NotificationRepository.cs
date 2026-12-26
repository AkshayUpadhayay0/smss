using smss_api_db_layer.helper;
using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class NotificationRepository : INotificationRepository
    {
        private const string GeneralStatusType = "general status", Active = "Active";

        private readonly dbContext _db;
        private bool _lockHeld;
        public NotificationRepository(dbContext db) => _db = db;

        // ---- devices ----
        public async Task UpsertDeviceAsync(string schoolId, long userId, string token, string platform, string? label, string? appVersion, CancellationToken ct)
        {
            // One statement: concurrent registers of the same token cannot collide on the unique index
            await _db.Database.ExecuteSqlInterpolatedAsync($@"
                INSERT INTO public.tb_user_devices (user_id, school_id, fcm_token, platform, device_label, app_version, is_active, last_seen_at, created_at, updated_at)
                VALUES ({userId}, {schoolId}, {token}, {platform}, {label}::varchar, {appVersion}::varchar, true, now(), now(), now())
                ON CONFLICT (fcm_token) DO UPDATE SET
                    user_id = EXCLUDED.user_id, school_id = EXCLUDED.school_id, platform = EXCLUDED.platform,
                    device_label = EXCLUDED.device_label, app_version = EXCLUDED.app_version,
                    is_active = true, last_seen_at = now(), updated_at = now()", ct);
        }

        public Task<int> DeactivateOwnDeviceAsync(long userId, string token, CancellationToken ct) =>
            _db.Database.ExecuteSqlInterpolatedAsync($@"UPDATE public.tb_user_devices SET is_active = false, updated_at = now()
                                                        WHERE fcm_token = {token} AND user_id = {userId} AND is_active", ct);

        public Task<int> DeactivateTokensAsync(IReadOnlyCollection<string> tokens, CancellationToken ct)
        {
            if (tokens.Count == 0) return Task.FromResult(0);
            var arr = tokens.ToArray();
            return _db.Database.ExecuteSqlInterpolatedAsync($@"UPDATE public.tb_user_devices SET is_active = false, updated_at = now()
                                                               WHERE fcm_token = ANY({arr}) AND is_active", ct);
        }

        public Task<List<ActiveDevice>> GetActiveDevicesAsync(string schoolId, IReadOnlyCollection<long> userIds, CancellationToken ct)
        {
            var ids = userIds.ToArray();
            return _db.UserDevices.AsNoTracking()
                .Where(d => d.SchoolId == schoolId && d.IsActive && ids.Contains(d.UserId))
                .OrderBy(d => d.DeviceId)
                .Select(d => new ActiveDevice(d.UserId, d.DeviceId, d.FcmToken))
                .ToListAsync(ct);
        }

        // ---- settings ----
        public Task<TbSchoolNotificationSettings?> GetSettingsAsync(string schoolId, CancellationToken ct) =>
            _db.SchoolNotificationSettings.AsNoTracking().FirstOrDefaultAsync(s => s.SchoolId == schoolId, ct);

        public Task<TbSchoolNotificationSettings?> GetSettingsForUpdateAsync(string schoolId, CancellationToken ct) =>
            _db.SchoolNotificationSettings.FirstOrDefaultAsync(s => s.SchoolId == schoolId, ct);

        public void AddSettings(TbSchoolNotificationSettings row) => _db.SchoolNotificationSettings.Add(row);

        public async Task<List<TbSchoolNotificationSettings>> GetEnabledSettingsAsync(CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            return await (from s in _db.SchoolNotificationSettings.AsNoTracking()
                          join sc in _db.Schools.AsNoTracking() on s.SchoolId equals sc.SchoolId
                          where s.FeeReminderEnabled && sc.SchoolStatusId == activeId
                          orderby s.SchoolId
                          select s).ToListAsync(ct);
        }

        // ---- the daily job ----
        // The lock is SESSION-level, so it lives on one physical connection. Open/Close below keep this DbContext's single connection open for the whole run:
        // lock, every query of the run, and unlock all use it, and nothing else can take it from the pool in between.
        public async Task<bool> TryLockSchoolRunAsync(string schoolId, CancellationToken ct)
        {
            var key = LockKey(schoolId);
            await _db.Database.OpenConnectionAsync(ct);
            try
            {
                var got = (await _db.Database.SqlQuery<bool>($"SELECT pg_try_advisory_lock(hashtextextended({key}, 0)) AS \"Value\"").ToListAsync(ct)).FirstOrDefault();
                if (got) { _lockHeld = true; return true; }
            }
            catch
            {
                // Cancelled or failed while asking: the server may or may not have granted it, so never hand this connection back without releasing
                await ReleaseAndCloseAsync(key);
                throw;
            }
            await _db.Database.CloseConnectionAsync();
            return false;
        }

        public async Task<bool> UnlockSchoolRunAsync(string schoolId)
        {
            if (!_lockHeld) return false;
            _lockHeld = false;
            return await ReleaseAndCloseAsync(LockKey(schoolId));
        }

        private static string LockKey(string schoolId) => "fee-reminder:" + schoolId;

        /// <summary>
        /// Unlock on the same connection (no cancellation token: a cancelled run must still release), then close it. If the unlock fails or the connection is
        /// broken, fall back to pg_advisory_unlock_all, and if even that fails, discard the whole pool entry so a still-locked connection can never be reused.
        /// </summary>
        private async Task<bool> ReleaseAndCloseAsync(string key)
        {
            var released = false;
            try
            {
                released = (await _db.Database.SqlQuery<bool>($"SELECT pg_advisory_unlock(hashtextextended({key}, 0)) AS \"Value\"").ToListAsync()).FirstOrDefault();
            }
            catch
            {
                try { await _db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_unlock_all()"); released = true; }
                catch
                {
                    if (_db.Database.GetDbConnection() is Npgsql.NpgsqlConnection n) Npgsql.NpgsqlConnection.ClearPool(n);
                }
            }
            finally
            {
                try { await _db.Database.CloseConnectionAsync(); } catch { /* the connection is already gone */ }
            }
            return released;
        }

        public Task<long?> GetCurrentAcademicYearIdAsync(string schoolId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().Where(y => y.SchoolId == schoolId && y.IsCurrent).OrderByDescending(y => y.StartDate)
                .Select(y => (long?)y.AcademicYearId).FirstOrDefaultAsync(ct);

        public async Task<List<ParentRecipient>> GetFeeRecipientsAsync(string schoolId, long academicYearId, string guardianUserType, CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            var rows = await (
                from s in _db.Students.AsNoTracking()
                join e in _db.StudentEnrollments.AsNoTracking().LiveOutcome(_db.AcademicYears) on s.StudentId equals e.StudentId
                join l in _db.StudentGuardians.AsNoTracking() on s.StudentId equals l.StudentId
                join g in _db.Guardians.AsNoTracking() on l.GuardianId equals g.GuardianId
                join u in _db.Users.AsNoTracking() on g.UserId equals (long?)u.UserId
                where s.SchoolId == schoolId && e.SchoolId == schoolId && g.SchoolId == schoolId && u.SchoolId == schoolId
                      && s.StatusId == activeId && e.StatusId == activeId && e.AcademicYearId == academicYearId
                      && l.IsPrimary && l.PortalAccess && g.StatusId == activeId && g.MergedIntoGuardianId == null
                      && u.UserType == guardianUserType && u.StatusId == activeId
                select new { s.StudentId, s.FirstName, u.UserId }).Distinct().ToListAsync(ct);
            return rows.Select(r => new ParentRecipient(r.StudentId, r.FirstName, r.UserId)).OrderBy(r => r.StudentId, StringComparer.Ordinal).ToList();
        }

        public async Task<int> CreateParentLogRowsAsync(string schoolId, DateOnly date, string type, short slot, IReadOnlyCollection<ParentPush> pushes, CancellationToken ct)
        {
            if (pushes.Count == 0) return 0;
            var json = System.Text.Json.JsonSerializer.Serialize(pushes.Select(p => new { user_id = p.UserId, title = p.Title, body = p.Body, student_ids = p.StudentIds }));
            return await _db.Database.ExecuteSqlInterpolatedAsync($@"
                INSERT INTO public.tb_push_notification_log (school_id, user_id, notification_type, notify_date, slot, title, body, status, student_ids)
                SELECT {schoolId}, x.user_id, {type}, {date}, {slot}, x.title, x.body, 'PENDING', ARRAY(SELECT jsonb_array_elements_text(x.student_ids))::varchar[]
                FROM jsonb_to_recordset({json}::jsonb) AS x(user_id bigint, title text, body text, student_ids jsonb)
                ON CONFLICT (user_id, notification_type, notify_date, slot) WHERE student_id IS NULL AND notice_id IS NULL DO NOTHING", ct);
        }

        public Task<List<TbPushNotificationLog>> GetOpenLogRowsAsync(string schoolId, DateOnly date, string type, short maxAttempts, bool includeDryRun, CancellationToken ct) =>
            _db.PushNotificationLog
                .Where(l => l.SchoolId == schoolId && l.NotifyDate == date && l.NotificationType == type
                            && (l.Status == "PENDING" || (l.Status == "FAILED" && l.AttemptCount < maxAttempts) || (includeDryRun && l.Status == "DRY_RUN"))
                            && (l.NoticeId != null || !_db.PushNotificationLog.Any(n => n.SchoolId == schoolId && n.NotifyDate == date && n.NotificationType == type && n.UserId == l.UserId && n.NotificationId > l.NotificationId)))
                .OrderBy(l => l.NotificationId).ToListAsync(ct);

        // ---- absence notifications ----
        public async Task<List<TbSchoolNotificationSettings>> GetAbsentPushSettingsAsync(CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            return await (from s in _db.SchoolNotificationSettings.AsNoTracking()
                          join sc in _db.Schools.AsNoTracking() on s.SchoolId equals sc.SchoolId
                          where s.AbsentPushEnabled && sc.SchoolStatusId == activeId
                          orderby s.SchoolId
                          select s).ToListAsync(ct);
        }

        public async Task<List<ParentRecipient>> GetAbsentRecipientsAsync(string schoolId, DateOnly date, string guardianUserType, CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            // the "Absent" status by its code or name (lookup rows differ between environments); the same tests as the WhatsApp absence alert
            var absentIds = await _db.LutAttendanceStatuses.AsNoTracking()
                .Where(x => x.StatusCode.ToUpper() == "ABSENT" || x.StatusName.ToUpper() == "ABSENT").Select(x => x.AttendanceStatusId).ToListAsync(ct);
            if (absentIds.Count == 0) return new();
            var rows = await (
                from a in _db.StudentAttendance.AsNoTracking()
                join s in _db.Students.AsNoTracking() on a.StudentId equals s.StudentId
                join l in _db.StudentGuardians.AsNoTracking() on s.StudentId equals l.StudentId
                join g in _db.Guardians.AsNoTracking() on l.GuardianId equals g.GuardianId
                join u in _db.Users.AsNoTracking() on g.UserId equals (long?)u.UserId
                where a.SchoolId == schoolId && s.SchoolId == schoolId && g.SchoolId == schoolId && u.SchoolId == schoolId
                      && a.AttendanceDate == date && absentIds.Contains(a.AttendanceStatusId) && s.StatusId == activeId
                      && !_db.StudentLeaveRequests.Any(r => r.SchoolId == schoolId && r.StudentId == a.StudentId && r.Status == "Approved" && r.FromDate <= date && r.ToDate >= date)
                      && l.IsPrimary && l.PortalAccess && g.StatusId == activeId && g.MergedIntoGuardianId == null
                      && u.UserType == guardianUserType && u.StatusId == activeId
                select new { s.StudentId, s.FirstName, u.UserId }).Distinct().ToListAsync(ct);
            return rows.Select(r => new ParentRecipient(r.StudentId, r.FirstName, r.UserId)).OrderBy(r => r.StudentId, StringComparer.Ordinal).ToList();
        }

        public async Task<int> CreateStudentLogRowsAsync(string schoolId, DateOnly date, string type, string title, IReadOnlyCollection<(ParentRecipient Student, string Body)> rows, CancellationToken ct)
        {
            if (rows.Count == 0) return 0;
            var studentIds = rows.Select(r => r.Student.StudentId).ToArray();
            var userIds = rows.Select(r => r.Student.UserId).ToArray();
            var bodies = rows.Select(r => r.Body).ToArray();
            return await _db.Database.ExecuteSqlInterpolatedAsync($@"
                INSERT INTO public.tb_push_notification_log (school_id, user_id, student_id, notification_type, notify_date, title, body, status)
                SELECT {schoolId}, x.user_id, x.student_id, {type}, {date}, {title}, x.body, 'PENDING'
                FROM unnest({studentIds}::varchar[], {userIds}::bigint[], {bodies}::varchar[]) AS x(student_id, user_id, body)
                ON CONFLICT (student_id, notification_type, notify_date) DO NOTHING", ct);
        }

        // ---- notice notifications ----
        public async Task<List<NoticeToPush>> GetNoticesToPushAsync(DateTime requestedSinceUtc, CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            var rows = await (from n in _db.Notices.AsNoTracking()
                              join s in _db.SchoolNotificationSettings.AsNoTracking() on n.SchoolId equals s.SchoolId
                              join sc in _db.Schools.AsNoTracking() on n.SchoolId equals sc.SchoolId
                              where n.PushRequestedAt != null && n.PushRequestedAt >= requestedSinceUtc && n.StatusId == activeId && s.NoticePushEnabled && sc.SchoolStatusId == activeId
                              orderby n.NoticeId
                              select new { n.NoticeId, n.SchoolId, n.Title, n.Audience }).ToListAsync(ct);
            return rows.Select(r => new NoticeToPush(r.NoticeId, r.SchoolId, r.Title, r.Audience)).ToList();
        }

        public async Task<List<(long UserId, NoticeAudienceFacts Facts)>> GetDeviceUserAudienceAsync(string schoolId, CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            var users = await _db.Users.AsNoTracking()
                .Where(u => u.SchoolId == schoolId && u.StatusId == activeId && _db.UserDevices.Any(d => d.SchoolId == schoolId && d.IsActive && d.UserId == u.UserId))
                .Select(u => new
                {
                    u.UserId, u.UserType,
                    Employee = _db.Employees.Any(e => e.SchoolId == schoolId && e.EmployeeId == u.OrgUserId && e.StatusId == activeId),
                    Student = _db.Students.Any(s => s.SchoolId == schoolId && s.StudentId == u.OrgUserId && s.StatusId == activeId)
                }).ToListAsync(ct);
            var ids = users.Select(u => (long)u.UserId).ToArray();
            var roles = await (from ur in _db.UserRoles.AsNoTracking()
                               join r in _db.LutRoles.AsNoTracking() on ur.RoleId equals r.RoleId
                               where ids.Contains(ur.UserId) && r.StatusId == activeId
                               select new { ur.UserId, r.RoleCode }).ToListAsync(ct);
            var byUser = roles.ToLookup(r => (long)r.UserId, r => r.RoleCode);
            return users.Select(u =>
            {
                var codes = byUser[u.UserId].ToList();
                return ((long)u.UserId, new NoticeAudienceFacts(u.UserType, u.Employee, codes.Count > 0, u.Student, codes));
            }).ToList();
        }

        public async Task CreateNoticeLogRowsAsync(string schoolId, long noticeId, DateOnly date, string type, string title, string body, IReadOnlyCollection<long> userIds, CancellationToken ct)
        {
            if (userIds.Count > 0)
            {
                var ids = userIds.ToArray();
                await _db.Database.ExecuteSqlInterpolatedAsync($@"
                    INSERT INTO public.tb_push_notification_log (school_id, user_id, notice_id, notification_type, notify_date, title, body, status)
                    SELECT {schoolId}, x, {noticeId}, {type}, {date}, {title}, {body}, 'PENDING' FROM unnest({ids}::bigint[]) AS x
                    ON CONFLICT (notice_id, user_id) WHERE notice_id IS NOT NULL DO NOTHING", ct);
            }
            await _db.Database.ExecuteSqlInterpolatedAsync($"UPDATE public.tb_notices SET push_requested_at = NULL WHERE notice_id = {noticeId} AND school_id = {schoolId}", ct);
        }

        public async Task<List<long>> GetActiveNoticeIdsAsync(string schoolId, IReadOnlyCollection<long> noticeIds, CancellationToken ct)
        {
            var activeId = await ActiveStatusIdAsync(ct);
            var ids = noticeIds.ToArray();
            return await _db.Notices.AsNoTracking().Where(n => n.SchoolId == schoolId && ids.Contains(n.NoticeId) && n.StatusId == activeId).Select(n => n.NoticeId).ToListAsync(ct);
        }

        public Task<List<string>> GetSchoolsWithOpenNoticeRowsAsync(DateOnly date, short maxAttempts, bool includeDryRun, CancellationToken ct) =>
            _db.PushNotificationLog.AsNoTracking()
                .Where(l => l.NotifyDate == date && l.NoticeId != null
                            && (l.Status == "PENDING" || (l.Status == "FAILED" && l.AttemptCount < maxAttempts) || (includeDryRun && l.Status == "DRY_RUN"))
                            && _db.SchoolNotificationSettings.Any(s => s.SchoolId == l.SchoolId && s.NoticePushEnabled))
                .Select(l => l.SchoolId).Distinct().ToListAsync(ct);

        // ---- admin reads ----
        public Task<bool> StudentBelongsToSchoolAsync(string schoolId, string studentId, CancellationToken ct) =>
            _db.Students.AsNoTracking().AnyAsync(s => s.SchoolId == schoolId && s.StudentId == studentId, ct);

        public Task<List<TbPushNotificationLog>> GetLogAsync(string schoolId, string? studentId, DateOnly from, DateOnly to, int take, CancellationToken ct)
        {
            var q = _db.PushNotificationLog.AsNoTracking().Where(l => l.SchoolId == schoolId && l.NotifyDate >= from && l.NotifyDate <= to);
            if (studentId != null) q = q.Where(l => l.StudentId == studentId || (l.StudentIds != null && l.StudentIds.Contains(studentId)));
            return q.OrderByDescending(l => l.NotifyDate).ThenBy(l => l.StudentId).Take(take).ToListAsync(ct);
        }

        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
        public void ClearTracking() => _db.ChangeTracker.Clear();

        private Task<int?> ActiveStatusIdAsync(CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == Active && s.Stype == GeneralStatusType).Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);
    }
}
