using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;
using smss_api_db_layer.helper;

namespace smss_api_db_layer.repository
{
    public class StudentSearchRepository : IStudentSearchRepository
    {
        private const string Act = "(SELECT sid FROM public.lut_status WHERE sname = 'Active' AND stype = 'general status')";
        private const string Name = "btrim(concat_ws(' ', s.first_name, s.middle_name, s.last_name))";
        // contains-match on the name or the admission number, case-insensitive; backslash escapes % and _ in the (already escaped) pattern
        private const string Match = "(" + Name + " ILIKE @pat ESCAPE '\\' OR s.admission_number ILIKE @pat ESCAPE '\\')";
        private const string Cols = "s.student_id AS \"StudentId\", " + Name + " AS \"Name\", s.admission_number AS \"AdmissionNumber\", c.class_name AS \"ClassName\", sec.section_name AS \"SectionName\", e.outcome AS \"Outcome\", y.year_name AS \"YearName\"";
        // the ranking: 0 = the admission number IS the text, 1 = the name starts with it, 2 = any other contains-match; ties by name
        private const string Rank = "CASE WHEN lower(s.admission_number) = lower(@term) THEN 0 WHEN " + Name + " ILIKE @prefix ESCAPE '\\' THEN 1 ELSE 2 END";
        private const string RankOuter = "CASE WHEN lower(t.\"AdmissionNumber\") = lower(@term) THEN 0 WHEN t.\"Name\" ILIKE @prefix ESCAPE '\\' THEN 1 ELSE 2 END";
        private const string From = @"
  FROM public.tb_students s
  JOIN public.tb_student_enrollments e ON e.student_id = s.student_id AND e.school_id = @school
  JOIN public.tb_academic_years y ON y.academic_year_id = e.academic_year_id AND y.school_id = @school
  LEFT JOIN public.tb_sections sec ON sec.section_id = e.class_section_id AND sec.school_id = @school
  LEFT JOIN public.tb_classes c ON c.class_id = sec.class_id AND c.school_id = @school";

        private readonly dbContext _db;
        public StudentSearchRepository(dbContext db) => _db = db;

        private static NpgsqlParameter P(string n, NpgsqlDbType t, object value) => new(n, t) { Value = value };

        private static NpgsqlParameter[] Params(string schoolId, StudentSearchQuery q, int limit, long? yearId = null)
        {
            var list = new List<NpgsqlParameter>
            {
                P("school", NpgsqlDbType.Varchar, schoolId), P("pat", NpgsqlDbType.Varchar, q.ContainsPattern), P("prefix", NpgsqlDbType.Varchar, q.PrefixPattern),
                P("term", NpgsqlDbType.Varchar, q.Term), P("limit", NpgsqlDbType.Integer, limit),
            };
            if (yearId != null) list.Add(P("year", NpgsqlDbType.Bigint, yearId.Value));
            return list.ToArray();
        }

        public Task<List<StudentSearchRow>> SearchLiveAsync(string schoolId, StudentSearchQuery query, int limit, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<StudentSearchRow>($@"
SELECT {Cols}{From}
 WHERE s.school_id = @school AND y.is_current AND e.status_id = {Act} AND {LiveEnrolment.Sql("e")} AND {Match}
 ORDER BY {Rank}, {Name}, s.student_id
 LIMIT @limit",
                Params(schoolId, query, limit)).ToListAsync(ct);

        public Task<List<StudentSearchRow>> SearchLeftAsync(string schoolId, StudentSearchQuery query, int limit, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<StudentSearchRow>($@"
SELECT * FROM (
  SELECT DISTINCT ON (s.student_id) {Cols}{From}
   WHERE s.school_id = @school AND e.outcome IN ('LEFT', 'TRANSFERRED_OUT', 'PASSED_OUT') AND {Match}
   ORDER BY s.student_id, y.start_date DESC, e.enrollment_id DESC) t
 ORDER BY {RankOuter}, t.""Name"", t.""StudentId""
 LIMIT @limit",
                Params(schoolId, query, limit)).ToListAsync(ct);

        public Task<List<StudentSearchRow>> SearchPromotionOutcomeAsync(string schoolId, long yearId, StudentSearchQuery query, int limit, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<StudentSearchRow>($@"
SELECT {Cols}{From}
 WHERE s.school_id = @school AND e.academic_year_id = @year AND e.outcome IS NOT NULL AND {Match}
 ORDER BY {Rank}, {Name}, s.student_id
 LIMIT @limit",
                Params(schoolId, query, limit, yearId)).ToListAsync(ct);

        public Task<bool> YearBelongsToSchoolAsync(string schoolId, long yearId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().AnyAsync(y => y.SchoolId == schoolId && y.AcademicYearId == yearId, ct);
    }
}
