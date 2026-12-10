using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The REPORT_SCHEMES part of the year copy: a scheme is copied with its terms, exams and subjects (dates moved by whole years), a second run creates nothing, a preview writes nothing,
    /// existing target schemes are never changed, and the confirm / closed-year rules are those of every other part. [DbFact]: needs SMSS_TEST_PG and the template.
    /// </summary>
    public class YearCopyReportSchemeTests
    {
        private const string Active = "(select sid from lut_status where sname='Active' and stype='general status')";
        private static readonly string[] Parts = { "CLASSES_SECTIONS", "SUBJECTS", "REPORT_SCHEMES" };
        private static readonly string[] Tables = { "tb_report_schemes", "tb_report_scheme_classes", "tb_report_terms", "tb_report_exams", "tb_report_scheme_subjects", "tb_report_exam_subjects" };

        private static YearCopyService Copy(TaxDb db)
        {
            var ctx = db.Ctx();
            return new(new YearCopyRepository(ctx), new ReportSetupRepository(ctx), NullLogger<YearCopyService>.Instance);
        }
        /// <summary>The feature lock: with Examinations locked the report schemes part is left out and the other parts are still copied.</summary>
        [DbFact]
        public async Task With_Examinations_locked_the_report_schemes_are_not_copied()
        {
            using var db = new TaxDb();
            var w = Build(db, "SCHEMELOCK");
            var ctx = db.Ctx();
            var features = new FeatureAccessService(new SchoolFeatureRepository(ctx), NullLogger<FeatureAccessService>.Instance);   // a school added after the migration: locked
            var copy = new YearCopyService(new YearCopyRepository(ctx), new ReportSetupRepository(ctx), NullLogger<YearCopyService>.Instance, features);
            var r = await copy.ApplyAsync(w.School, 121, w.Y2, w.Y1, Req(), default);
            Assert.True(r.Status, r.Message);
            Assert.Equal(new[] { "CLASSES_SECTIONS", "SUBJECTS" }, r.Data!.Parts.Select(p => p.Part).OrderBy(p => p));
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_report_schemes where academic_year_id={w.Y2}"));
        }

        private static YearCopyRequest Req(bool confirm = true) => new() { Parts = Parts.ToList(), Confirm = confirm };
        private static string Print(TaxDb db, long year) => string.Join("|", Tables.Select(t => db.Scalar<string>(
            $"select coalesce(md5(string_agg(x::text, ',' order by x::text)), 'none') from {t} x where x.scheme_id in (select scheme_id from tb_report_schemes where academic_year_id={year})")));

        private sealed record World(string School, long Y1, long Y2, long C1, long C2);

        /// <summary>2026-27 has the schemes "Primary" (Class 1) and "Senior" (Class 2), each with one term, one exam and Maths; 2027-28 has nothing.</summary>
        private static World Build(TaxDb db, string id)
        {
            db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{id}', '{id}-C', 'Scheme copy {id}', {Active})");
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{id}', '2026-27', '2026-04-01', '2027-03-31', true, {Active}), ('{id}', '2027-28', '2027-04-01', '2028-03-31', false, {Active})");
            var y1 = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}' and year_name='2026-27'");
            var y2 = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}' and year_name='2027-28'");
            var classes = new ClassService(new ClassRepository(db.Ctx()), NullLogger<ClassService>.Instance);
            long C(string n, int o) => ((ClassResponse)classes.CreateAsync(id, new CreateClassRequest { AcademicYearId = y1, ClassName = n, SequenceOrder = o }).Result.Data!).ClassId;
            var (c1, c2) = (C("Class 1", 1), C("Class 2", 2));
            db.Exec($"insert into tb_subjects (school_id, subject_name, subject_code, status_id) values ('{id}', 'Maths', 'MAT', {Active})");
            var maths = db.Scalar<long>($"select subject_id from tb_subjects where school_id='{id}'");
            foreach (var c in new[] { c1, c2 }) db.Exec($"insert into tb_class_subjects (school_id, academic_year_id, class_id, subject_id, status_id) values ('{id}', {y1}, {c}, {maths}, {Active})");
            foreach (var (name, cls) in new[] { ("Primary", c1), ("Senior", c2) })
            {
                db.Exec($@"insert into tb_report_schemes (school_id, academic_year_id, scheme_name, evaluation_mode, template_key, status_id)
                           values ('{id}', {y1}, '{name}', 'MARKS', 'classic', {Active})");
                var s = db.Scalar<long>($"select scheme_id from tb_report_schemes where school_id='{id}' and scheme_name='{name}'");
                db.Exec($"insert into tb_report_scheme_classes (scheme_id, school_id, academic_year_id, class_id) values ({s}, '{id}', {y1}, {cls})");
                db.Exec($"insert into tb_report_terms (scheme_id, school_id, term_name, sequence, start_date, end_date) values ({s}, '{id}', 'Term 1', 1, '2026-04-01', '2026-09-30')");
                var term = db.Scalar<long>($"select term_id from tb_report_terms where scheme_id={s}");
                db.Exec($"insert into tb_report_exams (term_id, scheme_id, school_id, exam_name, sequence, default_max_marks, weight_points) values ({term}, {s}, '{id}', 'Half yearly', 1, 100, 100)");
                db.Exec($"insert into tb_report_scheme_subjects (scheme_id, school_id, class_id, subject_id, display_order) values ({s}, '{id}', {cls}, {maths}, 1)");
            }
            return new World(id, y1, y2, c1, c2);
        }

        private static YearCopyPartDto Part(YearCopyResultDto d) => d.Parts.Single(p => p.Part == "REPORT_SCHEMES");
        private static int Kind(YearCopyPartDto p, string kind) => p.Details.Single(d => d.Kind == kind).Count;

        [DbFact]
        public async Task Preview_writes_nothing_then_apply_copies_and_a_second_run_creates_nothing()
        {
            using var db = new TaxDb();
            var w = Build(db, "ZZRS000001");
            var source = Print(db, w.Y1);

            var preview = await Copy(db).PreviewAsync(w.School, w.Y2, w.Y1, Req(false), default);
            Assert.True(preview.Status, preview.Message);
            Assert.Equal(2, Kind(Part(preview.Data!), "report schemes"));
            Assert.Equal(2, Part(preview.Data!).Samples.Count);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_report_schemes where academic_year_id={w.Y2}"));

            Assert.Equal(400, (await Copy(db).ApplyAsync(w.School, TaxDb.UserA, w.Y2, w.Y1, Req(false), default)).StatusCode);   // no confirm

            var run = await Copy(db).ApplyAsync(w.School, TaxDb.UserA, w.Y2, w.Y1, Req(), default);
            Assert.True(run.Status, run.Message);
            var p = Part(run.Data!);
            Assert.Equal((2, 2, 2, 2, 2), (Kind(p, "report schemes"), Kind(p, "scheme classes"), Kind(p, "terms"), Kind(p, "exams"), Kind(p, "scheme subjects")));
            Assert.Equal(2, db.Scalar<int>($"select count(*) from tb_report_terms t join tb_report_schemes s using (scheme_id) where s.academic_year_id={w.Y2} and t.start_date='2027-04-01' and t.end_date='2027-09-30'"));
            Assert.Equal(source, Print(db, w.Y1));

            var after = Print(db, w.Y2);
            var again = await Copy(db).ApplyAsync(w.School, TaxDb.UserA, w.Y2, w.Y1, Req(), default);
            Assert.True(again.Status, again.Message);
            Assert.Equal(0, again.Data!.Parts.Sum(x => x.Created));
            Assert.Equal(2, Part(again.Data).SkippedExisting);
            Assert.Equal(after, Print(db, w.Y2));
        }

        [DbFact]
        public async Task An_existing_scheme_is_never_changed_and_taken_classes_are_reported()
        {
            using var db = new TaxDb();
            var w = Build(db, "ZZRS000002");
            Assert.True((await Copy(db).ApplyAsync(w.School, TaxDb.UserA, w.Y2, w.Y1, new YearCopyRequest { Parts = new() { "CLASSES_SECTIONS", "SUBJECTS" }, Confirm = true }, default)).Status);
            // the target already has its own scheme, which holds Class 1
            db.Exec($"insert into tb_report_schemes (school_id, academic_year_id, scheme_name, evaluation_mode, template_key, status_id) values ('{w.School}', {w.Y2}, 'Our own', 'MARKS', 'classic', {Active})");
            var own = db.Scalar<long>($"select scheme_id from tb_report_schemes where academic_year_id={w.Y2}");
            db.Exec($"insert into tb_report_scheme_classes (scheme_id, school_id, academic_year_id, class_id) values ({own}, '{w.School}', {w.Y2}, {w.C1})");

            var run = await Copy(db).ApplyAsync(w.School, TaxDb.UserA, w.Y2, w.Y1, Req(), default);
            Assert.True(run.Status, run.Message);
            var p = Part(run.Data!);
            Assert.Equal(1, Kind(p, "report schemes"));
            Assert.Contains(p.Skipped, s => s.Reason == "Its classes already belong to another scheme in the target year" && s.Examples.Contains("Primary"));
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_report_terms where scheme_id={own}"));
            Assert.Equal(2, db.Scalar<int>($"select count(*) from tb_report_schemes where academic_year_id={w.Y2}"));
        }

        [DbFact]
        public async Task A_closed_target_is_refused()
        {
            using var db = new TaxDb();
            var w = Build(db, "ZZRS000003");
            db.Exec($"update tb_academic_years set closed_at=now(), closed_by={TaxDb.UserA} where academic_year_id={w.Y2}");
            Assert.Equal(409, (await Copy(db).ApplyAsync(w.School, TaxDb.UserA, w.Y2, w.Y1, Req(), default)).StatusCode);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_report_schemes where academic_year_id={w.Y2}"));
        }
    }
}
