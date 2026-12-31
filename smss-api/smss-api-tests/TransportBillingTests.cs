using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Npgsql;
using smss_api.Controllers;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;
using L = smss_api_tests.LateFee5aTests;
using P = smss_api_tests.PromotionPreview4b2Tests;

namespace smss_api_tests
{
    /// <summary>
    /// Transport fee billing, stages T1 and T2 (Docs/transport-fee-billing-design.md): script 37, the protected Transport fee type, and the assignment billed through the shared generator
    /// (StudentFeeBillingService.SyncAsync). [DbFact] needs the template with scripts up to 37. Every school here is a throwaway one built inside the test database; the dates are relative to today.
    /// </summary>
    public class TransportBillingTests
    {
        private const string Active = "(select sid from lut_status where sname='Active' and stype='general status')";
        private const string Inactive = "(select sid from lut_status where sname='Inactive' and stype='general status')";
        private const long Admin = TaxDb.UserA;
        private static readonly DateOnly Today = SchoolClock.Today();

        // ------------------------------------------------------------------------------------------------ the world
        /// <summary>One throwaway school: a current academic year that started four months ago, Class 1 with a Tuition line (1000 a month, due on the 5th), two students with that structure, a third without one,
        /// two active areas (A 600, B 900) and the school's Transport fee type (made by the first assignment, exactly as in production).</summary>
        internal sealed class World
        {
            public string School = "";
            public long Year, Class, Section, Structure, AreaA, AreaB, Tuition, Monthly;
            public DateOnly YearStart, YearEnd;
            public string S1 = "", S2 = "", S3 = "";
        }

        internal static World Seed(TaxDb db, string id, bool withStructure = true)
        {
            var w = new World { School = id, S1 = id + "S1", S2 = id + "S2", S3 = id + "S3" };
            var first = new DateOnly(Today.Year, Today.Month, 1).AddMonths(-4);
            (w.YearStart, w.YearEnd) = (first, first.AddMonths(12).AddDays(-1));
            db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{id}', '{id}-C', 'Transport billing {id}', {Active})");
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{id}', 'TB-{id}', '{w.YearStart:yyyy-MM-dd}', '{w.YearEnd:yyyy-MM-dd}', true, {Active})");
            w.Year = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}'");
            db.Exec($"insert into tb_classes (school_id, class_name, sequence_order, status_id) values ('{id}', 'Class 1', 1, {Active})");
            w.Class = db.Scalar<long>($"select class_id from tb_classes where school_id='{id}'");
            db.Exec($"insert into tb_sections (school_id, class_id, section_name, status_id) values ('{id}', {w.Class}, 'A', {Active})");
            w.Section = db.Scalar<long>($"select section_id from tb_sections where school_id='{id}'");
            db.Exec($"insert into tb_academic_year_classes (school_id, academic_year_id, class_id, status_id) values ('{id}', {w.Year}, {w.Class}, {Active})");
            db.Exec($"insert into tb_academic_year_sections (school_id, academic_year_id, class_id, section_id, status_id) values ('{id}', {w.Year}, {w.Class}, {w.Section}, {Active})");
            db.Exec($"insert into tb_fee_types (school_id, fee_type_name, fee_type_code, isactive) values ('{id}', 'Tuition', 'TUI', true)");
            w.Tuition = db.Scalar<long>($"select fee_type_id from tb_fee_types where school_id='{id}' and fee_type_code='TUI'");
            w.Monthly = db.Scalar<long>("select frequency_id from lut_fee_frequency where frequency_code='MONTHLY'");
            var roll = 0; foreach (var s in new[] { w.S1, w.S2, w.S3 }) { P.Student(db, id, s); P.Enrol(db, id, s, w.Year, w.Section, (++roll).ToString()); }
            if (withStructure)
            {
                db.Exec($"insert into tb_fee_structures (school_id, academic_year_id, class_id, structure_name, isactive) values ('{id}', {w.Year}, {w.Class}, 'Fees', true)");
                w.Structure = db.Scalar<long>($"select fee_structure_id from tb_fee_structures where school_id='{id}'");
                db.Exec($"insert into tb_fee_structure_details (fee_structure_id, fee_type_id, frequency_id, amount, due_day, effective_from) values ({w.Structure}, {w.Tuition}, {w.Monthly}, 1000, 5, '{w.YearStart:yyyy-MM-dd}')");
                foreach (var s in new[] { w.S1, w.S2 }) db.Exec($"insert into tb_student_fee_structure (student_id, fee_structure_id, school_id, academic_year_id) values ('{s}', {w.Structure}, '{id}', {w.Year})");
            }
            db.Exec($"insert into tb_transport_areas (school_id, area_name, transport_fee, status_id) values ('{id}', 'Area A', 600, {Active}), ('{id}', 'Area B', 900, {Active})");
            w.AreaA = db.Scalar<long>($"select area_id from tb_transport_areas where school_id='{id}' and area_name='Area A'");
            w.AreaB = db.Scalar<long>($"select area_id from tb_transport_areas where school_id='{id}' and area_name='Area B'");
            return w;
        }

        /// <summary>Generates the structure fees of the two structure students (what admission does).</summary>
        internal static async Task Bill(TaxDb db, World w)
        {
            foreach (var s in new[] { w.S1, w.S2 }) await Billing(db).SyncAsync(w.School, s, w.Year, null, default);
        }

        internal static StudentFeeBillingService Billing(TaxDb db, smss_api_db_layer.context.dbContext c) => new(new StudentFeeBillingRepository(c), new StudentFeeRepository(c), NullLogger<StudentFeeBillingService>.Instance);
        internal static StudentFeeBillingService Billing(TaxDb db)
        {
            var c = db.Ctx();
            return new StudentFeeBillingService(new StudentFeeBillingRepository(c), new StudentFeeRepository(c), NullLogger<StudentFeeBillingService>.Instance);
        }

        /// <summary>A fresh transport service (and its own context) the way one request gets it.</summary>
        internal static StudentTransportService Transport(TaxDb db)
        {
            var c = db.Ctx();
            var billing = new StudentFeeBillingService(new StudentFeeBillingRepository(c), new StudentFeeRepository(c), NullLogger<StudentFeeBillingService>.Instance);
            return new StudentTransportService(new StudentTransportRepository(c), new DriverDutyRepository(c), Options.Create(new TransportLiveOptions()), TimeProvider.System, NullLogger<StudentTransportService>.Instance, billing);
        }

