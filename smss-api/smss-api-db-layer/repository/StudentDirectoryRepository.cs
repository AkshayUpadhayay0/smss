using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.helper;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class StudentDirectoryRepository : IStudentDirectoryRepository
    {
        private const string Active = "Active", GeneralStatusType = "general status";
        private readonly dbContext _db;
        public StudentDirectoryRepository(dbContext db) => _db = db;

        public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == Active && s.Stype == GeneralStatusType).Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);

        public Task<string?> GetCurrentYearNameAsync(string schoolId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().Where(y => y.SchoolId == schoolId && y.IsCurrent).Select(y => (string?)y.YearName).FirstOrDefaultAsync(ct);

        private sealed class Pair
        {
            public TbStudent Student { get; set; } = null!;
            public TbStudentEnrollment Enrolment { get; set; } = null!;
        }

        // Who is in the directory. One row per student: a student has one enrolment per academic year.
        private IQueryable<Pair> Enrolled(string schoolId, int activeStatusId)
        {
            var enrolments = _db.StudentEnrollments.AsNoTracking().Where(e => e.SchoolId == schoolId && e.StatusId == activeStatusId
                && e.Outcome != LiveEnrolment.Left && e.Outcome != LiveEnrolment.TransferredOut && e.Outcome != LiveEnrolment.PassedOut
                && _db.AcademicYears.Any(y => y.SchoolId == schoolId && y.AcademicYearId == e.AcademicYearId && y.IsCurrent));
            return from s in _db.Students.AsNoTracking()
                   where s.SchoolId == schoolId && s.StatusId == activeStatusId
                   join e in enrolments on s.StudentId equals e.StudentId
                   select new Pair { Student = s, Enrolment = e };
        }

        public async Task<(int Total, List<StudentDirectoryRow> Rows)> ListAsync(string schoolId, int activeStatusId, long? classId, long? sectionId, string? search, int skip, int take, CancellationToken ct)
        {
            var q = Enrolled(schoolId, activeStatusId);
            if (sectionId != null) q = q.Where(p => p.Enrolment.ClassSectionId == sectionId);
            if (classId != null) q = q.Where(p => _db.Sections.Any(s => s.SchoolId == schoolId && s.SectionId == p.Enrolment.ClassSectionId && s.ClassId == classId));
            if (!string.IsNullOrWhiteSpace(search))
            {
                // the typed text is literal: its own % _ and \ are escaped, and it is always a parameter
                var pattern = "%" + search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                q = q.Where(p => EF.Functions.ILike(p.Student.FirstName + " " + (p.Student.MiddleName == null || p.Student.MiddleName == "" ? "" : p.Student.MiddleName + " ") + (p.Student.LastName ?? ""), pattern, "\\")
                    || EF.Functions.ILike(p.Student.AdmissionNumber, pattern, "\\") || EF.Functions.ILike(p.Student.StudentId, pattern, "\\"));
            }
            var total = await q.CountAsync(ct);
            var page = q.OrderBy(p => p.Student.FirstName).ThenBy(p => p.Student.LastName).ThenBy(p => p.Student.StudentId).Skip(skip).Take(take);
            return (total, await RowsAsync(schoolId, page, ct));
        }

        public async Task<StudentDirectoryRow?> GetAsync(string schoolId, int activeStatusId, string studentId, CancellationToken ct) =>
            (await RowsAsync(schoolId, Enrolled(schoolId, activeStatusId).Where(p => p.Student.StudentId == studentId).Take(1), ct)).FirstOrDefault();

        private async Task<List<StudentDirectoryRow>> RowsAsync(string schoolId, IQueryable<Pair> pairs, CancellationToken ct)
        {
            // only the columns the directory may show are selected
            var people = await pairs.Select(p => new
            {
                p.Student.StudentId, p.Student.AdmissionNumber, p.Student.FirstName, p.Student.MiddleName, p.Student.LastName, p.Student.DateOfBirth, p.Student.AdmissionDate,
                p.Enrolment.RollNumber, p.Enrolment.ClassSectionId,
            }).ToListAsync(ct);
            if (people.Count == 0) return new();

            var ids = people.Select(p => p.StudentId).ToList();
            var sectionIds = people.Select(p => p.ClassSectionId).Distinct().ToList();
            var places = (await (from s in _db.Sections.AsNoTracking()
                                 where s.SchoolId == schoolId && sectionIds.Contains(s.SectionId)
                                 join c in _db.Classes.AsNoTracking() on s.ClassId equals c.ClassId
                                 where c.SchoolId == schoolId
                                 select new { s.SectionId, s.SectionName, c.ClassName }).ToListAsync(ct)).ToDictionary(x => x.SectionId);
            var guardians = (await (from sg in _db.StudentGuardians.AsNoTracking()
                                    where sg.IsPrimary && ids.Contains(sg.StudentId)
                                    join g in _db.Guardians.AsNoTracking() on sg.GuardianId equals g.GuardianId
                                    where g.SchoolId == schoolId
                                    orderby sg.StudentGuardianId
                                    select new { sg.StudentId, g.FirstName, g.LastName }).ToListAsync(ct)).GroupBy(x => x.StudentId).ToDictionary(x => x.Key, x => x.First());

            return people.Select(p =>
            {
                places.TryGetValue(p.ClassSectionId, out var place);
                guardians.TryGetValue(p.StudentId, out var g);
                return new StudentDirectoryRow(p.StudentId, p.AdmissionNumber, p.FirstName, p.MiddleName, p.LastName, p.DateOfBirth, p.AdmissionDate,
                    p.RollNumber, place?.ClassName, place?.SectionName, g?.FirstName, g?.LastName);
            }).ToList();
        }
    }
}
