using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class SchoolWelcomeResendRepository : ISchoolWelcomeResendRepository
    {
        private const string SchoolIdUserType = "School Id", SuperAdminCode = "SUPER_ADMIN";
        private readonly dbContext _db;
        public SchoolWelcomeResendRepository(dbContext db) => _db = db;

        public async Task<WelcomeResendTarget?> GetTargetAsync(string schoolId, CancellationToken ct)
        {
            var school = await _db.Schools.AsNoTracking().Where(s => s.SchoolId == schoolId)
                .Select(s => new { s.SchoolId, s.SchoolName, s.Email, s.WhatsAppNumber }).FirstOrDefaultAsync(ct);
            if (school == null) return null;

            // The platform's own school is the one the Super Admin's login belongs to
            var platform = await _db.Users.AsNoTracking().AnyAsync(u => u.SchoolId == schoolId && u.UserRoles.Any(ur => _db.LutRoles.Any(r => r.RoleId == ur.RoleId && r.RoleCode == SuperAdminCode)), ct);
            // The School Admin login made at registration: its login id IS the school id
            var admin = await _db.Users.AsNoTracking().Where(u => u.SchoolId == schoolId && u.UserType == SchoolIdUserType && u.OrgUserId == schoolId)
                .Select(u => new { u.UserId, u.OrgUserId }).FirstOrDefaultAsync(ct);
            var primaryEmail = await _db.SchoolContacts.AsNoTracking().Where(c => c.SchoolId == schoolId && c.IsPrimary && c.Email != null && c.Email != "")
                .OrderBy(c => c.ContactId).Select(c => c.Email).FirstOrDefaultAsync(ct);
            return new WelcomeResendTarget(school.SchoolId, school.SchoolName, platform, admin?.UserId, admin?.OrgUserId, primaryEmail, school.Email, school.WhatsAppNumber);
        }

        public Task<int> CountResendsSinceAsync(string schoolId, string reasonPrefix, DateTime sinceUtc, CancellationToken ct) =>
            _db.PasswordResetAudit.AsNoTracking().CountAsync(a => a.SchoolId == schoolId && a.ResetAt >= sinceUtc && a.Reason.StartsWith(reasonPrefix), ct);

        public async Task SetResendResultAsync(long targetUserId, long byUserId, string reasonPrefix, string reason, CancellationToken ct)
        {
            var id = await _db.PasswordResetAudit.AsNoTracking()
                .Where(a => a.TargetUserId == targetUserId && a.ResetByUserId == byUserId && a.Reason.StartsWith(reasonPrefix))
                .OrderByDescending(a => a.AuditId).Select(a => (long?)a.AuditId).FirstOrDefaultAsync(ct);
            if (id == null) return;
            await _db.PasswordResetAudit.Where(a => a.AuditId == id).ExecuteUpdateAsync(s => s.SetProperty(a => a.Reason, reason), ct);
        }
    }
}
