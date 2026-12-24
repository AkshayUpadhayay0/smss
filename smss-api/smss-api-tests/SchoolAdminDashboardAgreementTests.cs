using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>The wiring of the new figures in <see cref="SchoolAdminDashboardService"/> (fakes, no database).</summary>
    public class SchoolAdminDashboardAgreementServiceTests
    {
        private static readonly DateOnly Today = new(2026, 11, 30);

        private static async Task<(SchoolAdminDashboardDto Dto, Fake.Proxy Docs, Fake.Proxy Guardians)> Run(object? feeAnswer, bool withFeeReport = true, bool pendingFails = false)
        {
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new()
            {
                ["ActiveStatusIdAsync"] = 5,
                ["CurrentYearAsync"] = new DashboardYearRow(7, "2026-27", new DateOnly(2026, 4, 1), new DateOnly(2027, 3, 31), true, false),
                ["HasFeeItemsAsync"] = true,
                ["FeeMonthAsync"] = new DashboardFeeMonthRow(3, 1, 100m),
                ["EnrolledStudentsAsync"] = 40,
                ["EmployeesAsync"] = new DashboardEmployeeRow(0, 0, 0, 0, 0),
                ["PendingAdmissionsAsync"] = pendingFails ? new InvalidOperationException("boom") : 6,
            });
            var attendance = Fake.Of<ISchoolDashboardRepository>(new() { ["GetAttendanceByDayAsync"] = new List<SchoolAttendanceDayRow>() });
            var docs = Fake.Of<IStudentDocumentService>(new() { ["CountPendingInYearAsync"] = Fake.Ok(4), ["CountPendingAsync"] = Fake.Ok(99) });
            var guardians = Fake.Of<IGuardianService>(new() { ["CountIncompleteInYearAsync"] = Fake.Ok(3), ["CountIncompleteAsync"] = Fake.Ok(98) });
            var fees = Fake.Of<IFeeReportService>(new() { ["GetDashboardAsync"] = feeAnswer });
            var svc = new SchoolAdminDashboardService(repo, attendance, NullLogger<SchoolAdminDashboardService>.Instance, docs, guardians, null, null, null, withFeeReport ? fees : null);
            var r = await svc.GetAsync("SCH-A", default, Today);
            Assert.True(r.Status, r.Message);
            return (r.Data!, Fake.ProxyOf(docs), Fake.ProxyOf(guardians));
        }

        [Fact]
        public async Task Pending_documents_and_parent_details_use_the_viewed_years_roster_not_the_whole_school()
        {
            var (dto, docs, guardians) = await Run(Fake.Ok(new FeeDashboardDto { TotalOutstanding = 1 }));
            Assert.Equal(4, dto.StudentsWithPendingDocuments);
            Assert.Equal(3, dto.ParentDetailsToComplete);
            Assert.Contains("CountPendingInYearAsync", docs.Calls); Assert.DoesNotContain("CountPendingAsync", docs.Calls);
            Assert.Contains("CountIncompleteInYearAsync", guardians.Calls); Assert.DoesNotContain("CountIncompleteAsync", guardians.Calls);
        }

        [Fact]
        public async Task Fee_outstanding_for_the_year_is_the_Fee_dashboards_own_figure()
        {
            var (dto, _, _) = await Run(Fake.Ok(new FeeDashboardDto { TotalOutstanding = 126680.5m }));
            Assert.Equal(126680.5m, dto.FeeOutstandingYear);
            Assert.Equal(100m, dto.FeeOutstandingThisMonth);   // the month's own figure is unchanged
        }

        [Fact]
        public async Task A_failed_year_wide_outstanding_is_null_so_the_card_says_Unavailable_and_nothing_else_breaks()
        {
            var (failed, _, _) = await Run(new InvalidOperationException("boom"));
            Assert.Null(failed.FeeOutstandingYear);
            Assert.Equal(40, failed.TotalStudents);
            var (notReady, _, _) = await Run(null, withFeeReport: false);
            Assert.Null(notReady.FeeOutstandingYear);
        }

        [Fact]
        public async Task Pending_admissions_come_through_and_a_failure_leaves_them_null_without_failing_the_page()
        {
            Assert.Equal(6, (await Run(Fake.Ok(new FeeDashboardDto()))).Dto.PendingAdmissions);
            var (dto, _, _) = await Run(Fake.Ok(new FeeDashboardDto()), pendingFails: true);
            Assert.Null(dto.PendingAdmissions);
            Assert.Equal(40, dto.TotalStudents);
        }
    }

    /// <summary>
    /// The numbers on the School Admin dashboard must agree: pending documents and parent details count the SAME students as "Total students", the Employees card agrees with the employee list's Active filter,
    /// and Pending Admissions counts the open part of the pipeline. Real repository SQL on a SCRATCH schema built from the EF model (set SMSS_ALERT_MODEL_CONN, as for the notice query tests); skipped without it.
    /// </summary>
    public class SchoolAdminDashboardAgreementTests
    {
        private static string Conn => Environment.GetEnvironmentVariable(AlertModelFactAttribute.Variable)! + ";Options=-c session_replication_role=replica";
        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Conn).Options);

        private sealed class Seed : IAsyncDisposable
        {
            public readonly string School = "SC" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
            public long Year, OldYear;
            public int Active, Inactive;
            private readonly NpgsqlConnection _c = new(Conn);
            private int _n;
            public async Task StartAsync()
            {
                await _c.OpenAsync();
                Active = (int)await Status("Active", "general status");
                Inactive = (int)await Status("Inactive", "general status");
                await Exec($"insert into tb_schools(school_id,school_code,school_name,show_on_website,created_at,updated_at,school_status_id) values ('{School}','{School}','Test school',false,now(),now(),{Active})");
                Year = await Insert($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,created_at,updated_at) values ('{School}','2026-27','2026-04-01','2027-03-31',true,now(),now()) returning academic_year_id");
                OldYear = await Insert($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,created_at,updated_at) values ('{School}','2025-26','2025-04-01','2026-03-31',false,now(),now()) returning academic_year_id");
                // one required document type that nobody has handed in, so every student on the roster counts as pending
                await Exec($"insert into tb_document_types(school_id,document_name,document_code,applies_to,is_required,required_from,status_id,created_at,updated_at) values ('{School}','Birth certificate','BC','STUDENT',true,'2000-01-01',{Active},now(),now())");
            }
            public Task<int> Exec(string sql) { using var cmd = new NpgsqlCommand(sql, _c); return cmd.ExecuteNonQueryAsync(); }
            public async Task<object?> Scalar(string sql) { using var cmd = new NpgsqlCommand(sql, _c); var v = await cmd.ExecuteScalarAsync(); return v is DBNull ? null : v is int i ? (long)i : v; }
            public async Task<long> Insert(string sql) => Convert.ToInt64(await Scalar(sql));
            public async Task<long> Status(string name, string type) =>
                await Scalar($"select sid from lut_status where sname='{name}' and stype='{type}' limit 1") is long a ? a : await Insert($"insert into lut_status(sname,stype,isactive) values ('{name}','{type}',true) returning sid");

            /// <summary>A student with ONE enrolment (in <paramref name="year"/>) and ONE primary guardian who has a WhatsApp number but no email.</summary>
            public async Task<string> Student(string tag, long year, bool active = true, bool enrolActive = true, string? outcome = null)
            {
                var id = $"{School[2..8]}{tag}{++_n}";
                await Exec($"insert into tb_students(student_id,school_id,admission_number,first_name,last_name,date_of_birth,admission_type_id,admission_date,status_id,created_at,updated_at) values ('{id}','{School}','A{id}','Kid{tag}','Rao','2015-01-01',1,'2026-04-01',{(active ? Active : Inactive)},now(),now())");
                await Exec($"insert into tb_student_enrollments(school_id,student_id,academic_year_id,class_section_id,enrollment_date,admission_type_id,status_id,outcome,created_at,updated_at) values ('{School}','{id}',{year},1,'2026-04-01',1,{(enrolActive ? Active : Inactive)},{(outcome == null ? "null" : "'" + outcome + "'")},now(),now())");
                var g = await Insert($"insert into tb_guardians(school_id,first_name,last_name,relationship,mobile_number,whatsapp_number,status_id,created_at,updated_at) values ('{School}','Asha{tag}','Rao','Mother','9876543210','9876543210',{Active},now(),now()) returning guardian_id");
                await Exec($"insert into tb_student_guardians(student_id,guardian_id,relationship,is_primary,portal_access,is_emergency_contact,can_pickup_student,created_at,updated_at) values ('{id}',{g},'Mother',true,true,false,true,now(),now())");
                return id;
            }
            public async ValueTask DisposeAsync() => await _c.DisposeAsync();
        }

        private static async Task<(int Total, int Docs, int Parents)> Counts(Seed s, long year)
        {
            await using var db = Ctx();
            var total = await new SchoolAdminDashboardRepository(db).EnrolledStudentsAsync(s.School, s.Active, year, default);
            var docs = await new StudentDocumentRepository(db).CountPendingStudentsInYearAsync(s.School, s.Active, s.Active, year, default);
            var parents = await new GuardianRepository(db).CountIncompletePrimaryInYearAsync(s.School, s.Active, year, default);
            return (total, docs, parents);
        }

        [AlertModelFact]
        public async Task Pending_documents_and_parent_details_count_exactly_the_students_that_Total_students_counts()
        {
            await using var s = new Seed(); await s.StartAsync();
            await s.Student("A", s.Year); await s.Student("B", s.Year); await s.Student("C", s.Year);
            await s.Student("D", s.Year, outcome: "LEFT");                // left this year: not live in the current year
            await s.Student("E", s.Year, active: false);                  // deactivated
            await s.Student("F", s.Year, enrolActive: false);             // enrolment switched off
            await s.Student("G", s.OldYear);                              // enrolled only in the earlier year

            var (total, docs, parents) = await Counts(s, s.Year);
            Assert.Equal(3, total);
            Assert.Equal(total, docs);
            Assert.Equal(total, parents);
        }

        [AlertModelFact]
        public async Task A_year_that_is_not_the_current_one_shows_its_whole_history_in_all_three_counts()
        {
            await using var s = new Seed(); await s.StartAsync();
            await s.Student("A", s.OldYear); await s.Student("B", s.OldYear, outcome: "LEFT");   // a student who left that year is still part of THAT year's history
            await s.Student("C", s.OldYear, active: false);
            await s.Student("D", s.Year);

            var (total, docs, parents) = await Counts(s, s.OldYear);
            Assert.Equal(2, total);
            Assert.Equal(total, docs);
            Assert.Equal(total, parents);
        }

        [AlertModelFact]
        public async Task The_older_whole_school_counts_are_unchanged_for_the_Principal()
        {
            await using var s = new Seed(); await s.StartAsync();
            await s.Student("A", s.Year); await s.Student("B", s.Year); await s.Student("G", s.OldYear);
            await using var db = Ctx();
            Assert.Equal(2, await new StudentDocumentRepository(db).CountPendingStudentsAsync(s.School, s.Active, s.Active, default));
            Assert.Equal(2, await new GuardianRepository(db).CountIncompletePrimaryAsync(s.School, s.Active, default));
        }

        [AlertModelFact]
        public async Task Pending_admissions_are_the_open_part_of_the_pipeline_only_and_never_another_schools()
        {
            await using var s = new Seed(); await s.StartAsync();
            var ids = new Dictionary<string, long>();
            foreach (var n in new[] { "APPLICATION_SUBMITTED", "UNDER_REVIEW", "APPROVED", "ADMITTED", "REJECTED", "CANCELLED" }) ids[n] = await s.Status(n, "ADMISSION_STATUS");
            var n2 = 0;
            async Task App(string school, string status) => await s.Exec($@"insert into tb_admissions(school_id,application_number,academic_year_id,applied_class_id,admission_type_id,applicant_first_name,date_of_birth,guardian_name,guardian_relationship,guardian_mobile_number,application_date,status_id,created_at,updated_at)
                                                                              values ('{school}','APP{s.School}{++n2}',{s.Year},1,1,'Kid','2015-01-01','G','Mother','9876543210','2026-12-01',{ids[status]},now(),now())");
            await App(s.School, "APPLICATION_SUBMITTED"); await App(s.School, "APPLICATION_SUBMITTED"); await App(s.School, "UNDER_REVIEW"); await App(s.School, "APPROVED");
            await App(s.School, "ADMITTED"); await App(s.School, "REJECTED"); await App(s.School, "CANCELLED");
            await App("ELSEWHERE", "APPLICATION_SUBMITTED");

            await using var db = Ctx();
            Assert.Equal(4, await new SchoolAdminDashboardRepository(db).PendingAdmissionsAsync(s.School, default));
        }

        [AlertModelFact]
        public async Task The_Employees_card_total_agrees_with_the_employee_lists_Active_filter()
        {
            await using var s = new Seed(); await s.StartAsync();
            var teacher = await s.Insert($"insert into tb_employee_designations(school_id,designation_name,created_at,updated_at) values ('{s.School}','Teacher',now(),now()) returning designation_id");
            var clerk = await s.Insert($"insert into tb_employee_designations(school_id,designation_name,created_at,updated_at) values ('{s.School}','Clerk',now(),now()) returning designation_id");
            var n = 0;
            async Task Emp(long designation, string type, int status, long employment) => await s.Exec(
                $"insert into tb_employees(employee_id,school_id,designation_id,department_id,employment_status_id,employee_type,first_name,last_name,date_of_birth,mobile_number,address,date_of_joining,status_id,created_at,updated_at) " +
                $"values ('{s.School[2..8]}E{++n}','{s.School}',{designation},1,{employment},'{type}','Emp{n}','Rao','1990-01-01','9876543210','x','2020-01-01',{status},now(),now())");
            await Emp(teacher, "Teaching", s.Active, 1); await Emp(teacher, "Teaching", s.Active, 1); await Emp(clerk, "NonTeaching", s.Active, 1);
            await Emp(clerk, "NonTeaching", s.Active, 2);          // Active row, employment status "Resigned": both counts keep it, because both read the row switch only
            await Emp(teacher, "Teaching", s.Inactive, 1);         // hidden row: in neither

            await using var db = Ctx();
            var card = await new SchoolAdminDashboardRepository(db).EmployeesAsync(s.School, s.Active, default);
            var list = await new EmployeeRepository(db).ListAsync(s.School, null, null, null, null, null, s.Active, 1, 1, default);
            Assert.Equal(4, card.Total);
            Assert.Equal(card.Total, list.Total);
            Assert.Equal(2, card.Teachers);
        }
    }
}
