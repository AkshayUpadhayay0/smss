using Microsoft.EntityFrameworkCore;
using Npgsql;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using Xunit;

namespace smss_api_tests
{
    /// <summary>A fact that runs only against a SCRATCH database built from the EF model (see Docs/smss-parent-alerts-b-RUN-ME.sql): set SMSS_ALERT_MODEL_CONN. Without it the tests are reported as skipped, never as passed.</summary>
    public sealed class AlertModelFactAttribute : FactAttribute
    {
        public const string Variable = "SMSS_ALERT_MODEL_CONN";
        public AlertModelFactAttribute() { if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variable))) Skip = $"Set {Variable} to a SCRATCH database (EF model schema, unique key of script 41) to run the notice query tests."; }
    }

    /// <summary>
    /// The notice QUERIES of <see cref="ParentAlertRepository"/> against a real PostgreSQL schema (rows are inserted with foreign-key checks off, so each test only seeds what the query reads). Every test uses its own school id,
    /// so tests never see each other's rows. These prove that the SQL does what the in-memory fakes of the service tests assume.
    /// </summary>
    public class ParentAlertsDbTests
    {
        private static string Conn => Environment.GetEnvironmentVariable(AlertModelFactAttribute.Variable)! + ";Options=-c session_replication_role=replica";
        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Conn).Options);
        private static readonly DateOnly Dec1 = new(2026, 12, 1), Dec31 = new(2026, 12, 31);

        private sealed class Seed : IAsyncDisposable
        {
            public readonly string School = "SC" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
            public long Year, ActiveId;
            private readonly NpgsqlConnection _c = new(Conn);
            private int _n;
            public async Task StartAsync()
            {
                await _c.OpenAsync();
                ActiveId = await Scalar("select sid from lut_status where sname='Active' and stype='general status' limit 1") is long a ? a : await Insert("insert into lut_status(sname,stype,isactive) values ('Active','general status',true) returning sid");
                await Exec($"insert into tb_schools(school_id,school_code,school_name,show_on_website,created_at,updated_at,school_status_id) values ('{School}','{School}','Test school',false,now(),now(),{ActiveId})");
                Year = await Insert($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,created_at,updated_at) values ('{School}','2026-27','2026-04-01','2027-03-31',true,now(),now()) returning academic_year_id");
            }
            public Task<int> Exec(string sql) { using var cmd = new NpgsqlCommand(sql, _c); return cmd.ExecuteNonQueryAsync(); }
            public async Task<object?> Scalar(string sql) { using var cmd = new NpgsqlCommand(sql, _c); var v = await cmd.ExecuteScalarAsync(); return v is DBNull ? null : v is int i ? (long)i : v; }
            public async Task<long> Insert(string sql) => Convert.ToInt64(await Scalar(sql));

            /// <summary>A student with an active enrolment in the current year and a primary guardian.</summary>
            public async Task<string> Student(string tag, bool active = true, bool enrolActive = true, string? outcome = null, string guardianNumber = "+919876543210", bool consent = true)
            {
                var id = $"{School[2..8]}{tag}{++_n}";
                var statusActive = ActiveId; var statusOther = ActiveId + 100;
                await Exec($"insert into tb_students(student_id,school_id,admission_number,first_name,last_name,date_of_birth,admission_type_id,admission_date,status_id,created_at,updated_at) values ('{id}','{School}','A{id}','Kid{tag}','Rao','2015-01-01',1,'2026-04-01',{(active ? statusActive : statusOther)},now(),now())");
                await Exec($"insert into tb_student_enrollments(school_id,student_id,academic_year_id,class_section_id,enrollment_date,admission_type_id,status_id,outcome,created_at,updated_at) values ('{School}','{id}',{Year},1,'2026-04-01',1,{(enrolActive ? statusActive : statusOther)},{(outcome == null ? "null" : "'" + outcome + "'")},now(),now())");
                var g = await Insert($"insert into tb_guardians(school_id,first_name,last_name,relationship,mobile_number,whatsapp_number,status_id,consent_given_at,consent_recorded_by,consent_source,created_at,updated_at) values ('{School}','Asha{tag}','Rao','Mother','9876543210','{guardianNumber}',{statusActive},{(consent ? "now()" : "null")},{(consent ? "1" : "null")},{(consent ? "'MANUAL'" : "null")},now(),now()) returning guardian_id");
                await Exec($"insert into tb_student_guardians(student_id,guardian_id,relationship,is_primary,portal_access,is_emergency_contact,can_pickup_student,created_at,updated_at) values ('{id}',{g},'Mother',true,true,false,true,now(),now())");
                return id;
            }
            private async Task<long> Item(string student, long? yearId = null) =>
                await Insert($"insert into tb_student_fee_items(student_id,school_id,academic_year_id,fee_type_id,frequency_id,installment_plan,base_amount,concession_amount,net_amount,source,is_applicable,isactive,created_at,updated_at) values ('{student}','{School}',{yearId ?? Year},1,1,'NONE',0,0,0,'AUTO',true,true,now(),now()) returning student_fee_item_id");
            public async Task Due(string student, string due, decimal amount, decimal paid, long? yearId = null)
            {
                var item = await Item(student, yearId);
                await Exec($"insert into tb_student_fee_dues(student_fee_item_id,student_id,school_id,due_date,amount_due,amount_paid,source,created_at,updated_at) values ({item},'{student}','{School}','{due}',{amount.ToString(System.Globalization.CultureInfo.InvariantCulture)},{paid.ToString(System.Globalization.CultureInfo.InvariantCulture)},'AUTO',now(),now())");
            }
            public async ValueTask DisposeAsync() => await _c.DisposeAsync();
        }

        private static async Task<List<FeeDueCandidate>> FeeCandidates(Seed s, bool retryOnly = false, short max = 3, int take = 100)
        {
            await using var db = Ctx();
            return await new ParentAlertRepository(db).GetFeeDueCandidatesAsync(s.School, s.Year, Dec1, Dec31, max, retryOnly, take, default);
        }

        [AlertModelFact]
        public async Task The_fee_query_returns_only_students_with_an_unpaid_installment_due_in_the_month_and_the_right_totals()
        {
            await using var s = new Seed(); await s.StartAsync();
            var main = await s.Student("A");
            await s.Due(main, "2026-10-10", 700, 100);      // arrears 600
            await s.Due(main, "2026-11-10", 400, 0);        // arrears 400
            await s.Due(main, "2026-12-05", 300, 0);        // this month 300
            await s.Due(main, "2026-12-28", 700, 200);      // this month 500, the latest date
            await s.Due(main, "2026-12-15", 900, 900);      // paid
            await s.Due(main, "2027-01-10", 5000, 0);       // next month
            var older = await s.Student("B"); await s.Due(older, "2026-11-10", 1000, 0);                       // only older dues
            var paid = await s.Student("C"); await s.Due(paid, "2026-12-10", 1000, 1000);                       // this month, fully paid
            var next = await s.Student("D"); await s.Due(next, "2027-01-10", 1000, 0);                          // not yet due
            var arrearsPaidNow = await s.Student("E"); await s.Due(arrearsPaidNow, "2026-11-10", 1000, 0); await s.Due(arrearsPaidNow, "2026-12-10", 500, 500);
            var boundary = await s.Student("F"); await s.Due(boundary, "2026-12-01", 100, 0); await s.Due(boundary, "2026-12-31", 200, 0);   // the first and last day of the month count
            await s.Student("G");                                                                                // no fee items at all
            var otherYear = await s.Student("H"); await s.Due(otherYear, "2026-12-10", 1000, 0, yearId: s.Year + 99);   // a due of ANOTHER academic year is not this year's

            var rows = await FeeCandidates(s);
            Assert.Equal(new[] { main, boundary }.OrderBy(x => x, StringComparer.Ordinal), rows.Select(r => r.StudentId));
            var m = rows.Single(r => r.StudentId == main);
            Assert.Equal(1800m, m.Outstanding);                                  // 600 + 400 + 300 + 500
            Assert.Equal(new DateOnly(2026, 12, 28), m.LastDueThisMonth);
            Assert.Equal(("KidA", "Rao"), (m.FirstName, m.LastName));
            Assert.Equal("Asha" + "A", m.Guardian!.FirstName);
            Assert.Equal("+919876543210", m.Guardian.WhatsAppNumber);
            var b = rows.Single(r => r.StudentId == boundary);
            Assert.Equal((300m, new DateOnly(2026, 12, 31)), (b.Outstanding, b.LastDueThisMonth));
        }

        [AlertModelFact]
        public async Task The_fee_query_leaves_out_inactive_students_students_not_enrolled_and_left_students_and_never_reads_another_school()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            var ok = await s.Student("A"); await s.Due(ok, "2026-12-10", 1000, 0);
            var inactive = await s.Student("B", active: false); await s.Due(inactive, "2026-12-10", 1000, 0);
            var noEnrol = await s.Student("C", enrolActive: false); await s.Due(noEnrol, "2026-12-10", 1000, 0);
            var left = await s.Student("D", outcome: "LEFT"); await s.Due(left, "2026-12-10", 1000, 0);
            var foreign = await other.Student("E"); await other.Due(foreign, "2026-12-10", 1000, 0);
            Assert.Equal(new[] { ok }, (await FeeCandidates(s)).Select(r => r.StudentId));
            Assert.Equal(new[] { foreign }, (await FeeCandidates(other)).Select(r => r.StudentId));
            // asking with another school's id and this school's year finds nothing of the first school
            await using var db = Ctx();
            Assert.Empty(await new ParentAlertRepository(db).GetFeeDueCandidatesAsync(other.School, s.Year, Dec1, Dec31, 3, false, 100, default));
        }

        [AlertModelFact]
        public async Task The_fee_query_skips_students_already_noticed_this_month_picks_up_failed_ones_under_the_cap_and_retry_only_returns_just_those()
        {
            await using var s = new Seed(); await s.StartAsync();
            var sent = await s.Student("A"); var failed = await s.Student("B"); var capped = await s.Student("C"); var fresh = await s.Student("D"); var skipped = await s.Student("E");
            foreach (var st in new[] { sent, failed, capped, fresh, skipped }) await s.Due(st, "2026-12-10", 1000, 0);
            await using (var db = Ctx())
            {
                var repo = new ParentAlertRepository(db);
                await repo.ClaimAsync(s.School, sent, null, "FEE_DUE", Dec1, "PENDING", null, 3, default);
                await repo.CompleteAsync((await db.ParentAlertLog.SingleAsync(l => l.StudentId == sent)).AlertId, "SENT", null, null, default);
                await repo.ClaimAsync(s.School, failed, null, "FEE_DUE", Dec1, "PENDING", null, 3, default);
                await repo.CompleteAsync((await db.ParentAlertLog.AsNoTracking().SingleAsync(l => l.StudentId == failed)).AlertId, "FAILED", null, null, default);
                await repo.ClaimAsync(s.School, capped, null, "FEE_DUE", Dec1, "PENDING", null, 1, default);
                await repo.CompleteAsync((await db.ParentAlertLog.AsNoTracking().SingleAsync(l => l.StudentId == capped)).AlertId, "FAILED", null, null, default);   // attempts 1 of max 1
                await repo.ClaimAsync(s.School, skipped, null, "FEE_DUE", Dec1, "SKIPPED", "NO_CONSENT", 3, default);
                await repo.ClaimAsync(s.School, sent, null, "ABSENT", Dec1, "PENDING", null, 3, default);   // an ABSENT notice for the same date is another notice and does not hide the fee one
            }
            Assert.Equal(new[] { failed, fresh }.OrderBy(x => x, StringComparer.Ordinal), (await FeeCandidates(s, max: 1 + 2)).Select(r => r.StudentId).Where(x => x != capped));
            Assert.DoesNotContain(capped, (await FeeCandidates(s, max: 1)).Select(r => r.StudentId));       // at the cap
            Assert.Equal(new[] { failed, capped }.OrderBy(x => x, StringComparer.Ordinal), (await FeeCandidates(s, retryOnly: true)).Select(r => r.StudentId));   // both FAILED, both under the cap of 3
            Assert.Equal(new[] { failed }, (await FeeCandidates(s, retryOnly: true, max: 2)).Select(r => r.StudentId).Where(x => x == failed));
            Assert.Equal(2, (await FeeCandidates(s, take: 2)).Count);                                          // the per-tick cap
        }

        [AlertModelFact]
        public async Task The_absence_query_finds_todays_absent_students_skips_approved_leave_and_reads_one_school_only()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            var absentId = await s.Insert("insert into lut_attendance_status(status_code,status_name,is_active,created_at,updated_at) values ('A" + s.School[2..6] + "','Absent',true,now(),now()) returning attendance_status_id");
            var presentId = await s.Insert("insert into lut_attendance_status(status_code,status_name,is_active,created_at,updated_at) values ('P" + s.School[2..6] + "','Present',true,now(),now()) returning attendance_status_id");
            var date = new DateOnly(2026, 12, 23);
            async Task Mark(Seed seed, string student, long status, string day = "2026-12-23") =>
                await seed.Exec($"insert into tb_student_attendance(school_id,academic_year_id,section_id,class_id,student_id,attendance_date,attendance_status_id,marked_by,marked_at,created_at,updated_at) values ('{seed.School}',{seed.Year},1,1,'{student}','{day}',{status},1,now(),now(),now())");
            var absent = await s.Student("A"); await Mark(s, absent, absentId);
            var present = await s.Student("B"); await Mark(s, present, presentId);
            var yesterday = await s.Student("C"); await Mark(s, yesterday, absentId, "2026-12-22");
            var onLeave = await s.Student("D"); await Mark(s, onLeave, absentId);
            await s.Exec($"insert into tb_student_leave_requests(school_id,student_id,leave_type_id,from_date,to_date,reason,status,applied_by,applied_at,created_at,updated_at) values ('{s.School}','{onLeave}',1,'2026-12-22','2026-12-24','x','Approved',1,now(),now(),now())");
            var pendingLeave = await s.Student("E"); await Mark(s, pendingLeave, absentId);
            await s.Exec($"insert into tb_student_leave_requests(school_id,student_id,leave_type_id,from_date,to_date,reason,status,applied_by,applied_at,created_at,updated_at) values ('{s.School}','{pendingLeave}',1,'2026-12-22','2026-12-24','x','Pending',1,now(),now(),now())");
            var inactive = await s.Student("F", active: false); await Mark(s, inactive, absentId);
            var foreign = await other.Student("G"); await Mark(other, foreign, absentId);

            await using var db = Ctx(); var repo = new ParentAlertRepository(db);
            var rows = await repo.GetAbsentCandidatesAsync(s.School, date, 3, 100, default);
            Assert.Equal(new[] { absent, pendingLeave }.OrderBy(x => x, StringComparer.Ordinal), rows.Select(r => r.StudentId));
            Assert.All(rows, r => Assert.Equal("+919876543210", r.Guardian!.WhatsAppNumber));
            Assert.Equal(new[] { foreign }, (await repo.GetAbsentCandidatesAsync(other.School, date, 3, 100, default)).Select(r => r.StudentId));
            // once noticed, a student is not offered again for that date
            await repo.ClaimAsync(s.School, absent, null, "ABSENT", date, "PENDING", null, 3, default);
            Assert.Equal(new[] { pendingLeave }, (await repo.GetAbsentCandidatesAsync(s.School, date, 3, 100, default)).Select(r => r.StudentId));
        }
    }
}