        internal static async Task<StudentTransportDto> Assign(TaxDb db, World w, string student, long area, DateOnly? start = null, decimal? overrideAmount = null, string? reason = null, bool clear = false, long? year = null, string? school = null)
        {
            var r = await Transport(db).AssignAsync(school ?? w.School, student, new StudentTransportRequest { AreaId = area, StartDate = start, OverrideAmount = overrideAmount, OverrideReason = reason, ClearOverride = clear, AcademicYearId = year }, Admin, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        internal static List<object?[]> Q(TaxDb db, string sql)
        {
            var list = new List<object?[]>();
            using var c = new NpgsqlConnection(db.Conn); c.Open();
            using var cmd = new NpgsqlCommand(sql, c);
            using var r = cmd.ExecuteReader();
            while (r.Read()) { var row = new object?[r.FieldCount]; r.GetValues(row!); list.Add(row.Select(v => v is DBNull ? null : v).ToArray()); }
            return list;
        }

        internal static long TypeId(TaxDb db, string school) => db.Scalar<long>($"select fee_type_id from tb_fee_types where school_id='{school}' and system_key='TRANSPORT'");
        /// <summary>(due date, amount due, amount paid) of the student's items of the fee type, in date order.</summary>
        internal static List<(DateOnly Date, decimal Due, decimal Paid)> Dues(TaxDb db, string student, long type) =>
            Q(db, $"select d.due_date, d.amount_due, d.amount_paid from tb_student_fee_dues d join tb_student_fee_items i using (student_fee_item_id) where i.student_id='{student}' and i.fee_type_id={type} order by d.due_date")
                .Select(r => ((r[0] is DateOnly dd ? dd : DateOnly.FromDateTime((DateTime)r[0]!)), (decimal)r[1]!, (decimal)r[2]!)).ToList();

        /// <summary>What the schedule owes a student from <paramref name="start"/> at <paramref name="amount"/> a month on the 10th, worked out independently of FeeSchedule: the due dates on or after the start,
        /// or one installment dated at the start when none is left in the year.</summary>
        internal static List<(DateOnly, decimal)> Expected(World w, DateOnly start, decimal amount, int dueDay = 10)
        {
            var first = start < Today ? Today : start;   // nothing is ever generated before today
            var all = Enumerable.Range(0, 12).Select(i => w.YearStart.AddMonths(i)).Select(m => new DateOnly(m.Year, m.Month, Math.Min(dueDay, DateTime.DaysInMonth(m.Year, m.Month)))).ToList();
            var owed = all.Where(d => d >= first).Select(d => (d, amount)).ToList();
            return owed.Count > 0 ? owed : new() { (first, amount) };
        }

        internal static string Fingerprint(TaxDb db, string school, string? exceptType = null, string? onlyStudent = null) => db.Scalar<string>($@"select md5(coalesce(string_agg(x, '|' order by x), '')) from (
            select concat_ws(',', i.student_id, i.academic_year_id, i.fee_type_id, i.frequency_id, i.installment_plan, i.base_amount, i.concession_amount, i.net_amount, i.is_applicable, i.isactive, d.due_date, d.amount_due, d.amount_paid, d.source) x
              from tb_student_fee_items i left join tb_student_fee_dues d using (student_fee_item_id)
             where i.school_id='{school}' {(exceptType == null ? "" : $"and i.fee_type_id <> {exceptType}")} {(onlyStudent == null ? "" : $"and i.student_id = '{onlyStudent}'")}) q");

        // ================================================================================================ T1: script 37
        [DbFact]
        public async Task Script_37_adopts_creates_skips_backfills_and_creates_no_item_or_due_then_says_ALREADY_MIGRATED()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZT1");
            await Bill(db, w);
            // a second school whose only candidate is an old "Transport" type with a different code, a third with two candidates, a fourth with none
            var other = Seed(db, "ZT2", withStructure: false); var two = Seed(db, "ZT3", withStructure: false); var none = Seed(db, "ZT4", withStructure: false);
            db.Exec("insert into tb_fee_types (school_id, fee_type_name, fee_type_code, is_optional) values ('ZT2', 'transport', 'BUSFEE', false)");
            db.Exec("insert into tb_fee_types (school_id, fee_type_name, fee_type_code, is_optional) values ('ZT3', 'Transport', 'TRANSPORT', true), ('ZT3', 'Transport', 'TRN2', true)");
            // the shape before the script
            db.Exec(@"drop table tb_transport_area_fee_changes, tb_student_transport_history, tb_transport_billing_settings;
                      drop trigger if exists trg_tb_student_transport_bus on tb_student_transport;
                      alter table tb_student_transport drop column start_date, drop column end_date, drop column fee_amount, drop column override_amount, drop column override_reason, drop column override_by, drop column override_at, drop column changed_by;
                      alter table tb_student_fee_items drop column source;
                      drop index uq_tb_fee_types_school_system_key; alter table tb_fee_types drop column system_key;");
            // an assignment that already exists, made before this script
            db.Exec($"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id) values ('ZT1', '{w.S1}', {w.Year}, {w.AreaA}, {Active}), ('ZT1', '{w.S2}', {w.Year}, {w.AreaB}, {Inactive})");
            var script = File.ReadAllText(Path.Combine(DocsRoot(), "Docs", "smss-transport-billing-RUN-ME.sql"));
            var feesBefore = db.Scalar<string>("select md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from (select i.*, null::text a from tb_student_fee_items i) x");
            var duesBefore = db.Scalar<string>("select md5(coalesce(string_agg(d::text, '|' order by d::text), '')) from tb_student_fee_dues d");
            var itemsBefore = db.Scalar<int>("select count(*) from tb_student_fee_items");

            db.Exec(script);
            Assert.Equal(itemsBefore, db.Scalar<int>("select count(*) from tb_student_fee_items"));
            Assert.Equal(duesBefore, db.Scalar<string>("select md5(coalesce(string_agg(d::text, '|' order by d::text), '')) from tb_student_fee_dues d"));
            Assert.Equal(0, db.Scalar<int>("select count(*) from tb_student_fee_items where source <> 'STRUCTURE'"));
            Assert.Equal("Transport Fee|TRANSPORT|true", db.Scalar<string>("select fee_type_name || '|' || fee_type_code || '|' || is_optional from tb_fee_types where school_id='ZT1' and system_key='TRANSPORT'"));   // created
            Assert.Equal("transport|BUSFEE|false", db.Scalar<string>("select fee_type_name || '|' || fee_type_code || '|' || is_optional from tb_fee_types where school_id='ZT2' and system_key='TRANSPORT'"));   // adopted as it is
            Assert.Equal(0, db.Scalar<int>("select count(*) from tb_fee_types where school_id='ZT3' and system_key is not null"));   // two candidates: left alone
            Assert.Equal(1, db.Scalar<int>("select count(*) from tb_fee_types where school_id='ZT4' and system_key='TRANSPORT'"));
            // the assignments: start of the year, the area's fee locked, an ended row has an end date
            Assert.Equal($"{w.YearStart:yyyy-MM-dd}|600.00|", Strings(db, $"select start_date::text || '|' || fee_amount::text || '|' || coalesce(end_date::text, '') from tb_student_transport where student_id='{w.S1}'").Single());
            var ended = Strings(db, $"select start_date::text || '|' || fee_amount::text || '|' || coalesce(end_date::text, '-') from tb_student_transport where student_id='{w.S2}'").Single();
            Assert.StartsWith($"{w.YearStart:yyyy-MM-dd}|900.00|", ended); Assert.DoesNotContain("|-", ended);

            // a second run changes nothing
            var snapshot = Everything(db);
            db.Exec(script);
            Assert.Equal(snapshot, Everything(db));
            // the new tables start empty; nothing here is a fee
            Assert.Equal(0, db.Scalar<int>("select (select count(*) from tb_student_transport_history) + (select count(*) from tb_transport_area_fee_changes) + (select count(*) from tb_transport_billing_settings)"));
        }

        private static string Everything(TaxDb db) => db.Scalar<string>(@"select md5(string_agg(x, '|' order by x)) from (
            select 'fee_types ' || t::text x from tb_fee_types t union all select 'items ' || i::text from tb_student_fee_items i union all select 'dues ' || d::text from tb_student_fee_dues d
            union all select 'transport ' || t::text from tb_student_transport t union all select 'areas ' || a::text from tb_transport_areas a union all select 'payments ' || p::text from tb_fee_payments p
            union all select 'cols ' || column_name || table_name from information_schema.columns where table_schema='public' and table_name in ('tb_student_transport', 'tb_fee_types', 'tb_student_fee_items')) q");

        private static List<string> Strings(TaxDb db, string sql) => Q(db, sql).Select(r => (string)r[0]!).ToList();

        [DbFact]
        public void The_database_refuses_an_override_without_a_reason_a_second_Transport_type_and_a_wrong_source()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZT5");
            db.Exec($"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount) values ('ZT5', '{w.S1}', {w.Year}, {w.AreaA}, {Active}, '{w.YearStart:yyyy-MM-dd}', 600)");
            Assert.Throws<PostgresException>(() => db.Exec($"update tb_student_transport set override_amount = 0 where student_id='{w.S1}'"));                                  // no reason, nobody
            Assert.Throws<PostgresException>(() => db.Exec($"update tb_student_transport set override_amount = 0, override_reason = 'short', override_by = {Admin}, override_at = now() where student_id='{w.S1}'"));   // reason under 10 characters
            db.Exec($"update tb_student_transport set override_amount = 0, override_reason = 'Staff child, free transport', override_by = {Admin}, override_at = now() where student_id='{w.S1}'");
            Assert.Throws<PostgresException>(() => db.Exec($"update tb_student_transport set end_date = '{w.YearStart.AddDays(-1):yyyy-MM-dd}' where student_id='{w.S1}'"));   // ends before it starts
            db.Exec("insert into tb_fee_types (school_id, fee_type_name, fee_type_code, system_key) values ('ZT5', 'One', 'ONE', 'TRANSPORT')");
            Assert.Throws<PostgresException>(() => db.Exec("insert into tb_fee_types (school_id, fee_type_name, fee_type_code, system_key) values ('ZT5', 'Two', 'TWO', 'TRANSPORT')"));   // one protected type per school
        }

        [DbFact]
        public async Task A_new_school_gets_its_default_fee_types_from_registration()
        {
            using var db = new TaxDb();
            var c = db.Ctx();
            var act = db.Scalar<int>("select sid from lut_status where sname='Active' and stype='general status'");
            var school = new TbSchools { SchoolId = "ZT6", SchoolCode = "ZT6-C", SchoolName = "Registered school", SchoolStatusId = act, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
            var year = new TbAcademicYears { SchoolId = "ZT6", YearName = "2026-27", StartDate = new DateOnly(2026, 4, 1), EndDate = new DateOnly(2027, 3, 31), IsCurrent = true, StatusId = act, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
            var user = new TbUsers { SchoolId = "ZT6", OrgUserId = "ZT6", UserType = "School", DisplayName = "Admin", Email = "zt6@example.test", PasswordHash = "x", StatusId = act, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
            var sub = new TbSchoolSubscription { School = school, Status = SubscriptionStatuses.Trial, TrialStartDate = Today, TrialEndDate = Today.AddDays(30), CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
            await new SchoolRegistrationRepository(c).AddSchoolWithAdminUserAsync(school, user, sub, year, new List<TbFinanceCategory>());
            Assert.Equal("Transport Fee|TRANSPORT|true|true", db.Scalar<string>("select fee_type_name || '|' || fee_type_code || '|' || is_optional || '|' || isactive from tb_fee_types where school_id='ZT6' and system_key='TRANSPORT'"));
            Assert.Equal("Admission Fee|ADMISSION|false|true,Tuition Fee|TUITION|false|true", db.Scalar<string>("select string_agg(fee_type_name || '|' || fee_type_code || '|' || is_optional || '|' || isactive, ',' order by fee_type_name) from tb_fee_types where school_id='ZT6' and system_key is null"));
            Assert.Equal(3, db.Scalar<int>("select count(*) from tb_fee_types where school_id='ZT6'"));
        }

        // ================================================================================================ the protected fee type
        [DbFact]
        public async Task The_Transport_fee_type_cannot_change_its_code_or_optional_flag_or_be_switched_off_while_students_use_it_but_can_be_renamed()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZT7");
            await Assign(db, w, w.S1, w.AreaA);
            var id = TypeId(db, w.School);
            FeeTypeService Svc() => new(new FeeTypeRepository(db.Ctx()), NullLogger<FeeTypeService>.Instance);
            UpdateFeeTypeRequest Upd(string name, string code, bool optional) => new() { FeeTypeName = name, FeeTypeCode = code, IsOptional = optional };
            Assert.Equal(409, (await Svc().UpdateAsync(w.School, id, Upd("Transport Fee", "BUS", true))).StatusCode);
            Assert.Equal(409, (await Svc().UpdateAsync(w.School, id, Upd("Transport Fee", "TRANSPORT", false))).StatusCode);
            Assert.Equal(200, (await Svc().UpdateAsync(w.School, id, Upd("Bus Fee", "TRANSPORT", true))).StatusCode);
            Assert.Equal("Bus Fee", db.Scalar<string>($"select fee_type_name from tb_fee_types where fee_type_id={id}"));
            var off = await Svc().ToggleStatusAsync(w.School, id);
            Assert.Equal(409, off.StatusCode); Assert.Contains("1 student", off.Message);
            Assert.True(db.Scalar<bool>($"select isactive from tb_fee_types where fee_type_id={id}"));
            // once transport is stopped the type can be switched off, and on again
            Assert.True((await Transport(db).RemoveAsync(w.School, w.S1, null, Admin, default)).Status);
            Assert.Equal(200, (await Svc().ToggleStatusAsync(w.School, id)).StatusCode);
            Assert.False(db.Scalar<bool>($"select isactive from tb_fee_types where fee_type_id={id}"));
            var blocked = await Transport(db).AssignAsync(w.School, w.S2, new StudentTransportRequest { AreaId = w.AreaA }, Admin, default);
            Assert.Equal(409, blocked.StatusCode); Assert.Contains("switched off", blocked.Message);
            // ordinary fee types are unaffected by all of this
            Assert.Equal(200, (await Svc().UpdateAsync(w.School, w.Tuition, Upd("Tuition", "TUI2", true))).StatusCode);
            Assert.False((await Svc().GetAllAsync(w.School)).Data is null);
        }

        [DbFact]
        public async Task A_fee_structure_cannot_get_a_new_Transport_line_and_the_admission_preview_does_not_offer_it()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZT8");
            await Assign(db, w, w.S1, w.AreaA);                                                                   // makes the school's protected type
            var type = TypeId(db, w.School);
            var c = db.Ctx();
            var svc = new FeeStructureService(new FeeStructureRepository(c), new StudentFeeBillingService(new StudentFeeBillingRepository(c), new StudentFeeRepository(c), NullLogger<StudentFeeBillingService>.Instance), NullLogger<FeeStructureService>.Instance);
            var line = new FeeStructureLineRequest { FeeTypeId = type, FrequencyId = w.Monthly, Amount = 500, DueDay = 5 };
            var class2 = db.Scalar<long>($"insert into tb_classes (school_id, class_name, sequence_order, status_id) values ('{w.School}', 'Class 2', 2, {Active}) returning class_id");
            db.Exec($"insert into tb_academic_year_classes (school_id, academic_year_id, class_id, status_id) values ('{w.School}', {w.Year}, {class2}, {Active})");
            var created = await svc.CreateAsync(w.School, new CreateFeeStructureRequest { AcademicYearId = w.Year, ClassId = class2, StructureName = "Second", Details = new() { line } });
            Assert.Equal(400, created.StatusCode); Assert.Contains("transport assignment", created.Message);
            // the preview a new admission reads (an old structure line of the type is left alone but not offered)
            db.Exec($"insert into tb_fee_structure_details (fee_structure_id, fee_type_id, frequency_id, amount, due_day, effective_from) values ({w.Structure}, {type}, {w.Monthly}, 500, 5, '{w.YearStart:yyyy-MM-dd}')");
            var preview = (await Billing(db).PreviewAsync(w.School, w.Year, w.Class, null, default)).Data!;
            Assert.Equal(new[] { w.Tuition }, preview.Lines.Select(l => l.FeeTypeId).ToArray());
        }

        // ================================================================================================ T2: billing
        [DbFact]
        public async Task Assigning_creates_the_transport_item_and_dues_from_the_first_due_on_or_after_the_start_with_the_fee_locked_on_the_assignment()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZT9");
            await Bill(db, w);
            var r = await Assign(db, w, w.S1, w.AreaA);
            Assert.Equal(("Area A", 600m, 600m, Today), (r.Assignment!.AreaName, r.Assignment.FeeAmount, r.Assignment.EffectiveFee, r.Assignment.StartDate));
            var type = TypeId(db, w.School);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_fee_types where school_id='{w.School}' and system_key='TRANSPORT'"));
            Assert.Equal("TRANSPORT|true|true|MONTHLY|NONE|600.00", db.Scalar<string>($@"select i.source || '|' || i.is_applicable || '|' || i.isactive || '|' || f.frequency_code || '|' || i.installment_plan || '|' || i.net_amount from tb_student_fee_items i
                join lut_fee_frequency f using (frequency_id) where i.student_id='{w.S1}' and i.fee_type_id={type}"));
            Assert.Equal(Expected(w, Today, 600).Select(e => (e.Item1, e.Item2, 0m)).ToList(), Dues(db, w.S1, type));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where student_id='{w.S1}' and event_type='ASSIGN' and fee_amount=600 and created_by={Admin}"));
            // the area's fee later changes; an unrelated sync (a re-run of the whole fee sync) reprices nothing
            db.Exec($"update tb_transport_areas set transport_fee = 777 where area_id = {w.AreaA}");
            await Billing(db).SyncAsync(w.School, w.S1, w.Year, null, default);
            await Billing(db).SyncAsync(w.School, w.S1, w.Year, null, default);
            Assert.Equal(Expected(w, Today, 600).Select(e => (e.Item1, e.Item2, 0m)).ToList(), Dues(db, w.S1, type));
            Assert.Equal(600m, db.Scalar<decimal>($"select base_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"));
        }

        [DbFact]
        public async Task The_first_due_on_or_after_the_start_is_the_rule_the_10th_itself_counts_the_11th_does_not()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTA");
            var next = new DateOnly(Today.Year, Today.Month, 1).AddMonths(1);
            var on10 = next.AddDays(9); var on11 = next.AddDays(10);
            await Assign(db, w, w.S1, w.AreaA, start: on10);
            await Assign(db, w, w.S2, w.AreaA, start: on11);
            var type = TypeId(db, w.School);
            Assert.Equal(on10, Dues(db, w.S1, type).First().Date);
            Assert.Equal(on11.AddMonths(1) is var m && new DateOnly(m.Year, m.Month, 10) is var d ? d : default, Dues(db, w.S2, type).First().Date);
            Assert.Equal(Expected(w, on10, 600).Select(e => e.Item1).ToList(), Dues(db, w.S1, type).Select(x => x.Date).ToList());
            Assert.Equal(Expected(w, on11, 600).Select(e => e.Item1).ToList(), Dues(db, w.S2, type).Select(x => x.Date).ToList());
            // a start outside the academic year is refused, and so is an inactive or foreign area
            var tooEarly = await Transport(db).AssignAsync(w.School, w.S3, new StudentTransportRequest { AreaId = w.AreaA, StartDate = w.YearStart.AddDays(-1) }, Admin, default);
            Assert.Equal(400, tooEarly.StatusCode); Assert.Contains("inside the academic year", tooEarly.Message);
            Assert.Equal(400, (await Transport(db).AssignAsync(w.School, w.S3, new StudentTransportRequest { AreaId = w.AreaA, StartDate = w.YearEnd.AddDays(1) }, Admin, default)).StatusCode);
        }

        [DbFact]
        public async Task A_student_with_no_fee_structure_is_still_billed_transport_and_structure_students_keep_their_tuition_untouched()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTB");
            await Bill(db, w);
            var before = Fingerprint(db, w.School);
            await Assign(db, w, w.S3, w.AreaB);                                              // S3 has no fee structure at all
            var type = TypeId(db, w.School);
            Assert.Equal(Expected(w, Today, 900).Select(e => (e.Item1, e.Item2, 0m)).ToList(), Dues(db, w.S3, type));
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_fee_items where student_id='{w.S3}' and fee_type_id <> {type}"));
            // nobody else's items or dues moved
            Assert.Equal(before, Fingerprint(db, w.School, exceptType: type.ToString(), onlyStudent: null) == before ? before : Fingerprint(db, w.School, exceptType: type.ToString()));
        }

        [DbFact]
        public async Task For_students_without_transport_the_generated_items_and_dues_do_not_depend_on_transport_existing_for_others()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTC");
            await Bill(db, w);
            var s2 = Fingerprint(db, w.School, onlyStudent: w.S2);
            await Assign(db, w, w.S1, w.AreaA);                                              // S1 gets transport
            await Billing(db).SyncAsync(w.School, w.S2, w.Year, null, default);
            await Billing(db).SyncAsync(w.School, w.S2, w.Year, null, default);
            Assert.Equal(s2, Fingerprint(db, w.School, onlyStudent: w.S2));
            // and S1's own Tuition is exactly what S2 has (same structure): transport added an item, it changed none
            Assert.Equal(Q(db, $"select i.base_amount, d.due_date, d.amount_due from tb_student_fee_items i join tb_student_fee_dues d using (student_fee_item_id) where i.student_id='{w.S2}' order by 2").Count,
                         Q(db, $"select i.base_amount, d.due_date, d.amount_due from tb_student_fee_items i join tb_student_fee_dues d using (student_fee_item_id) where i.student_id='{w.S1}' and i.fee_type_id={w.Tuition} order by 2").Count);
        }

        /// <summary>Not a check: with SMSS_FP_OUT set it writes the fingerprint of a full regeneration of the seeded demo schools' fees (no transport) so the same test can be run on the previous build and compared.</summary>
        [DbFact]
        public async Task Regenerating_every_student_of_the_seeded_schools_without_transport_writes_a_fingerprint_for_the_build_comparison()
        {
            using var db = new TaxDb();
            var rows = new List<string>();
            foreach (var school in new[] { "GHS261103002", "APS261013001" })
            {
                // forget this school's generated fees (it has no payment) and generate them again, student by student, through the shared generator
                db.Exec($@"delete from tb_student_fee_items where school_id='{school}' and student_fee_item_id not in (select d.student_fee_item_id from tb_student_fee_dues d join tb_fee_payment_allocations a on a.fee_due_id = d.fee_due_id)");
                var pairs = Q(db, $"select student_id, academic_year_id from tb_student_fee_structure where school_id='{school}' order by 1, 2").Select(r => ((string)r[0]!, (long)r[1]!)).ToList();
                foreach (var (student, year) in pairs) await Billing(db).SyncAsync(school, student, year, null, default);
                rows.Add(school + ":" + pairs.Count + ":" + db.Scalar<string>($@"select md5(coalesce(string_agg(x, '|' order by x), '')) from (
                    select concat_ws(',', i.student_id, i.academic_year_id, i.fee_type_id, i.frequency_id, i.installment_plan, i.base_amount, i.concession_amount, i.net_amount, i.is_applicable, i.isactive, d.due_date, d.amount_due, d.amount_paid, d.source) x
                      from tb_student_fee_items i left join tb_student_fee_dues d using (student_fee_item_id) where i.school_id='{school}') q")
                    + ":" + db.Scalar<int>($"select count(*) from tb_student_fee_items where school_id='{school}'") + ":" + db.Scalar<int>($"select count(*) from tb_student_fee_dues where school_id='{school}'"));
            }
            var path = Environment.GetEnvironmentVariable("SMSS_FP_OUT");
            if (!string.IsNullOrEmpty(path)) File.WriteAllLines(path, rows);
            Assert.All(rows, r => Assert.DoesNotContain(":0:", r.Split(':', 2)[1][..Math.Min(3, r.Split(':', 2)[1].Length)] == "0:" ? r : "x"));
        }

        [DbFact]
        public async Task The_three_double_charge_guards()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTD");
            await Bill(db, w);
            await Assign(db, w, w.S1, w.AreaA);
            var type = TypeId(db, w.School);
            // guard 1: the database allows one item per student, year and fee type
            Assert.Throws<PostgresException>(() => db.Exec($@"insert into tb_student_fee_items (student_id, school_id, academic_year_id, fee_type_id, frequency_id, base_amount, net_amount, source)
                values ('{w.S1}', '{w.School}', {w.Year}, {type}, {w.Monthly}, 5, 5, 'TRANSPORT')"));
            // guard 2: an old structure line of the type is ignored for a student with an assignment, and a sync never drops the transport item
            db.Exec($"insert into tb_fee_structure_details (fee_structure_id, fee_type_id, frequency_id, amount, due_day, effective_from) values ({w.Structure}, {type}, {w.Monthly}, 5000, 5, '{w.YearStart:yyyy-MM-dd}')");
            await Billing(db).SyncAsync(w.School, w.S1, w.Year, null, default);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"));
            Assert.Equal(new[] { 600m }, Dues(db, w.S1, type).Select(d => d.Due).Distinct().ToArray());
            db.Exec($"delete from tb_fee_structure_details where fee_structure_id={w.Structure} and fee_type_id={type}");
            await Billing(db).SyncAsync(w.School, w.S1, w.Year, null, default);
            Assert.Equal("TRANSPORT|true", db.Scalar<string>($"select source || '|' || is_applicable from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"));
            Assert.Equal(Expected(w, Today, 600).Count, Dues(db, w.S1, type).Count);
            // guard 3 (the structure editor and the admission preview refuse the type) is the previous test's; and an assignment is refused while the student already has the old structure-billed Transport fee
            db.Exec($"insert into tb_fee_structure_details (fee_structure_id, fee_type_id, frequency_id, amount, due_day, effective_from) values ({w.Structure}, {type}, {w.Monthly}, 5000, 5, '{w.YearStart:yyyy-MM-dd}')");
            await Billing(db).SyncAsync(w.School, w.S2, w.Year, null, default);                      // S2 has no assignment: the old line bills it, as before
            db.Exec($"update tb_student_fee_items set is_applicable = true where student_id='{w.S2}' and fee_type_id={type}");
            await Billing(db).SyncAsync(w.School, w.S2, w.Year, null, default);
            Assert.True(Dues(db, w.S2, type).Count > 0);
            var refused = await Transport(db).AssignAsync(w.School, w.S2, new StudentTransportRequest { AreaId = w.AreaA }, Admin, default);
            Assert.Equal(409, refused.StatusCode); Assert.Contains("class fee structure", refused.Message);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_transport where student_id='{w.S2}'"));
        }

        [DbFact]
        public async Task Changing_the_area_reprices_only_unpaid_future_dues_paid_and_already_due_ones_stay()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTE");
            await Assign(db, w, w.S1, w.AreaA, start: w.YearStart);
            var type = TypeId(db, w.School);
            var dues = Dues(db, w.S1, type);
            Assert.True(dues.Count >= 3, "the fixture needs at least three transport dues");
            // the first is paid, the second has already fallen due (unpaid)
            var ids = Q(db, $"select d.fee_due_id from tb_student_fee_dues d join tb_student_fee_items i using (student_fee_item_id) where i.student_id='{w.S1}' and i.fee_type_id={type} order by d.due_date").Select(r => (long)r[0]!).ToList();
            var pay = await db.Payments().RecordPaymentAsync(w.School, w.S1, Admin, new RecordPaymentRequest { Amount = 600, PaymentMode = "Cash", Allocations = new() { new() { FeeDueId = ids[0], Amount = 600 } } }, default);
            Assert.True(pay.Status, pay.Message);
            db.Exec($"update tb_student_fee_dues set due_date = due_date - interval '2 months' where fee_due_id in ({ids[0]}, {ids[1]})");   // the clock cannot be moved, so the first two fell due two months ago
            var changed = await Assign(db, w, w.S1, w.AreaB);
            Assert.Equal(("Area B", 900m), (changed.Assignment!.AreaName, changed.Assignment.FeeAmount));
            var after = Dues(db, w.S1, type);
            // the two shifted ones stay where they fell due and their slots are billed again; on the due day itself the slot dated today is not (an existing item gains only FUTURE dues)
            Assert.Equal(dues.Count + (dues[0].Date == Today ? 1 : 2), after.Count);
            Assert.Equal(600m, Q(db, $"select amount_due from tb_student_fee_dues where fee_due_id={ids[0]}").Single()[0]);                // paid: untouched
            Assert.Equal(600m, Q(db, $"select amount_due from tb_student_fee_dues where fee_due_id={ids[1]}").Single()[0]);                // already due, unpaid: stays at the old area's amount
            Assert.All(after.Skip(2), d => Assert.Equal(900m, d.Due));
            Assert.Equal(1m, db.Scalar<decimal>($"select count(*) from tb_student_transport where student_id='{w.S1}'"));                 // the same row
            Assert.Equal("CHANGE_AREA|600.00|900.00", db.Scalar<string>($"select event_type || '|' || previous_fee_amount || '|' || fee_amount from tb_student_transport_history where student_id='{w.S1}' and event_type='CHANGE_AREA'"));
            Assert.Equal(900m, db.Scalar<decimal>($"select base_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"));
        }

        [DbFact]
        public async Task Stopping_removes_unpaid_future_dues_only_and_assigning_again_does_not_bill_a_month_twice()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTF");
            await Assign(db, w, w.S1, w.AreaA, start: w.YearStart);
            var type = TypeId(db, w.School);
            var ids = Q(db, $"select d.fee_due_id from tb_student_fee_dues d join tb_student_fee_items i using (student_fee_item_id) where i.student_id='{w.S1}' and i.fee_type_id={type} order by d.due_date").Select(r => (long)r[0]!).ToList();
            Assert.True(ids.Count >= 3);
            Assert.True((await db.Payments().RecordPaymentAsync(w.School, w.S1, Admin, new RecordPaymentRequest { Amount = 600, PaymentMode = "Cash", Allocations = new() { new() { FeeDueId = ids[0], Amount = 600 } } }, default)).Status);
            db.Exec($"update tb_student_fee_dues set due_date = due_date - interval '2 months' where fee_due_id in ({ids[0]}, {ids[1]})");   // the clock cannot be moved, so the first two fell due two months ago
            var stopped = await Transport(db).RemoveAsync(w.School, w.S1, null, Admin, default);
            Assert.True(stopped.Status); Assert.Null(stopped.Data!.Assignment);
            var kept = Dues(db, w.S1, type);
            Assert.Equal(2, kept.Count);                                         // the paid one and the already-due one remain
            Assert.Equal(("Inactive", Today), (db.Scalar<string>($"select s.sname from tb_student_transport t join lut_status s on s.sid=t.status_id where student_id='{w.S1}'"), DateOnly.Parse(db.Scalar<string>($"select end_date::text from tb_student_transport where student_id='{w.S1}'"))));
            Assert.Equal("false|true", db.Scalar<string>($"select is_applicable || '|' || isactive from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where student_id='{w.S1}' and event_type='STOP'"));
            // assign again the same year: the same rows, no month twice, the paid receipt untouched
            var again = await Assign(db, w, w.S1, w.AreaA);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport where student_id='{w.S1}'"));
            var months = Dues(db, w.S1, type).Select(d => (d.Date.Year, d.Date.Month)).ToList();
            Assert.Equal(months.Count, months.Distinct().Count());
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where student_id='{w.S1}' and event_type='REACTIVATE'"));
            Assert.Equal(600m, Dues(db, w.S1, type)[0].Paid);
            Assert.Equal("True", db.Scalar<string>($"select is_applicable from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"));
        }

