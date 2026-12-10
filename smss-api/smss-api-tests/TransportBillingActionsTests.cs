using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;
using T = smss_api_tests.TransportBillingTests;

namespace smss_api_tests
{
    /// <summary>
    /// Transport fee billing, stages T3 and T4 (Docs/transport-fee-billing-design.md): the previews behind the student's Transport card, the previewed area fee change and the previewed
    /// billing of assignments that existed before transport billing. A preview must change NOTHING; an apply must match what the preview said. [DbFact] needs the template with scripts up to 37.
    /// </summary>
    public class TransportBillingActionsTests
    {
        private const long Admin = TaxDb.UserA;
        private static DateOnly Today => smss_api_service_layer.helper.SchoolClock.Today();

        internal static TransportBillingActionsService Actions(TaxDb db)
        {
            var c = db.Ctx();
            return new TransportBillingActionsService(new StudentTransportRepository(c), T.Billing(db, c), TimeProvider.System, NullLogger<TransportBillingActionsService>.Instance);
        }

        /// <summary>Everything a preview could possibly touch, as one hash: fee types, items, dues, assignments, areas, payments, history and area-fee audit rows.</summary>
        private static string State(TaxDb db) => db.Scalar<string>(@"select md5(coalesce(string_agg(x, '|' order by x), '')) from (
            select 'fee_types ' || t::text x from tb_fee_types t union all select 'items ' || i::text from tb_student_fee_items i union all select 'dues ' || d::text from tb_student_fee_dues d
            union all select 'transport ' || t::text from tb_student_transport t union all select 'areas ' || a::text from tb_transport_areas a union all select 'payments ' || p::text from tb_fee_payments p
            union all select 'history ' || h::text from tb_student_transport_history h union all select 'feechanges ' || f::text from tb_transport_area_fee_changes f) q");

        /// <summary>Closes the seeded year (a current year cannot be closed, so a later one becomes current first).</summary>
        private static void CloseYear(TaxDb db, T.World w)
        {
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{w.School}', 'Later', '{w.YearEnd.AddDays(1):yyyy-MM-dd}', '{w.YearEnd.AddYears(1):yyyy-MM-dd}', false, {Active})");
            db.Exec($"update tb_academic_years set is_current = (year_name = 'Later') where school_id='{w.School}'");
            db.Exec($"update tb_academic_years set closed_at = now(), closed_by = {Admin} where academic_year_id = {w.Year}");
        }
        private const string Active = "(select sid from lut_status where sname='Active' and stype='general status')";

        private const string ActiveSid = "(select sid from lut_status where sname='Active' and stype='general status')";

        /// <summary>The student assigned from the year start, its first due paid, and its first two dues moved two months back (the clock cannot be moved: a "paid" and an "already due" installment exist from here on).</summary>
        private static async Task<List<long>> AssignWithPaidAndDue(TaxDb db, T.World w, string student, long area)
        {
            await T.Assign(db, w, student, area, start: w.YearStart);
            var type = T.TypeId(db, w.School);
            var ids = T.Q(db, $"select d.fee_due_id from tb_student_fee_dues d join tb_student_fee_items i using (student_fee_item_id) where i.student_id='{student}' and i.fee_type_id={type} order by d.due_date").Select(r => (long)r[0]!).ToList();
            var pay = await db.Payments().RecordPaymentAsync(w.School, student, Admin, new RecordPaymentRequest { Amount = 600, PaymentMode = "Cash", Allocations = new() { new() { FeeDueId = ids[0], Amount = 600 } } }, default);
            Assert.True(pay.Status, pay.Message);
            db.Exec($"update tb_student_fee_dues set due_date = due_date - interval '2 months' where fee_due_id in ({ids[0]}, {ids[1]})");
            return ids;
        }

