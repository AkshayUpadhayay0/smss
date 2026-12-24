using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.helper;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class ParentAlertRepository : IParentAlertRepository
    {
        private const string GeneralStatusType = "general status", Active = "Active";
        private const string Approved = "Approved";   // a student leave request's status (LeaveStatuses.Approved)

        private readonly dbContext _db;
        public ParentAlertRepository(dbContext db) => _db = db;

        public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == Active && s.Stype == GeneralStatusType).Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);

        public Task<string?> GetSchoolNameAsync(string schoolId, CancellationToken ct) =>
            _db.Schools.AsNoTracking().Where(s => s.SchoolId == schoolId).Select(s => (string?)s.SchoolName).FirstOrDefaultAsync(ct);

        public async Task<List<TbSchoolNotificationSettings>> GetAbsentEnabledSettingsAsync(CancellationToken ct)
        {
            var activeId = await GetActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            return await (from s in _db.SchoolNotificationSettings.AsNoTracking()
                          join sc in _db.Schools.AsNoTracking() on s.SchoolId equals sc.SchoolId
                          where s.AbsentAlertEnabled && sc.SchoolStatusId == activeId
                          orderby s.SchoolId
                          select s).ToListAsync(ct);
        }

        public async Task<List<TbSchoolNotificationSettings>> GetFeeDueEnabledSettingsAsync(CancellationToken ct)
        {
            var activeId = await GetActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            return await (from s in _db.SchoolNotificationSettings.AsNoTracking()
                          join sc in _db.Schools.AsNoTracking() on s.SchoolId equals sc.SchoolId
                          where s.FeeDueAlertEnabled && sc.SchoolStatusId == activeId
                          orderby s.SchoolId
                          select s).ToListAsync(ct);
        }

        public Task<long?> GetCurrentAcademicYearIdAsync(string schoolId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().Where(y => y.SchoolId == schoolId && y.IsCurrent).OrderByDescending(y => y.StartDate)
                .Select(y => (long?)y.AcademicYearId).FirstOrDefaultAsync(ct);

        public Task<TbSchoolNotificationSettings?> GetSettingsForUpdateAsync(string schoolId, CancellationToken ct) =>
            _db.SchoolNotificationSettings.FirstOrDefaultAsync(s => s.SchoolId == schoolId, ct);

        public async Task<List<AlertCandidate>> GetAbsentCandidatesAsync(string schoolId, DateOnly date, short maxAttempts, int take, CancellationToken ct)
        {
            var activeId = await GetActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            // the "Absent" status by its code or name (lookup rows differ between environments)
            var absentIds = await _db.LutAttendanceStatuses.AsNoTracking()
                .Where(x => x.StatusCode.ToUpper() == "ABSENT" || x.StatusName.ToUpper() == "ABSENT").Select(x => x.AttendanceStatusId).ToListAsync(ct);
            if (absentIds.Count == 0) return new();

            var rows = await (
                from a in _db.StudentAttendance.AsNoTracking()
                join s in _db.Students.AsNoTracking() on a.StudentId equals s.StudentId
                where a.SchoolId == schoolId && s.SchoolId == schoolId && a.AttendanceDate == date && absentIds.Contains(a.AttendanceStatusId) && s.StatusId == activeId
                   // an Approved leave covering the date: the absence is expected, the parent already knows
                   && !_db.StudentLeaveRequests.Any(l => l.SchoolId == schoolId && l.StudentId == a.StudentId && l.Status == Approved && l.FromDate <= date && l.ToDate >= date)
                   // no notice yet for this student and date (a FAILED one under the cap is still open)
                   && !_db.ParentAlertLog.Any(l => l.SchoolId == schoolId && l.StudentId == a.StudentId && l.AlertType == "ABSENT" && l.PeriodKey == date
                                                   && (l.Status != "FAILED" || l.Attempts >= maxAttempts))
                orderby s.StudentId
                select new { s.StudentId, s.FirstName, s.MiddleName, s.LastName }).Distinct().Take(take).ToListAsync(ct);
            if (rows.Count == 0) return new();

            var ids = rows.Select(r => r.StudentId).ToArray();
            var guardians = await (
                from l in _db.StudentGuardians.AsNoTracking()
                join g in _db.Guardians.AsNoTracking() on l.GuardianId equals g.GuardianId
                where l.IsPrimary && ids.Contains(l.StudentId) && g.SchoolId == schoolId
                orderby l.StudentGuardianId
                select new { l.StudentId, Guardian = new AlertGuardianRow(g.GuardianId, g.FirstName, g.LastName, g.WhatsAppNumber, g.ConsentGivenAt, g.StatusId, g.MergedIntoGuardianId) }).ToListAsync(ct);
            var byStudent = guardians.GroupBy(x => x.StudentId).ToDictionary(g => g.Key, g => g.First().Guardian);
            return rows.Select(r => new AlertCandidate(r.StudentId, r.FirstName, r.MiddleName, r.LastName, byStudent.TryGetValue(r.StudentId, out var gd) ? gd : null)).ToList();
        }

        public async Task<List<FeeDueCandidate>> GetFeeDueCandidatesAsync(string schoolId, long academicYearId, DateOnly monthStart, DateOnly monthEnd, short maxAttempts, bool retryOnly, int take, CancellationToken ct)
        {
            var activeId = await GetActiveStatusIdAsync(ct);
            if (activeId == null) return new();
            // one total per student over the same tables and the same "still owed" test as the Student module's fee aggregates (amount paid below amount due); school id on both tables
            var totals = await (
                from d in _db.StudentFeeDues.AsNoTracking()
                join i in _db.StudentFeeItems.AsNoTracking() on d.StudentFeeItemId equals i.StudentFeeItemId
                where i.SchoolId == schoolId && d.SchoolId == schoolId && i.AcademicYearId == academicYearId && d.AmountPaid < d.AmountDue && d.DueDate <= monthEnd
                group d by i.StudentId into g
                where g.Any(x => x.DueDate >= monthStart)
                select new { StudentId = g.Key, Outstanding = g.Sum(x => x.AmountDue - x.AmountPaid), Last = g.Where(x => x.DueDate >= monthStart).Max(x => x.DueDate) }).ToListAsync(ct);
            if (totals.Count == 0) return new();

            var ids = totals.Select(t => t.StudentId).ToArray();
            var students = await (
                from s in _db.Students.AsNoTracking()
                join e in _db.StudentEnrollments.AsNoTracking().LiveOutcome(_db.AcademicYears) on s.StudentId equals e.StudentId
                where s.SchoolId == schoolId && e.SchoolId == schoolId && ids.Contains(s.StudentId) && s.StatusId == activeId && e.StatusId == activeId && e.AcademicYearId == academicYearId
                   && !_db.ParentAlertLog.Any(l => l.SchoolId == schoolId && l.StudentId == s.StudentId && l.AlertType == "FEE_DUE" && l.PeriodKey == monthStart
                                                   && (l.Status != "FAILED" || l.Attempts >= maxAttempts))
                   && (!retryOnly || _db.ParentAlertLog.Any(l => l.SchoolId == schoolId && l.StudentId == s.StudentId && l.AlertType == "FEE_DUE" && l.PeriodKey == monthStart && l.Status == "FAILED"))
                orderby s.StudentId
                select new { s.StudentId, s.FirstName, s.MiddleName, s.LastName }).Distinct().Take(take).ToListAsync(ct);
            if (students.Count == 0) return new();

            var sids = students.Select(r => r.StudentId).ToArray();
            var guardians = await (
                from l in _db.StudentGuardians.AsNoTracking()
                join g in _db.Guardians.AsNoTracking() on l.GuardianId equals g.GuardianId
                where l.IsPrimary && sids.Contains(l.StudentId) && g.SchoolId == schoolId
                orderby l.StudentGuardianId
                select new { l.StudentId, Guardian = new AlertGuardianRow(g.GuardianId, g.FirstName, g.LastName, g.WhatsAppNumber, g.ConsentGivenAt, g.StatusId, g.MergedIntoGuardianId) }).ToListAsync(ct);
            var byStudent = guardians.GroupBy(x => x.StudentId).ToDictionary(g => g.Key, g => g.First().Guardian);
            var byTotal = totals.ToDictionary(t => t.StudentId);
            return students.Select(r => new FeeDueCandidate(r.StudentId, r.FirstName, r.MiddleName, r.LastName, byStudent.TryGetValue(r.StudentId, out var gd) ? gd : null, byTotal[r.StudentId].Outstanding, byTotal[r.StudentId].Last)).ToList();
        }

        public async Task<long?> ClaimAsync(string schoolId, string studentId, long? guardianId, string alertType, DateOnly periodKey, string initialStatus, string? skipReason, short maxAttempts, CancellationToken ct)
        {
            // One statement. A new row is inserted; an existing FAILED row under the cap is taken for another try; anything else changes nothing (0 rows), so the caller does not send.
            // (An INSERT ... RETURNING cannot be composed by EF's SqlQuery, so the affected-row count decides and the id is read back by the unique key.)
            var max = (int)maxAttempts;
            var changed = await _db.Database.ExecuteSqlInterpolatedAsync($@"
                INSERT INTO public.tb_parent_alert_log AS l (school_id, student_id, guardian_id, alert_type, period_key, status, skip_reason, attempts, created_at, updated_at)
                VALUES ({schoolId}, {studentId}, {guardianId}::bigint, {alertType}, {periodKey}, {initialStatus}, {skipReason}::varchar, 1, now(), now())
                ON CONFLICT (student_id, alert_type, period_key) DO UPDATE
                    SET status = 'PENDING', attempts = l.attempts + 1, guardian_id = EXCLUDED.guardian_id, skip_reason = NULL, updated_at = now()
                    WHERE l.status = 'FAILED' AND l.attempts < {max} AND l.school_id = EXCLUDED.school_id AND EXCLUDED.status = 'PENDING'", ct);
            if (changed == 0) return null;
            return await _db.ParentAlertLog.AsNoTracking().Where(l => l.StudentId == studentId && l.AlertType == alertType && l.PeriodKey == periodKey && l.SchoolId == schoolId)
                .Select(l => (long?)l.AlertId).FirstOrDefaultAsync(ct);
        }

        public Task<long?> GetDeliveryIdAsync(string schoolId, long alertId, CancellationToken ct) =>
            _db.ParentAlertLog.AsNoTracking().Where(l => l.AlertId == alertId && l.SchoolId == schoolId).Select(l => l.DeliveryId).FirstOrDefaultAsync(ct);

        public Task CompleteAsync(long alertId, string status, string? skipReason, long? deliveryId, CancellationToken ct) =>
            _db.Database.ExecuteSqlInterpolatedAsync($@"UPDATE public.tb_parent_alert_log SET status = {status}, skip_reason = {skipReason}, delivery_id = {deliveryId}, updated_at = now() WHERE alert_id = {alertId}", ct);

        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
        public void ClearTracking() => _db.ChangeTracker.Clear();
    }
}