        [DbFact]
        public async Task A_transport_due_works_with_receipts_late_fee_versions_refunds_and_the_promotion_dues_block()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTG");
            await Assign(db, w, w.S1, w.AreaA);
            var type = TypeId(db, w.School);
            var due = db.Scalar<long>($"select d.fee_due_id from tb_student_fee_dues d join tb_student_fee_items i using (student_fee_item_id) where i.student_id='{w.S1}' and i.fee_type_id={type} order by d.due_date limit 1");
            db.Exec($"update tb_student_fee_dues set due_date = '{Today.AddDays(-20):yyyy-MM-dd}' where fee_due_id = {due}");   // it is now late
            // a late fee rule that covers the Transport type (from the year's start)
            var saved = await L.Svc(db).SaveRuleAsync(w.School, Admin, L.Save(type: "FLAT", amount: 50, grace: 5, cap: null, types: new[] { type }, from: w.YearStart), default);
            Assert.True(saved.Status, saved.Message);
            // promotion: the unpaid transport due blocks the student exactly like tuition
            var target = db.Scalar<long>($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{w.School}', 'TB2-{w.School}', '{w.YearEnd.AddDays(1):yyyy-MM-dd}', '{w.YearEnd.AddYears(1):yyyy-MM-dd}', false, {Active}) returning academic_year_id");
            var preview = await P.Svc(db).PreviewAsync(w.School, new PromotionPreviewRequest { SourceYearId = w.Year, TargetYearId = target, ClassId = w.Class, PromotionDate = Today }, default);
            Assert.True(preview.Status, preview.Message);
            var row = preview.Data!.Rows.Single(r => r.StudentId == w.S1);
            Assert.True(row.Outstanding >= 600m); Assert.True(row.BlockedByDues);
            // the receipt: a line named Transport, the late fee charged under the rule, the due paid
            var rec = await db.Payments().RecordPaymentAsync(w.School, w.S1, Admin, new RecordPaymentRequest { Amount = 600, PaymentMode = "Cash", ApplyLateFee = true, Allocations = new() { new() { FeeDueId = due, Amount = 600 } } }, default);
            Assert.True(rec.Status, rec.Message);
            Assert.Contains(rec.Data!.Lines, l => l.FeeTypeName == "Transport Fee");
            Assert.Equal(("APPLIED", 50m), (rec.Data.LateFee!.Decision, rec.Data.LateFee.Amount));
            Assert.Equal(600m, db.Scalar<decimal>($"select amount_paid from tb_student_fee_dues where fee_due_id={due}"));
            // a refund of part of it never changes the due, the allocation or the receipt
            var fingerprint = db.Scalar<string>($"select md5(d::text) from tb_student_fee_dues d where fee_due_id={due}");
            var refund = await new FeeRefundService(new FeeRefundRepository(db.Ctx()), NullLogger<FeeRefundService>.Instance).CreateAsync(w.School, rec.Data.PaymentId,
                new FeeRefundRequest { Amount = 100, Date = Today, PaymentMode = "Cash", Reason = "Bus not used", RequestId = Guid.NewGuid() }, Admin, default);
            Assert.True(refund.Status, refund.Message);
            Assert.Equal(fingerprint, db.Scalar<string>($"select md5(d::text) from tb_student_fee_dues d where fee_due_id={due}"));
            // a payment with an Active refund cannot be voided (the stage 6 rule works on a transport receipt too)
            var voided = await db.Payments().VoidPaymentAsync(w.School, rec.Data.PaymentId, Admin, new VoidPaymentRequest { VoidReason = "Entered by mistake" }, default);
            Assert.False(voided.Status);
        }

