using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class PartnerSchoolRepository : IPartnerSchoolRepository
    {
        // Same role_code the rest of the API uses for the Super Admin (RoleCodes.SuperAdmin in the service layer)
        public const string SuperAdminRoleCode = "SUPER_ADMIN";

        private readonly dbContext _db;
        public PartnerSchoolRepository(dbContext db) => _db = db;

        // One query: the Active id is resolved by name, and the platform's school excluded, in the same statement
        public Task<List<SchoolMapPointRow>> GetMapPointsAsync(string activeName, string statusType, int max, CancellationToken ct) =>
            _db.Schools.AsNoTracking()
                .Where(s => s.ShowOnWebsite && s.Latitude != null && s.Longitude != null
                    && !_db.Users.Any(u => u.SchoolId == s.SchoolId && u.UserRoles.Any(ur => _db.LutRoles.Any(r => r.RoleId == ur.RoleId && r.RoleCode == SuperAdminRoleCode)))
                    && _db.LutStatus.Any(st => st.Sid == s.SchoolStatusId && st.Sname == activeName && st.Stype == statusType))
                .OrderBy(s => s.Latitude).ThenBy(s => s.Longitude)
                .Take(max)
                .Select(s => new SchoolMapPointRow(s.Latitude!.Value, s.Longitude!.Value))
                .ToListAsync(ct);

        public Task<bool> IsPlatformSchoolAsync(string schoolId, CancellationToken ct) =>
            _db.Users.AsNoTracking().AnyAsync(u => u.SchoolId == schoolId && u.UserRoles.Any(ur => _db.LutRoles.Any(r => r.RoleId == ur.RoleId && r.RoleCode == SuperAdminRoleCode)), ct);

        public async Task<bool> SetShowOnWebsiteAsync(string schoolId, bool show, DateTime nowUtc, CancellationToken ct)
        {
            var school = await _db.Schools.AsTracking().FirstOrDefaultAsync(s => s.SchoolId == schoolId, ct);
            if (school == null) return false;
            school.ShowOnWebsite = show;
            school.UpdatedAt = nowUtc;
            await _db.SaveChangesAsync(ct);
            return true;
        }
    }
}