        // ================================================================================================ T3: the previews behind the Transport card
        [DbFact]
        public async Task Previewing_an_assignment_changes_nothing_and_shows_exactly_what_the_real_assignment_then_creates()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU1");
            await T.Bill(db, w);
            var before = State(db);
            var pv = (await T.Transport(db).PreviewAssignAsync(w.School, w.S3, new StudentTransportRequest { AreaId = w.AreaA }, Admin, default)).Data!;
            Assert.Equal(("ASSIGN", "Area A", 600m, "Monthly", 10), (pv.Action, pv.AreaName, pv.FeeAmount, pv.Frequency, pv.DueDay));
            Assert.True(pv.Create.Count > 0); Assert.Empty(pv.Remove); Assert.Empty(pv.Keep);
            Assert.Equal(pv.Create.Sum(d => d.AmountDue), pv.CreateTotal);
            Assert.Equal(before, State(db));                                                  // not a row, not a fee type, not a history line

            await T.Assign(db, w, w.S3, w.AreaA);
            Assert.Equal(pv.Create.Select(d => (d.DueDate, d.AmountDue)).ToList(), T.Dues(db, w.S3, T.TypeId(db, w.School)).Select(d => (d.Date, d.Due)).ToList());
        }

        [DbFact]
        public async Task Previewing_a_change_of_area_and_a_stop_shows_paid_and_already_due_installments_as_kept_and_changes_nothing()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU2");
            await T.Bill(db, w);
            await AssignWithPaidAndDue(db, w, w.S1, w.AreaA);
            var type = T.TypeId(db, w.School);
            var dues = T.Dues(db, w.S1, type);
            var before = State(db);

