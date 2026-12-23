using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class StaffLoginRepository : IStaffLoginRepository
    {
        private readonly dbContext _db;
        public StaffLoginRepository(dbContext db) => _db = db;

        public async Task<List<StaffLoginRow>> ListAsync(string schoolId, string? search, long? roleId, int? activeStatusId, CancellationToken ct)
        {
            // an employee login = a tb_users row of type Employee whose login id is a tb_employees row of this school
            var q = _db.Users.AsNoTracking().Where(u => u.SchoolId == schoolId && u.OrgUserId != null
                && ((u.UserType == "Employee" && _db.Employees.Any(e => e.SchoolId == schoolId && e.EmployeeId == u.OrgUserId)) || u.UserType == "Driver"));   // staff = employees and drivers
            if (roleId != null) q = q.Where(u => u.UserRoles.Any(r => r.RoleId == roleId));
            var s = search?.Trim();
            if (!string.IsNullOrEmpty(s))
            {
                var like = "%" + s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                q = q.Where(u => EF.Functions.ILike(u.DisplayName ?? "", like) || EF.Functions.ILike(u.OrgUserId!, like));
            }
            var rows = await q.OrderBy(u => u.DisplayName).ThenBy(u => u.OrgUserId).Select(u => new
            {
                u.OrgUserId, u.DisplayName, u.IsFirstLogin, Has = u.TempPasswordEnc != null, Active = activeStatusId != null && u.StatusId == activeStatusId,
                Roles = u.UserRoles.Select(r => _db.LutRoles.Where(l => l.RoleId == r.RoleId).Select(l => l.RoleName).FirstOrDefault()).ToList()
            }).ToListAsync(ct);
            return rows.Select(r => new StaffLoginRow(r.OrgUserId!, r.DisplayName ?? r.OrgUserId!, r.Roles.Where(n => n != null).Select(n => n!).ToList(), r.IsFirstLogin, r.Has, r.Active)).ToList();
        }

        public async Task<StaffLoginSecret?> GetSecretAsync(string schoolId, string loginId, CancellationToken ct)
        {
            var row = await _db.Users.AsNoTracking().Where(u => u.SchoolId == schoolId && (u.UserType == "Employee" || u.UserType == "Driver") && u.OrgUserId == loginId)
                .Select(u => new { u.IsFirstLogin, u.TempPasswordEnc }).FirstOrDefaultAsync(ct);
            return row == null ? null : new StaffLoginSecret(row.IsFirstLogin, row.TempPasswordEnc);
        }

        public async Task<List<string>> GetRoleNamesAsync(string schoolId, string loginId, CancellationToken ct) =>
            await _db.Users.AsNoTracking().Where(u => u.SchoolId == schoolId && u.OrgUserId == loginId)
                .SelectMany(u => u.UserRoles).Join(_db.LutRoles, ur => ur.RoleId, r => r.RoleId, (ur, r) => r.RoleName).ToListAsync(ct);

        public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == "Active" && s.Stype == "general status").Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);
    }
}