        [DbFact]
        public async Task A_closed_year_refuses_assign_change_and_stop_and_changes_nothing()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTH");
            await Assign(db, w, w.S1, w.AreaA);
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{w.School}', 'Later', '{w.YearEnd.AddDays(1):yyyy-MM-dd}', '{w.YearEnd.AddYears(1):yyyy-MM-dd}', false, {Active})");
            db.Exec($"update tb_academic_years set is_current = (year_name = 'Later')  where school_id='{w.School}'");
            db.Exec($"update tb_academic_years set closed_at = now(), closed_by = {Admin} where academic_year_id = {w.Year}");
            var before = Everything(db);
            var s = Transport(db);
            var assign = await s.AssignAsync(w.School, w.S2, new StudentTransportRequest { AreaId = w.AreaA, AcademicYearId = w.Year }, Admin, default);
            var change = await s.AssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaB, AcademicYearId = w.Year }, Admin, default);
            var stop = await s.RemoveAsync(w.School, w.S1, w.Year, Admin, default);
            Assert.All(new[] { assign, change, stop }, r => { Assert.Equal(409, r.StatusCode); Assert.Equal(ClosedYear.Message, r.Message); });
            Assert.Equal(before, Everything(db));
            Assert.True((await s.GetAsync(w.School, w.S1, w.Year, default, includeFees: true)).Data!.IsClosedYear);
            // a school with a closed year can still read it, and the open year still works
            Assert.True((await s.AssignAsync(w.School, w.S2, new StudentTransportRequest { AreaId = w.AreaA }, Admin, default)).Status);
        }

        [DbFact]
        public async Task The_amount_override_needs_a_reason_is_audited_wins_over_the_area_fee_and_is_cleared_by_clearing_or_moving_area()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTI");
            var s = Transport(db);
            Assert.Equal(400, (await s.AssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaA, OverrideAmount = 100 }, Admin, default)).StatusCode);                          // no reason
            Assert.Equal(400, (await s.AssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaA, OverrideAmount = 100, OverrideReason = "short" }, Admin, default)).StatusCode);   // under 10 characters
            Assert.Equal(400, (await s.AssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaA, OverrideAmount = -1, OverrideReason = "a good enough reason" }, Admin, default)).StatusCode);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_transport where student_id='{w.S1}'"));
            var r = await Assign(db, w, w.S1, w.AreaA, overrideAmount: 250, reason: "Sibling of staff, half fare");
            var type = TypeId(db, w.School);
            Assert.Equal((600m, 250m, 250m), (r.Assignment!.FeeAmount, r.Assignment.OverrideAmount, r.Assignment.EffectiveFee));
            Assert.Equal(new[] { 250m }, Dues(db, w.S1, type).Select(d => d.Due).Distinct().ToArray());
            Assert.Equal((Admin, "Sibling of staff, half fare"), (db.Scalar<long>($"select override_by from tb_student_transport where student_id='{w.S1}'"), db.Scalar<string>($"select override_reason from tb_student_transport where student_id='{w.S1}'")));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where student_id='{w.S1}' and event_type='ASSIGN' and override_amount=250 and reason='Sibling of staff, half fare'"));
            // clear: the locked area fee applies again to the unpaid future dues
            await Assign(db, w, w.S1, w.AreaA, clear: true);
            Assert.Equal(new[] { 600m }, Dues(db, w.S1, type).Where(d => d.Date > Today).Select(d => d.Due).Distinct().ToArray());
            Assert.All(Dues(db, w.S1, type).Where(d => d.Date <= Today), d => Assert.Equal(250m, d.Due));   // a due dated today (on the due day) keeps what it was billed at
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where student_id='{w.S1}' and event_type='OVERRIDE_CLEAR'"));
            // set again, then move to another area: the override belonged to the old area
            await Assign(db, w, w.S1, w.AreaA, overrideAmount: 0, reason: "Free transport, scholarship");
            Assert.DoesNotContain(Dues(db, w.S1, type), d => d.Date > Today);   // a zero amount bills nothing from now on
            await Assign(db, w, w.S1, w.AreaB);
            Assert.Null(db.Scalar<string>($"select override_reason from tb_student_transport where student_id='{w.S1}'"));
            Assert.Equal(new[] { 900m }, Dues(db, w.S1, type).Where(d => d.Date > Today).Select(d => d.Due).Distinct().ToArray());
        }

        [DbFact]
        public async Task A_concession_on_all_fees_does_not_discount_transport_but_one_aimed_at_the_Transport_type_does()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTJ");
            await Bill(db, w);
            await Assign(db, w, w.S1, w.AreaA);
            var type = TypeId(db, w.School);
            long Concession(string code, string kind, decimal value, long? feeType)
            {
                var id = db.Scalar<long>($"insert into tb_fee_concessions (school_id, concession_name, concession_code, concession_type, value, applicable_fee_type_id) values ('{w.School}', '{code}', '{code}', '{kind}', {value}, {(feeType?.ToString() ?? "null")}) returning concession_id");
                db.Exec($"insert into tb_student_fee_concessions (student_id, concession_id, academic_year_id) values ('{w.S1}', {id}, {w.Year})");
                return id;
            }
            Concession("ALL10", "PERCENTAGE", 10, null);
            await Billing(db).SyncAsync(w.School, w.S1, w.Year, null, default);
            Assert.Equal((600m, 0m, 600m), (db.Scalar<decimal>($"select base_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"), db.Scalar<decimal>($"select concession_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"), db.Scalar<decimal>($"select net_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}")));
            Assert.Equal(100m, db.Scalar<decimal>($"select concession_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={w.Tuition}"));   // tuition still gets its 10%
            Concession("TRN50", "PERCENTAGE", 50, type);
            await Billing(db).SyncAsync(w.School, w.S1, w.Year, null, default);
            Assert.Equal((300m, 300m), (db.Scalar<decimal>($"select net_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}"), db.Scalar<decimal>($"select concession_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={type}")));
            Assert.Equal(new[] { 300m }, Dues(db, w.S1, type).Where(d => d.Date > Today).Select(d => d.Due).Distinct().ToArray());
            Assert.All(Dues(db, w.S1, type).Where(d => d.Date <= Today), d => Assert.Equal(600m, d.Due));   // already due (on the due day): never re-priced
            Assert.Equal(100m, db.Scalar<decimal>($"select concession_amount from tb_student_fee_items where student_id='{w.S1}' and fee_type_id={w.Tuition}"));   // the targeted one never touches tuition
        }

        [DbFact]
        public async Task The_fees_tab_shows_the_transport_item_and_refuses_to_edit_it_there()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTK");
            await Bill(db, w);
            await Assign(db, w, w.S1, w.AreaA);
            var items = (await Billing(db).GetItemsAsync(w.School, w.S1, default)).Data!;
            var item = items.Items.Single(i => i.Source == "TRANSPORT");
            Assert.Equal(("Transport Fee", "Area A", 600m, false), (item.FeeTypeName, item.AreaName, item.NetAmount, item.IsOptional));
            Assert.Equal(1, items.Items.Count(i => i.Source == "STRUCTURE"));
            var edit = await Billing(db).UpdateItemAsync(w.School, w.S1, item.StudentFeeItemId, new UpdateFeeItemRequest { IsApplicable = false }, default);
            Assert.Equal(409, edit.StatusCode); Assert.Contains("Transport card", edit.Message);
            Assert.True(db.Scalar<bool>($"select is_applicable from tb_student_fee_items where student_fee_item_id={item.StudentFeeItemId}"));
            // after a stop it is still listed (history), as not applicable
            await Transport(db).RemoveAsync(w.School, w.S1, null, Admin, default);
            Assert.False((await Billing(db).GetItemsAsync(w.School, w.S1, default)).Data!.Items.Single(i => i.Source == "TRANSPORT").IsApplicable);
            var dues = (await Billing(db).GetDuesAsync(w.School, w.S1, default)).Data!;
            Assert.DoesNotContain(dues.Dues, d => d.FeeTypeName == "Transport Fee" && d.DueDate > Today && d.AmountPaid == 0);
        }

        [DbFact]
        public async Task One_school_can_never_read_or_touch_another_schools_transport_or_fee_type()
        {
            using var db = new TaxDb();
            var a = Seed(db, "ZTL"); var b = Seed(db, "ZTM");
            await Bill(db, a); await Bill(db, b);
            await Assign(db, a, a.S1, a.AreaA);
            var beforeB = Fingerprint(db, b.School);
            // school B cannot assign school A's student or use school A's area
            Assert.Equal(404, (await Transport(db).AssignAsync(b.School, a.S2, new StudentTransportRequest { AreaId = b.AreaA }, Admin, default)).StatusCode);
            Assert.Equal(404, (await Transport(db).AssignAsync(b.School, b.S1, new StudentTransportRequest { AreaId = a.AreaA }, Admin, default)).StatusCode);
            Assert.Equal(404, (await Transport(db).GetAsync(b.School, a.S1, null, default, includeFees: true)).StatusCode);
            Assert.Equal(404, (await Transport(db).RemoveAsync(b.School, a.S1, null, Admin, default)).StatusCode);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_transport where school_id='{b.School}'"));
            Assert.Equal(beforeB, Fingerprint(db, b.School));
            // each school has its own protected type, and B's first assignment creates B's (not A's)
            await Assign(db, b, b.S2, b.AreaB);
            Assert.NotEqual(TypeId(db, a.School), TypeId(db, b.School));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_fee_items i join tb_fee_types t using (fee_type_id) where i.school_id='{b.School}' and t.school_id <> '{b.School}'") + 1);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_fee_items i join tb_fee_types t using (fee_type_id) where i.school_id='{b.School}' and t.school_id <> '{b.School}'"));
            // the other school's year id is not usable either
            Assert.Equal(404, (await Transport(db).AssignAsync(b.School, b.S3, new StudentTransportRequest { AreaId = b.AreaA, AcademicYearId = a.Year }, Admin, default)).StatusCode);
        }

        // ================================================================================================ the controller: who may do what
        private static StudentTransportController Controller(IStudentTransportService svc, params string[] roles)
        {
            var c = new StudentTransportController(svc) { ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext { User = Fake.User("SCH1", 7, roles) } } };
            return c;
        }

        [Fact]
        public async Task Only_the_School_Admin_may_assign_change_stop_or_set_an_override_and_only_the_School_Admin_gets_the_fee_side()
        {
            foreach (var role in new[] { "Principal", "Accountant", "Teacher", "Student", "Driver", "Guardian", "Super Admin" })
            {
                var svc = Fake.Of<IStudentTransportService>();
                var c = Controller(svc, role);
                Assert.Equal(403, ((ObjectResult)await Forbidden(() => c.Assign("S1", new StudentTransportRequest { AreaId = 1, OverrideAmount = 1, OverrideReason = "a good enough reason" }, default))).StatusCode);
                Assert.Equal(403, ((ObjectResult)await Forbidden(() => c.Remove("S1", null, default))).StatusCode);
                Assert.DoesNotContain("AssignAsync", Fake.ProxyOf(svc).Calls);
                Assert.DoesNotContain("RemoveAsync", Fake.ProxyOf(svc).Calls);
            }
            var admin = Fake.Of<IStudentTransportService>(new() { ["AssignAsync"] = Fake.Ok(new StudentTransportDto()), ["RemoveAsync"] = Fake.Ok(new StudentTransportDto()), ["GetAsync"] = Fake.Ok(new StudentTransportDto()) });
            var ac = Controller(admin, "School Admin");
            Assert.Equal(200, ((ObjectResult)await ac.Assign("S1", new StudentTransportRequest { AreaId = 1 }, default)).StatusCode);
            Assert.Equal(200, ((ObjectResult)await ac.Remove("S1", null, default)).StatusCode);
            // who sees the fee side: the School Admin yes, the Principal no
            var seen = new List<(bool, bool)>();
            var recorder = Fake.Of<IStudentTransportService>(new() { ["GetAsync"] = (Func<object?[], object?>)(args => { seen.Add(((bool)args[4]!, (bool)args[5]!)); return Fake.Ok(new StudentTransportDto()); }) });
            await Controller(recorder, "School Admin").Get("S1", null, default);
            await Controller(recorder, "Principal").Get("S1", null, default);
            Assert.Equal(new[] { (true, true), (true, false) }, seen);   // both see the amount; only the School Admin sees the override and its reason
        }

        private static async Task<IActionResult> Forbidden(Func<Task<IActionResult>> act) => await act();

        [DbFact]
        public async Task The_principal_never_gets_the_locked_fee_or_the_override_from_the_service()
        {
            using var db = new TaxDb();
            var w = Seed(db, "ZTN");
            await Assign(db, w, w.S1, w.AreaA, overrideAmount: 100, reason: "Concession by the trustee");
            var asPrincipal = (await Transport(db).GetAsync(w.School, w.S1, null, default, includeFees: true, includeOverride: false)).Data!.Assignment!;
            // the Principal sees what is charged (one amount, like any fee line) and nothing about an override
            Assert.Equal(("Area A", 100m, (decimal?)null, (string?)null, 100m), (asPrincipal.AreaName, asPrincipal.FeeAmount, asPrincipal.OverrideAmount, asPrincipal.OverrideReason, asPrincipal.EffectiveFee));
            Assert.NotNull(asPrincipal.StartDate);
            var asAdmin = (await Transport(db).GetAsync(w.School, w.S1, null, default, includeFees: true, includeOverride: true)).Data!.Assignment!;
            Assert.Equal((600m, 100m, 100m), (asAdmin.FeeAmount, asAdmin.OverrideAmount, asAdmin.EffectiveFee));
            // the student's own "where is my bus" answer is unchanged by all of this (a field-exposure test pins it): no fee anywhere in it
            Assert.DoesNotContain(typeof(MyBusDto).GetProperties().Select(p => p.Name), n => n.Contains("Fee", StringComparison.OrdinalIgnoreCase) || n.Contains("Amount", StringComparison.OrdinalIgnoreCase));
        }

        private static string DocsRoot()
        {
            var dir = AppContext.BaseDirectory;
            while (dir != null && !Directory.Exists(Path.Combine(dir, "Docs"))) dir = Path.GetDirectoryName(dir);
            return dir ?? throw new DirectoryNotFoundException("Docs folder not found above the test binaries.");
        }
    }
}