            var change = (await T.Transport(db).PreviewAssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaB }, Admin, default)).Data!;
            Assert.Equal(("CHANGE_AREA", "Area B", "Area A", 900m, 600m), (change.Action, change.AreaName, change.PreviousAreaName, change.FeeAmount, change.PreviousFeeAmount));
            Assert.Equal(new[] { "Paid, kept", "Already due, kept" }, change.Keep.Select(d => d.Note).ToArray());
            Assert.All(change.Keep, d => Assert.Equal(600m, d.AmountDue));
            Assert.All(change.Remove, d => Assert.Equal(600m, d.AmountDue));
            Assert.All(change.Create, d => Assert.Equal(900m, d.AmountDue));
            Assert.Equal(dues.Count - 2, change.Remove.Count);                               // every unpaid, not-yet-due installment is replaced
            Assert.Equal(before, State(db));
            Assert.Equal(dues, T.Dues(db, w.S1, type));

            var stop = (await T.Transport(db).PreviewRemoveAsync(w.School, w.S1, null, Admin, default)).Data!;
            Assert.Equal("STOP", stop.Action);
            Assert.Equal(2, stop.Keep.Count); Assert.Empty(stop.Create); Assert.Equal(dues.Count - 2, stop.Remove.Count);
            Assert.Equal(before, State(db));

            var none = (await T.Transport(db).PreviewRemoveAsync(w.School, w.S3, null, Admin, default)).Data!;   // S3 is not assigned
            Assert.Equal("NONE", none.Action); Assert.Contains("not using school transport", none.Message);
        }

        [DbFact]
        public async Task A_preview_follows_the_real_rules_closed_year_bad_override_wrong_area_and_another_schools_ids()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU3"); var other = T.Seed(db, "ZU4");
            Assert.Equal(400, (await T.Transport(db).PreviewAssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaA, OverrideAmount = 10, OverrideReason = "short" }, Admin, default)).StatusCode);
            Assert.Equal(404, (await T.Transport(db).PreviewAssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = other.AreaA }, Admin, default)).StatusCode);          // another school's area
            Assert.Equal(404, (await T.Transport(db).PreviewAssignAsync(w.School, other.S1, new StudentTransportRequest { AreaId = w.AreaA }, Admin, default)).StatusCode);         // another school's student
            CloseYear(db, w);
            var before = State(db);
            var closed = await T.Transport(db).PreviewAssignAsync(w.School, w.S1, new StudentTransportRequest { AreaId = w.AreaA, AcademicYearId = w.Year }, Admin, default);
            Assert.Equal((409, ClosedYear.Message), (closed.StatusCode, closed.Message));
            Assert.Equal(409, (await T.Transport(db).PreviewRemoveAsync(w.School, w.S1, w.Year, Admin, default)).StatusCode);
            Assert.Equal(before, State(db));
        }

        [DbFact]
        public async Task The_billing_setting_is_readable_and_the_students_own_fee_view_lists_the_transport_installments()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU5");
            await T.Bill(db, w);
            var s = (await Actions(db).GetBillingSettingAsync(w.School, default)).Data!;
            Assert.Equal(("Monthly", 10, true), (s.Frequency, s.DueDay, s.IsDefault));
            await T.Assign(db, w, w.S1, w.AreaA);
            var c = db.Ctx();
            var my = new StudentMyFeesService(new StudentRepository(c), T.Billing(db, c), db.Payments(), NullLogger<StudentMyFeesService>.Instance);
            var dto = (await my.GetFeesForStudentAsync(w.School, w.S1, default)).Data!;
            Assert.Contains(dto.Dues, d => d.FeeTypeName == "Transport Fee" && d.AmountDue == 600m);   // the student's and guardian's fee views need no change
            Assert.Contains(dto.Heads, h => h.FeeTypeName == "Transport Fee");
        }

        // ================================================================================================ T4a: area fee change
        [DbFact]
        public async Task An_area_fee_change_is_previewed_then_applied_only_to_unpaid_future_dues_and_never_to_a_paid_or_due_one()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU6");
            await T.Bill(db, w);
            var ids = await AssignWithPaidAndDue(db, w, w.S1, w.AreaA);
            await T.Assign(db, w, w.S2, w.AreaA, overrideAmount: 100, reason: "Staff child, reduced fare");
            var type = T.TypeId(db, w.School);
            db.Exec($"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount) values ('{w.School}', '{w.S3}', {w.Year}, {w.AreaA}, {ActiveSid}, '{w.YearStart:yyyy-MM-dd}', 600)");   // made before transport billing: no item
            var s1Dues = T.Dues(db, w.S1, type); var s2Dues = T.Dues(db, w.S2, type);
            var before = State(db);

            var request = new AreaFeeChangeRequest { NewFee = 800, ExpectedCurrentFee = 600, ApplyToExisting = true };
            var pv = (await Actions(db).PreviewAreaFeeChangeAsync(w.School, w.AreaA, request, Admin, default)).Data!;
            Assert.Equal(before, State(db));                                                // a preview saves nothing, not even the new area fee
            Assert.Equal(("Area A", 600m, 800m), (pv.AreaName, pv.CurrentFee, pv.NewFee));
            var p1 = pv.Students.Single(s => s.StudentId == w.S1); var p2 = pv.Students.Single(s => s.StudentId == w.S2); var p3 = pv.Students.Single(s => s.StudentId == w.S3);
            Assert.Equal(("WILL_CHANGE", 2, s1Dues.Count - 2), (p1.Status, p1.DuesKept, p1.DuesRemoved));
            Assert.Equal("OVERRIDE_KEPT", p2.Status); Assert.Equal((0, 0), (p2.DuesCreated, p2.DuesRemoved));
            Assert.Equal("NOT_BILLED_YET", p3.Status);
            Assert.Equal((1, s1Dues.Count - 2), (pv.StudentsAffected, pv.DuesAffected));

            // no confirmation, a bad amount, a stale preview, the same fee and another school's area are all refused
            Assert.Equal(400, (await Actions(db).ApplyAreaFeeChangeAsync(w.School, w.AreaA, request, Admin, default)).StatusCode);
            Assert.Equal(400, (await Actions(db).PreviewAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = -1, ExpectedCurrentFee = 600 }, Admin, default)).StatusCode);
            Assert.Equal(400, (await Actions(db).PreviewAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = 800.555m, ExpectedCurrentFee = 600 }, Admin, default)).StatusCode);
            Assert.Equal(409, (await Actions(db).PreviewAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = 800, ExpectedCurrentFee = 555 }, Admin, default)).StatusCode);
            Assert.Equal(400, (await Actions(db).PreviewAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = 600, ExpectedCurrentFee = 600 }, Admin, default)).StatusCode);
            var foreign = T.Seed(db, "ZU7");
            Assert.Equal(404, (await Actions(db).PreviewAreaFeeChangeAsync(w.School, foreign.AreaA, request, Admin, default)).StatusCode);
            Assert.Equal(404, (await Actions(db).PreviewAreaFeeChangeAsync(foreign.School, w.AreaA, request, Admin, default)).StatusCode);
            var beforeApply = State(db);

            request.Confirm = true;
            var done = (await Actions(db).ApplyAreaFeeChangeAsync(w.School, w.AreaA, request, Admin, default)).Data!;
            Assert.Equal(("APPLY_TO_UNPAID_FUTURE", 1, s1Dues.Count - 2), (done.Mode, done.StudentsAffected, done.DuesAffected));
            Assert.Equal(800m, db.Scalar<decimal>($"select transport_fee from tb_transport_areas where area_id={w.AreaA}"));
            var after = T.Dues(db, w.S1, type);
            Assert.Equal(1, after.Count(d => d.Paid > 0));                                                                                          // the paid one stays paid
            Assert.Equal(600m, T.Q(db, $"select amount_due from tb_student_fee_dues where fee_due_id={ids[0]}").Single()[0]);                   // paid: untouched
            Assert.Equal(600m, T.Q(db, $"select amount_due from tb_student_fee_dues where fee_due_id={ids[1]}").Single()[0]);                   // already due: untouched
            Assert.All(after.Where(d => d.Date > Today), d => Assert.Equal(800m, d.Due));
            Assert.Equal(s2Dues, T.Dues(db, w.S2, type));                                                                                         // the override still wins: nothing changed
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_fee_items where student_id='{w.S3}' and source='TRANSPORT'"));        // not billed by a fee change
            Assert.Equal(new[] { 800m, 800m, 800m }, new[] { w.S1, w.S2, w.S3 }.Select(s => db.Scalar<decimal>($"select fee_amount from tb_student_transport where student_id='{s}'")).ToArray());
            Assert.Equal(3, db.Scalar<int>($"select count(*) from tb_student_transport_history where school_id='{w.School}' and event_type='REPRICED'"));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_transport_area_fee_changes where school_id='{w.School}' and area_id={w.AreaA} and mode='APPLY_TO_UNPAID_FUTURE' and old_fee=600 and new_fee=800 and created_by={Admin}"));
            Assert.NotEqual(beforeApply, State(db));

            // the same request again is stale (the fee is 800 now), and "new assignments only" leaves every assigned student alone
            Assert.Equal(409, (await Actions(db).ApplyAreaFeeChangeAsync(w.School, w.AreaA, request, Admin, default)).StatusCode);
            var newOnly = (await Actions(db).ApplyAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = 650, ExpectedCurrentFee = 800, Confirm = true }, Admin, default)).Data!;
            Assert.Equal(("NEW_ONLY", 0), (newOnly.Mode, newOnly.StudentsAffected));
            Assert.Equal(650m, db.Scalar<decimal>($"select transport_fee from tb_transport_areas where area_id={w.AreaA}"));
            Assert.Equal(after, T.Dues(db, w.S1, type));
            Assert.Equal(800m, db.Scalar<decimal>($"select fee_amount from tb_student_transport where student_id='{w.S1}'"));
            Assert.Equal(2, db.Scalar<int>($"select count(*) from tb_transport_area_fee_changes where school_id='{w.School}'"));
            db.Exec($"update tb_student_transport set status_id=(select sid from lut_status where sname='Inactive' and stype='general status'), end_date=start_date where student_id='{w.S3}'");
            Assert.Equal(650m, (await T.Transport(db).AssignAsync(w.School, w.S3, new StudentTransportRequest { AreaId = w.AreaA }, Admin, default)).Data!.Assignment!.FeeAmount);   // the next assignment is priced at 650
        }

        [DbFact]
        public async Task Two_people_applying_the_same_area_fee_change_at_once_change_it_once()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU8");
            await T.Bill(db, w);
            await T.Assign(db, w, w.S1, w.AreaA);
            var request = new AreaFeeChangeRequest { NewFee = 777, ExpectedCurrentFee = 600, ApplyToExisting = true, Confirm = true };
            var results = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => Task.Run(() => Actions(db).ApplyAreaFeeChangeAsync(w.School, w.AreaA, request, Admin, default))));
            Assert.Equal(new[] { 200, 409 }, results.Select(r => r.StatusCode).OrderBy(x => x).ToArray());     // the per-school lock lets one through; the other finds the fee already changed
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_transport_area_fee_changes where school_id='{w.School}'"));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where school_id='{w.School}' and event_type='REPRICED'"));
            var today = SchoolClock.Today();
            Assert.All(T.Dues(db, w.S1, T.TypeId(db, w.School)), d => Assert.Equal(d.Date > today ? 777m : 600m, d.Due));   // one due today (on the due day) is never re-priced
        }

        [DbFact]
        public async Task An_area_fee_change_never_touches_an_assignment_in_a_closed_year_or_a_stopped_one()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZU9");
            await T.Bill(db, w);
            await T.Assign(db, w, w.S1, w.AreaA); await T.Assign(db, w, w.S2, w.AreaA);
            await T.Transport(db).RemoveAsync(w.School, w.S2, null, Admin, default);
            CloseYear(db, w);
            var before = State(db);
            var pv = (await Actions(db).PreviewAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = 900, ExpectedCurrentFee = 600, ApplyToExisting = true }, Admin, default)).Data!;
            Assert.Empty(pv.Students);
            Assert.Equal(before, State(db));
            await Actions(db).ApplyAreaFeeChangeAsync(w.School, w.AreaA, new AreaFeeChangeRequest { NewFee = 900, ExpectedCurrentFee = 600, ApplyToExisting = true, Confirm = true }, Admin, default);
            Assert.Equal(new[] { 600m, 600m }, new[] { w.S1, w.S2 }.Select(s => db.Scalar<decimal>($"select fee_amount from tb_student_transport where student_id='{s}'")).ToArray());
        }

        // ================================================================================================ T4b: bill the existing assignments
        [DbFact]
        public async Task Existing_assignments_are_billed_by_a_previewed_action_that_creates_only_what_is_missing_and_a_second_run_creates_nothing()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZV1"); var other = T.Seed(db, "ZV2");
            await T.Bill(db, w); await T.Bill(db, other);
            await T.Assign(db, w, w.S1, w.AreaA);                                           // billed already
            var type = T.TypeId(db, w.School);
            // made before transport billing existed: S2 with an override, S3 blocked by an old structure-line item; the other school has one too
            db.Exec($@"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount, override_amount, override_reason, override_by, override_at)
                       values ('{w.School}', '{w.S2}', {w.Year}, {w.AreaA}, {ActiveSid}, '{w.YearStart:yyyy-MM-dd}', 600, 100, 'Staff child, reduced fare', {Admin}, now())");
            db.Exec($@"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount)
                       values ('{w.School}', '{w.S3}', {w.Year}, {w.AreaB}, {ActiveSid}, '{w.YearStart:yyyy-MM-dd}', 900)");
            db.Exec($@"with i as (insert into tb_student_fee_items (student_id, school_id, academic_year_id, fee_type_id, frequency_id, installment_plan, base_amount, concession_amount, net_amount, source, is_applicable, isactive)
                                  values ('{w.S3}', '{w.School}', {w.Year}, {type}, {w.Monthly}, 'NONE', 900, 0, 900, 'STRUCTURE', true, true) returning student_fee_item_id)
                       insert into tb_student_fee_dues (student_fee_item_id, student_id, school_id, due_date, amount_due, amount_paid) select student_fee_item_id, '{w.S3}', '{w.School}', current_date + 20, 900, 0 from i");
            db.Exec($@"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount)
                       values ('{other.School}', '{other.S1}', {other.Year}, {other.AreaA}, {ActiveSid}, '{other.YearStart:yyyy-MM-dd}', 600)");
            var s1 = T.Fingerprint(db, w.School, onlyStudent: w.S1); var s2Tuition = T.Fingerprint(db, w.School, exceptType: $"{type}", onlyStudent: w.S2);
            var before = State(db);

            var pv = (await Actions(db).PreviewBillExistingAsync(w.School, Admin, default)).Data!;
            Assert.Equal(before, State(db));                                                // a preview creates nothing
            Assert.Equal((1, 1), (pv.StudentsToBill, pv.Skipped));
            var p2 = pv.Students.Single(s => s.StudentId == w.S2);
            Assert.Equal((100m, (string?)null), (p2.EffectiveFee, p2.SkipReason));          // the override is what is billed
            Assert.Equal(T.Expected(w, w.YearStart, 100).Count, p2.DuesToCreate);
            Assert.Contains("class fee structure", pv.Students.Single(s => s.StudentId == w.S3).SkipReason);
            Assert.DoesNotContain(pv.Students, s => s.StudentId == other.S1);               // another school's assignment is never listed
            Assert.Equal(400, (await Actions(db).ApplyBillExistingAsync(w.School, new BillExistingRequest(), Admin, default)).StatusCode);

            var done = (await Actions(db).ApplyBillExistingAsync(w.School, new BillExistingRequest { Confirm = true }, Admin, default)).Data!;
            Assert.Equal((1, p2.DuesToCreate, 1), (done.StudentsBilled, done.DuesCreated, done.Skipped));
            Assert.All(T.Dues(db, w.S2, type), d => Assert.Equal(100m, d.Due));
            Assert.Equal(p2.DuesToCreate, T.Dues(db, w.S2, type).Count);
            Assert.Equal(s1, T.Fingerprint(db, w.School, onlyStudent: w.S1));                                              // an item that already existed is not touched
            Assert.Equal(s2Tuition, T.Fingerprint(db, w.School, exceptType: $"{type}", onlyStudent: w.S2));                // nor is the student's other billing
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_student_fee_items where school_id='{other.School}' and source='TRANSPORT'"));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_student_transport_history where school_id='{w.School}' and event_type='BILLED' and student_id='{w.S2}' and created_by={Admin}"));

            var afterFirst = State(db);
            var again = (await Actions(db).ApplyBillExistingAsync(w.School, new BillExistingRequest { Confirm = true }, Admin, default)).Data!;
            Assert.Equal((0, 0, 1), (again.StudentsBilled, again.DuesCreated, again.Skipped));       // idempotent: only the blocked student is still listed
            Assert.Equal(afterFirst, State(db));
        }

        [DbFact]
        public async Task Billing_existing_assignments_skips_a_closed_year_and_refuses_when_the_Transport_fee_type_is_off()
        {
            using var db = new TaxDb();
            var w = T.Seed(db, "ZV3");
            await T.Bill(db, w);
            await T.Assign(db, w, w.S1, w.AreaA);
            db.Exec($@"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount)
                       values ('{w.School}', '{w.S2}', {w.Year}, {w.AreaA}, {ActiveSid}, '{w.YearStart:yyyy-MM-dd}', 600)");
            db.Exec($"update tb_fee_types set isactive = false where school_id='{w.School}' and system_key='TRANSPORT'");
            Assert.Equal(409, (await Actions(db).PreviewBillExistingAsync(w.School, Admin, default)).StatusCode);
            db.Exec($"update tb_fee_types set isactive = true where school_id='{w.School}' and system_key='TRANSPORT'");
            CloseYear(db, w);
            var before = State(db);
            var pv = (await Actions(db).PreviewBillExistingAsync(w.School, Admin, default)).Data!;
            Assert.Empty(pv.Students);
            await Actions(db).ApplyBillExistingAsync(w.School, new BillExistingRequest { Confirm = true }, Admin, default);
            Assert.Equal(before, State(db));
        }

        // ================================================================================================ the controllers: who may do what
        private static TransportBillingController Billing(ITransportBillingActionsService svc, params string[] roles) =>
            new(svc) { ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext { User = Fake.User("SCH1", 7, roles) } } };

        [Fact]
        public async Task Only_the_School_Admin_may_preview_or_apply_a_fee_change_or_bill_existing_assignments_and_the_setting_is_readable_by_the_Principal_too()
        {
            foreach (var role in new[] { "Principal", "Accountant", "Teacher", "Student", "Driver", "Guardian", "Super Admin" })
            {
                var svc = Fake.Of<ITransportBillingActionsService>(new() { ["GetBillingSettingAsync"] = Fake.Ok(new TransportBillingSettingDto()) });
                var c = Billing(svc, role);
                foreach (var act in new Func<Task<IActionResult>>[]
                         { () => c.PreviewAreaFee(1, new AreaFeeChangeRequest(), default), () => c.ApplyAreaFee(1, new AreaFeeChangeRequest { Confirm = true }, default), () => c.PreviewExisting(default), () => c.ApplyExisting(new BillExistingRequest { Confirm = true }, default) })
                    Assert.Equal(403, ((ObjectResult)await act()).StatusCode);
                Assert.Empty(Fake.ProxyOf(svc).Calls);
                var setting = ((ObjectResult)await c.Setting(default)).StatusCode;
                Assert.Equal(role == "Principal" ? 200 : 403, setting);
            }
            var admin = Fake.Of<ITransportBillingActionsService>(new() { ["PreviewAreaFeeChangeAsync"] = Fake.Ok(new AreaFeeChangePreviewDto()), ["ApplyAreaFeeChangeAsync"] = Fake.Ok(new AreaFeeChangeResultDto()),
                ["PreviewBillExistingAsync"] = Fake.Ok(new BillExistingPreviewDto()), ["ApplyBillExistingAsync"] = Fake.Ok(new BillExistingResultDto()), ["GetBillingSettingAsync"] = Fake.Ok(new TransportBillingSettingDto()) });
            var ac = Billing(admin, "School Admin");
            Assert.Equal(200, ((ObjectResult)await ac.PreviewAreaFee(1, new AreaFeeChangeRequest(), default)).StatusCode);
            Assert.Equal(200, ((ObjectResult)await ac.ApplyAreaFee(1, new AreaFeeChangeRequest { Confirm = true }, default)).StatusCode);
            Assert.Equal(200, ((ObjectResult)await ac.PreviewExisting(default)).StatusCode);
            Assert.Equal(200, ((ObjectResult)await ac.ApplyExisting(new BillExistingRequest { Confirm = true }, default)).StatusCode);
            Assert.Equal(200, ((ObjectResult)await ac.Setting(default)).StatusCode);

            // the two preview actions of a student's Transport card: School Admin only
            foreach (var role in new[] { "Principal", "Accountant", "Teacher", "Student", "Driver", "Guardian", "Super Admin" })
            {
                var svc = Fake.Of<IStudentTransportService>();
                var c = new StudentTransportController(svc) { ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext { User = Fake.User("SCH1", 7, role) } } };
                Assert.Equal(403, ((ObjectResult)await c.PreviewAssign("S1", new StudentTransportRequest { AreaId = 1 }, default)).StatusCode);
                Assert.Equal(403, ((ObjectResult)await c.PreviewRemove("S1", null, default)).StatusCode);
                Assert.Empty(Fake.ProxyOf(svc).Calls);
            }
        }
    }
}
