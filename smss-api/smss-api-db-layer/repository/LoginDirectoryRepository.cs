using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class LoginDirectoryRepository : ILoginDirectoryRepository
    {
        private readonly dbContext _db;
        public LoginDirectoryRepository(dbContext db) => _db = db;

        private static string Like(string s) => "%" + s.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
        private static string Full(string first, string? middle, string? last) => string.Join(" ", new[] { first, middle, last }.Where(x => !string.IsNullOrWhiteSpace(x)));
        private Task<int?> ActiveIdAsync(CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == "Active" && s.Stype == "general status").Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);

        public async Task<List<StudentLoginDirRow>> ListStudentsAsync(string schoolId, string? search, long? classId, CancellationToken ct)
        {
            var active = await ActiveIdAsync(ct);
            var year = await _db.AcademicYears.AsNoTracking().Where(y => y.SchoolId == schoolId && y.IsCurrent).Select(y => (long?)y.AcademicYearId).FirstOrDefaultAsync(ct);
            var q = _db.Students.AsNoTracking().Where(s => s.SchoolId == schoolId && s.StatusId == active);
            var term = search?.Trim();
            if (!string.IsNullOrEmpty(term))
            {
                var like = Like(term);
                q = q.Where(s => EF.Functions.ILike(s.FirstName + " " + (s.LastName ?? ""), like) || EF.Functions.ILike(s.StudentId, like));
            }
            // the student's section in the CURRENT academic year (one enrollment per student per year)
            var rows = await (from s in q
                              join e in _db.StudentEnrollments.Where(x => x.SchoolId == schoolId && x.AcademicYearId == year) on s.StudentId equals e.StudentId into en
                              from e in en.DefaultIfEmpty()
                              join sec in _db.Sections on (e == null ? (long?)null : e.ClassSectionId) equals (long?)sec.SectionId into sc
                              from sec in sc.DefaultIfEmpty()
                              join c in _db.Classes on (sec == null ? (long?)null : sec.ClassId) equals (long?)c.ClassId into cl
                              from c in cl.DefaultIfEmpty()
                              where classId == null || (sec != null && sec.ClassId == classId)
                              orderby c.ClassName, sec.SectionName, s.FirstName, s.StudentId
                              select new
                              {
                                  s.StudentId, s.FirstName, s.MiddleName, s.LastName,
                                  ClassName = c == null ? null : c.ClassName, SectionName = sec == null ? null : sec.SectionName,
                                  User = _db.Users.Where(u => u.SchoolId == schoolId && u.UserType == "Student" && u.OrgUserId == s.StudentId)
                                      .Select(u => new { u.OrgUserId, Set = u.PasswordHash != null, Act = u.StatusId == active }).FirstOrDefault()
                              }).ToListAsync(ct);
            return rows.Select(r => new StudentLoginDirRow(r.StudentId, Full(r.FirstName, r.MiddleName, r.LastName), r.ClassName, r.SectionName,
                r.User?.OrgUserId, r.User?.Set ?? false, r.User?.Act ?? false)).ToList();
        }

        public async Task<List<GuardianLoginDirRow>> ListGuardiansAsync(string schoolId, string? search, CancellationToken ct)
        {
            var active = await ActiveIdAsync(ct);
            var q = _db.Guardians.AsNoTracking().Where(g => g.SchoolId == schoolId && g.StatusId == active && g.MergedIntoGuardianId == null
                && _db.StudentGuardians.Any(l => l.GuardianId == g.GuardianId && _db.Students.Any(s => s.StudentId == l.StudentId && s.SchoolId == schoolId && s.StatusId == active)));
            var term = search?.Trim();
            if (!string.IsNullOrEmpty(term))
            {
                var like = Like(term);
                q = q.Where(g => EF.Functions.ILike(g.FirstName + " " + (g.LastName ?? ""), like) || EF.Functions.ILike(g.MobileNumber, like));
            }
            var rows = await q.OrderBy(g => g.FirstName).ThenBy(g => g.GuardianId).Select(g => new
            {
                g.GuardianId, g.FirstName, g.LastName, g.Relationship, g.MobileNumber,
                Kids = _db.StudentGuardians.Where(l => l.GuardianId == g.GuardianId)
                    .Join(_db.Students.Where(s => s.SchoolId == schoolId && s.StatusId == active), l => l.StudentId, s => s.StudentId, (l, s) => s.FirstName + (s.LastName == null ? "" : " " + s.LastName)).ToList(),
                User = g.UserId == null ? null : _db.Users.Where(u => u.UserId == g.UserId && u.SchoolId == schoolId)
                    .Select(u => new { u.OrgUserId, Set = u.PasswordHash != null, Act = u.StatusId == active }).FirstOrDefault()
            }).ToListAsync(ct);
            return rows.Select(r => new GuardianLoginDirRow(r.GuardianId, Full(r.FirstName, null, r.LastName), r.Relationship, r.MobileNumber, r.Kids,
                r.User?.OrgUserId, r.User?.Set ?? false, r.User?.Act ?? false)).ToList();
        }
    }
}
