using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The student picker's search: GET api/Student/search?q=&amp;scope=&amp;yearId=. Read-only, school from the token only, at least 2 characters, LIKE wildcards escaped, scope allow-list, at most 20 rows, nothing but
    /// the picker fields. [DbFact]: needs SMSS_TEST_PG (no migration). World: EarlierYearsKit (ZP promoted, ZR repeated, ZL left in 2026-27, ZN new; ZQ passed out in 2025-26).
    /// </summary>
    public class StudentSearchTests
    {
        private static StudentSearchService Svc(TaxDb db) => new(new StudentSearchRepository(db.Ctx()), NullLogger<StudentSearchService>.Instance);

        private static EarlierYearsKit.World Build(TaxDb db, string school, string tag = "")
        {
            var w = EarlierYearsKit.Build(db, school, tag);
            EarlierYearsKit.Student(db, w, "ZQ" + tag, w.Sec1, w.Y1, "PASSED_OUT");     // passed out in the earlier year
            return w;
        }

        private static async Task<List<StudentSearchResultDto>> Find(TaxDb db, string school, string q, string scope, long? year = null)
        {
            var r = await Svc(db).SearchAsync(school, q, scope, year, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        [DbFact]
        public async Task A_term_shorter_than_two_characters_after_trimming_or_empty_or_a_bad_scope_is_a_400()
        {
            using var db = new TaxDb(); Build(db, "ZSA");
            foreach (var q in new string?[] { null, "", " ", "a", "  a  " })
                Assert.Equal(400, (await Svc(db).SearchAsync("ZSA", q, "LIVE", null, default)).StatusCode);
            Assert.Equal(400, (await Svc(db).SearchAsync("ZSA", new string('x', 101), "LIVE", null, default)).StatusCode);
            foreach (var scope in new string?[] { null, "", "live", "ALL", "LIVE;DROP", "PROMOTION" })
                Assert.Equal(400, (await Svc(db).SearchAsync("ZSA", "Stu", scope, null, default)).StatusCode);
            Assert.Equal(400, (await Svc(db).SearchAsync(null, "Stu", "LIVE", null, default)).StatusCode);              // no school in the token
            Assert.Single(await Find(db, "ZSA", "  ZN ", "LIVE"));                                                     // two characters after trimming are enough ("ZN" finds one student)
        }

        [DbFact]
        public async Task LIKE_wildcards_in_the_term_are_literal_and_an_injection_attempt_finds_nothing_and_breaks_nothing()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSB");
            foreach (var (id, first) in new[] { ("ZW1", "100% Sure"), ("ZW2", "1000 Sure"), ("ZW3", "a_c Name"), ("ZW4", "abc Name"), ("ZW5", @"x\y Name") })
            {
                EarlierYearsKit.Student(db, w, id, w.Sec1, w.Y2, null);
                db.Exec($"update tb_students set first_name = '{first.Replace("'", "''")}', last_name = 'Wild' where student_id = '{id}'");
            }
            Assert.Equal(new[] { "ZW1" }, (await Find(db, "ZSB", "00% S", "LIVE")).Select(x => x.StudentId));            // an unescaped % would also match "1000 Sure"
            Assert.Equal(new[] { "ZW3" }, (await Find(db, "ZSB", "a_c", "LIVE")).Select(x => x.StudentId));              // an unescaped _ would also match "abc"
            Assert.Equal(new[] { "ZW5" }, (await Find(db, "ZSB", @"x\y", "LIVE")).Select(x => x.StudentId));
            Assert.Empty(await Find(db, "ZSB", "%%", "LIVE"));                                                           // not "everything"
            Assert.Empty(await Find(db, "ZSB", "'; drop table tb_students; --", "LIVE"));
            Assert.True(db.Scalar<int>("select count(*) from tb_students where school_id = 'ZSB'") > 5);               // the table is still there
        }

        [DbFact]
        public async Task Matches_the_name_or_the_admission_number_case_insensitively_anywhere_in_the_text()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSC");
            Assert.Contains(w.R, (await Find(db, "ZSC", "stu zr", "LIVE")).Select(x => x.StudentId));                    // name, any case
            Assert.Contains(w.R, (await Find(db, "ZSC", "tu Z", "LIVE")).Select(x => x.StudentId));                      // contains, not starts-with
            var byAdmission = await Find(db, "ZSC", "zr-n", "LIVE");                                                     // admission number "ZR-N"
            Assert.Equal(new[] { w.R }, byAdmission.Select(x => x.StudentId));
            Assert.Equal("ZR-N", byAdmission[0].AdmissionNumber);
        }

        [DbFact]
        public async Task LIVE_finds_only_live_enrolments_of_the_current_year_with_name_class_and_section()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSD");
            var live = await Find(db, "ZSD", "Stu", "LIVE");
            Assert.Equal(new[] { w.N, w.P, w.R }.OrderBy(x => x), live.Select(x => x.StudentId).OrderBy(x => x));       // ZL left, ZQ passed out: not live
            var p = live.Single(x => x.StudentId == w.P);
            Assert.Equal(("Class 3", "A", "Enrolled", "2026-27"), (p.ClassName, p.SectionName, p.Label, p.YearName));    // the CURRENT enrolment (promoted into Class 3)
            Assert.Equal(live.Select(x => x.Name).OrderBy(x => x, StringComparer.Ordinal).ToList(), live.Select(x => x.Name).ToList());   // ordered by name
        }

        [DbFact]
        public async Task LEFT_finds_students_whose_enrolment_ended_left_transferred_out_or_passed_out_and_nobody_else()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSE");
            db.Exec($"update tb_student_enrollments set outcome = 'TRANSFERRED_OUT', outcome_at = now(), leaving_date = date '2026-09-01', leaving_reason = 'Moved', outcome_by = {TaxDb.UserA} where student_id = '{w.N}' and academic_year_id = {w.Y2}");
            var left = await Find(db, "ZSE", "Stu", "LEFT");
            Assert.Equal(new[] { w.L, w.N, w.Q }.OrderBy(x => x), left.Select(x => x.StudentId).OrderBy(x => x));
            Assert.Equal(("Left", "Transferred out", "Passed out"), (left.Single(x => x.StudentId == w.L).Label, left.Single(x => x.StudentId == w.N).Label, left.Single(x => x.StudentId == w.Q).Label));
        }

        [DbFact]
        public async Task PROMOTION_OUTCOME_needs_a_year_of_the_school_and_finds_the_enrolments_with_a_recorded_outcome_in_it()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSF"); var other = Build(db, "ZSG", "G");
            var y1 = await Find(db, "ZSF", "Stu", "PROMOTION_OUTCOME", w.Y1);
            Assert.Equal(new[] { w.L, w.P, w.Q, w.R }.OrderBy(x => x), y1.Select(x => x.StudentId).OrderBy(x => x));
            Assert.Equal(new[] { "Promoted", "Repeated" }, y1.Where(x => x.StudentId is var id && (id == w.P || id == w.R)).OrderBy(x => x.StudentId == w.P ? 0 : 1).Select(x => x.Label));
            Assert.Equal(new[] { w.L }, (await Find(db, "ZSF", "Stu", "PROMOTION_OUTCOME", w.Y2)).Select(x => x.StudentId));
            Assert.Equal(400, (await Svc(db).SearchAsync("ZSF", "Stu", "PROMOTION_OUTCOME", null, default)).StatusCode);   // the year is required
            Assert.Equal(404, (await Svc(db).SearchAsync("ZSF", "Stu", "PROMOTION_OUTCOME", other.Y1, default)).StatusCode); // another school's year: the same 404 as an unknown one
            Assert.Equal(404, (await Svc(db).SearchAsync("ZSF", "Stu", "PROMOTION_OUTCOME", 999999, default)).StatusCode);
        }

        [DbFact]
        public async Task A_search_never_returns_another_schools_student_in_any_scope()
        {
            using var db = new TaxDb(); var a = Build(db, "ZSH"); var b = Build(db, "ZSI", "I");
            var mine = new HashSet<string>(new[] { a.N, a.P, a.R, a.L, a.Q });
            foreach (var scope in new[] { "LIVE", "LEFT" })
                Assert.All(await Find(db, "ZSH", "Stu", scope), x => Assert.Contains(x.StudentId, mine));
            Assert.All(await Find(db, "ZSH", "Stu", "PROMOTION_OUTCOME", a.Y1), x => Assert.Contains(x.StudentId, mine));
            Assert.Empty(await Find(db, "ZSH", b.N, "LIVE"));                                                          // the other school's student, searched by their exact id-like name
            Assert.Empty(await Find(db, "ZSH", b.N + "-N", "LIVE"));                                                    // ... and by their admission number
            Assert.Equal(new[] { b.N }, (await Find(db, "ZSI", b.N + "-N", "LIVE")).Select(x => x.StudentId));        // they are findable in their own school
        }

        [DbFact]
        public async Task At_most_twenty_rows_ordered_by_name()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSJ");
            for (var i = 0; i < 25; i++) { var id = $"ZC{i:D2}"; EarlierYearsKit.Student(db, w, id, w.Sec1, w.Y2, null); db.Exec($"update tb_students set first_name = 'Cap{i:D2}', last_name = 'Many' where student_id = '{id}'"); }
            var r = await Find(db, "ZSJ", "Many", "LIVE");
            Assert.Equal(20, r.Count);
            Assert.Equal(Enumerable.Range(0, 20).Select(i => $"Cap{i:D2} Many").ToList(), r.Select(x => x.Name).ToList());
        }

        [DbFact]
        public async Task Nothing_but_the_picker_fields_is_returned()
        {
            using var db = new TaxDb(); var w = Build(db, "ZSK");
            Assert.Equal(new[] { "AdmissionNumber", "ClassName", "Label", "Name", "SectionName", "StudentId", "YearName" }, typeof(StudentSearchResultDto).GetProperties().Select(p => p.Name).OrderBy(x => x, StringComparer.Ordinal));
            var json = System.Text.Json.JsonSerializer.Serialize(await Find(db, "ZSK", "Stu", "LIVE"));
            foreach (var forbidden in new[] { "uardian", "obile", "hone", "ddress", "mail", "adhar", "ate_of_birth", "DateOfBirth" }) Assert.DoesNotContain(forbidden, json);
        }

        /// <summary>Students for the ranking tests: an exact admission number, names that start with "Ank", and other contains-matches ("Frank", "Blank", and an admission number that only CONTAINS the text).</summary>
        private static void RankWorld(TaxDb db, EarlierYearsKit.World w, long year, string? outcome, string tag = "")
        {
            var rows = new[]
            {   // id, first name, last name, admission number
                ("ZK1", "Zed", "Latest", "ANK"),            // the admission number IS the text: first, whatever the name
                ("ZK2", "Ankb", "Two", "RK-2"),             // name starts with it
                ("ZK3", "Anka", "One", "RK-3"),             // name starts with it (sorts before Ankb)
                ("ZK4", "Frank", "Mid", "RK-4"),            // contains
                ("ZK5", "Blank", "Mid", "RK-5"),            // contains
                ("ZK6", "Quiet", "Name", "XANKX"),          // only the admission number contains it
            };
            foreach (var (id, first, last, adm) in rows)
            {
                EarlierYearsKit.Student(db, w, id + tag, w.Sec1, year, outcome);
                db.Exec($"update tb_students set first_name = '{first}', last_name = '{last}', admission_number = '{adm}{(adm == "ANK" ? "" : tag)}' where student_id = '{id + tag}'");
            }
        }

        private static readonly string[] RankOrder = { "ZK1", "ZK3", "ZK2", "ZK5", "ZK4", "ZK6" };   // exact adm, then starts-with by name, then contains by name (Blank Mid, Frank Mid, Quiet Name)

        [DbFact]
        public async Task Results_are_ranked_exact_admission_number_then_names_starting_with_the_text_then_other_matches_then_by_name_in_every_scope()
        {
            using var db = new TaxDb(); var w = EarlierYearsKit.Build(db, "ZSL");
            RankWorld(db, w, w.Y2, null);                                              // live
            Assert.Equal(RankOrder, (await Find(db, "ZSL", "ank", "LIVE")).Where(x => x.StudentId.StartsWith("ZK")).Select(x => x.StudentId));
            Assert.Equal("ZK1", (await Find(db, "ZSL", "Ank", "LIVE"))[0].StudentId);   // case of the text does not matter
            var w2 = EarlierYearsKit.Build(db, "ZSM", "M");
            RankWorld(db, w2, w2.Y1, "PASSED_OUT", "M");                                    // left / outcome scopes
            Assert.Equal(RankOrder.Select(x => x + "M"), (await Find(db, "ZSM", "ank", "LEFT")).Where(x => x.StudentId.StartsWith("ZK")).Select(x => x.StudentId));
            Assert.Equal(RankOrder.Select(x => x + "M"), (await Find(db, "ZSM", "ank", "PROMOTION_OUTCOME", w2.Y1)).Where(x => x.StudentId.StartsWith("ZK")).Select(x => x.StudentId));
        }

        [DbFact]
        public async Task The_ranking_still_applies_the_twenty_row_cap_and_an_admission_number_that_only_contains_the_text_is_an_ordinary_match()
        {
            using var db = new TaxDb(); var w = EarlierYearsKit.Build(db, "ZSN");
            for (var i = 0; i < 25; i++) { var id = $"ZB{i:D2}"; EarlierYearsKit.Student(db, w, id, w.Sec1, w.Y2, null); db.Exec($"update tb_students set first_name = 'Zbulk{i:D2}', last_name = 'Rowx', admission_number = 'B{i:D2}' where student_id = '{id}'"); }
            EarlierYearsKit.Student(db, w, "ZBX", w.Sec1, w.Y2, null);
            db.Exec("update tb_students set first_name = 'Aaa', last_name = 'Late', admission_number = 'ZBULK03' where student_id = 'ZBX'");      // exact admission number of the text "zbulk03"
            var r = await Find(db, "ZSN", "zbulk03", "LIVE");
            Assert.Equal("ZBX", r[0].StudentId);                                         // exact admission number first even though its name sorts last among name matches
            Assert.Equal(new[] { "ZBX", "ZB03" }, r.Select(x => x.StudentId));
            Assert.Equal(20, (await Find(db, "ZSN", "zbulk", "LIVE")).Count);
        }

        [Fact]
        public async Task Only_a_School_Admin_or_a_Principal_reaches_the_search_and_the_school_is_the_tokens()
        {
            foreach (var role in new[] { "Super Admin", "Teacher", "Accountant", "Admission Staff", "Student", "Guardian", "Driver", "Store Keeper" })
            {
                var service = Fake.Of<IStudentSearchService>();
                var c = Fake.WithUser(new StudentSearchController(service), Fake.User("SCH1", 5, role));
                Assert.Equal(403, Fake.Code(await c.Search("ann", "LIVE", null, default)));
                Assert.Empty(Fake.ProxyOf(service).Calls);                                                              // refused before the service
            }
            foreach (var role in new[] { "School Admin", "Principal" })
            {
                var service = Fake.Of<IStudentSearchService>();
                var c = Fake.WithUser(new StudentSearchController(service), Fake.User("SCH1", 5, role));
                await c.Search("ann", "LIVE", null, default);
                Assert.Equal(new[] { "SearchAsync" }, Fake.ProxyOf(service).Calls);
            }
        }
    }
}
