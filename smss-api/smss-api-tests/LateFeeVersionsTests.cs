using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using Xunit;
using B = smss_api_tests.LateFee5bTests;
using L = smss_api_tests.LateFee5aTests;

namespace smss_api_tests
{
    /// <summary>
    /// Late fee rule versions (Docs/late-fee-rule-versions-design.md): an installment uses the version in force on its DUE date. The fixture student owes Tuition 1000 (due 1 Sep 2026) and Bus 500 (due 1 Oct 2026);
    /// the school's open year starts 1 Apr 2026. [DbFact]: needs a template with every script up to smss-late-fee-versions-RUN-ME.sql.
    /// </summary>
    public class LateFeeVersionsTests
    {
        private static DateOnly Today => SchoolClock.Today();
        private static readonly DateOnly Oct = new(2026, 10, 1);

        private static long[] Both(TaxDb db, string school) => new[] { L.Type(db, school, "TUI"), L.Type(db, school, "BUS") };

        private static async Task<LateFeeRuleDto> Save(TaxDb db, string school, SaveLateFeeRuleRequest r)
        {
            var x = await L.Svc(db).SaveRuleAsync(school, TaxDb.UserA, r, default);
            Assert.True(x.Status, x.Message);
            return x.Data!;
        }

        private static async Task<LateFeePreviewDto> Preview(TaxDb db, string school, string student, params (long Due, decimal Amount)[] parts)
        {
            var x = await L.Svc(db).PreviewAsync(school, student, new LateFeePreviewRequest { Allocations = parts.Select(p => new LateFeeAllocationInput { FeeDueId = p.Due, Amount = p.Amount }).ToList() }, default);
            Assert.True(x.Status, x.Message);
            return x.Data!;
        }

        private static string Charged(TaxDb db, string school) => db.Scalar<string>($@"select md5(coalesce(string_agg(x, '|' order by x), '')) from (
            select p::text x from tb_fee_payments p where school_id='{school}' union all select l::text from tb_fee_payment_late_fees l where school_id='{school}') q");

        private static RecordPaymentRequest PayBoth(long tui, long bus, long? tax = null) => new()
        {
            Amount = 1500, PaymentMode = "Cash", Allocations = new() { new() { FeeDueId = tui, Amount = 1000 }, new() { FeeDueId = bus, Amount = 500 } }, ApplyLateFee = true, TaxTypeId = tax,
        };

        [DbFact]
        public async Task A_rule_change_never_alters_a_late_fee_already_charged_even_when_backdated()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZVA");                                    // FLAT 50 from the year start
            var paid = await B.Rec(db, w.School, s, B.Pay(tui, 1000));
            Assert.Equal(50m, paid.LateFee!.Amount);
            var before = Charged(db, w.School);
            var receipt = System.Text.Json.JsonSerializer.Serialize((await db.Payments().GetReceiptAsync(w.School, paid.PaymentId, default)).Data);

            await Save(db, w.School, L.Save(amount: 500, types: Both(db, w.School)));          // backdated to the same date
            await Save(db, w.School, L.Save(enabled: false, from: Today));
            Assert.Equal(before, Charged(db, w.School));
            Assert.Equal(receipt, System.Text.Json.JsonSerializer.Serialize((await db.Payments().GetReceiptAsync(w.School, paid.PaymentId, default)).Data));
        }

        [DbFact]
        public async Task Turning_the_rule_on_mid_year_charges_nothing_retroactive_unless_an_earlier_date_is_picked()
        {
            using var db = new TaxDb();
            var (w, s, tui, bus) = L.Student(db, "ZVB");
            var request = L.Save(grace: 0, types: Both(db, w.School));
            request.EffectiveFrom = null;                                                      // left out = today
            var rule = await Save(db, w.School, request);
            Assert.Equal(Today, Assert.Single(rule.Versions).EffectiveFrom);
            var preview = await Preview(db, w.School, s, (tui, 1000), (bus, 500));
            Assert.Empty(preview.Lines);
            var receipt = await B.Rec(db, w.School, s, B.Pay(bus, 100));
            Assert.Null(receipt.LateFee);

            // what an earlier date would do, before saving it
            var earlier = L.Save(grace: 0, types: Both(db, w.School), from: Oct);
            var impact = (await L.Svc(db).ImpactAsync(w.School, earlier, default)).Data!;
            Assert.Equal((1, 1, 50m), (impact.NewlyChargeableCount, impact.NewlyChargeableStudents, impact.NewlyChargeableTotal));   // Bus (1 Oct) only: Tuition (1 Sep) is before the date
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_school_late_fee_rule_versions where school_id='{w.School}'"));     // the preview saved nothing

            await Save(db, w.School, earlier);
            var after = await Preview(db, w.School, s, (tui, 1000), (bus, 400));
            Assert.Equal(new[] { bus }, after.Lines.Select(l => l.FeeDueId).ToArray());
            Assert.Equal(impact.NewlyChargeableTotal, after.Total);                            // the preview said what the payment charges
            var charged = await B.Rec(db, w.School, s, B.Pay(bus, 400));
            Assert.Equal(50m, charged.LateFee!.Amount);
        }

        [DbFact]
        public async Task A_raised_flat_amount_applies_only_to_installments_due_on_or_after_its_date_and_one_payment_can_use_two_versions()
        {
            using var db = new TaxDb();
            var (w, s, tui, bus) = L.Student(db, "ZVC");
            var tax = db.Scalar<long>($"insert into tb_tax_types (school_id, tax_name, tax_code, rate_percent, is_active) values ('{w.School}', 'GST', 'GST', 18, true) returning tax_type_id");
            await Save(db, w.School, L.Save(amount: 50, cap: null, tax: false, types: Both(db, w.School)));
            await Save(db, w.School, L.Save(amount: 80, cap: null, tax: true, types: Both(db, w.School), from: Oct));   // due on 1 Oct: on the boundary

            var preview = (await L.Svc(db).PreviewAsync(w.School, s, new LateFeePreviewRequest
            {
                Allocations = new() { new() { FeeDueId = tui, Amount = 1000 }, new() { FeeDueId = bus, Amount = 500 } }, TaxTypeId = tax,
            }, default)).Data!;
            Assert.Equal(new[] { 50m, 80m }, preview.Lines.Select(l => l.Amount).ToArray());
            Assert.Equal(14.4m, preview.TaxAmount);                                            // 18% of the 80 only

            var receipt = await B.Rec(db, w.School, s, PayBoth(tui, bus, tax));
            Assert.Equal((130m, 14.4m), (receipt.LateFee!.Amount, receipt.LateFee.TaxAmount));
            Assert.Contains("₹50 for each late installment", receipt.LateFee.RuleText);
            Assert.Contains("₹80 for each late installment", receipt.LateFee.RuleText);
            Assert.Equal("50.00,80.00", db.Scalar<string>($"select string_agg(rule_amount::text, ',' order by amount) from tb_fee_payment_late_fees where payment_id={receipt.PaymentId}"));
            Assert.Equal(2, db.Scalar<int>($"select count(distinct rule_version_id) from tb_fee_payment_late_fees where payment_id={receipt.PaymentId}"));
        }

        [DbFact]
        public async Task A_fee_type_ticked_later_does_not_charge_installments_due_before_that_version()
        {
            using var db = new TaxDb();
            var (w, s, tui, bus) = L.Student(db, "ZVD");
            await Save(db, w.School, L.Save(types: new[] { L.Type(db, w.School, "TUI") }));
            await Save(db, w.School, L.Save(types: Both(db, w.School), from: Today));
            Assert.Equal(new[] { tui }, (await Preview(db, w.School, s, (tui, 1000), (bus, 500))).Lines.Select(l => l.FeeDueId).ToArray());
        }

        [DbFact]
        public async Task Void_then_repay_uses_the_version_of_each_installments_own_due_date()
        {
            using var db = new TaxDb();
            var (w, s, tui, bus) = L.Student(db, "ZVE");
            await Save(db, w.School, L.Save(amount: 50, cap: null, types: Both(db, w.School)));
            await Save(db, w.School, L.Save(amount: 80, cap: null, types: Both(db, w.School), from: Oct));
            var first = await B.Rec(db, w.School, s, PayBoth(tui, bus));
            Assert.Equal(130m, first.LateFee!.Amount);
            await Save(db, w.School, L.Save(amount: 999, cap: null, types: Both(db, w.School), from: Today));
            var voided = await db.Payments().VoidPaymentAsync(w.School, first.PaymentId, TaxDb.UserA, new VoidPaymentRequest { VoidReason = "entered twice" }, default);
            Assert.True(voided.Status, voided.Message);
            var again = await B.Rec(db, w.School, s, PayBoth(tui, bus));
            Assert.Equal(130m, again.LateFee!.Amount);
        }

        [DbFact]
        public async Task The_date_cannot_be_inside_a_closed_year_or_before_the_oldest_open_year()
        {
            using var db = new TaxDb();
            var (w, _, _, _) = L.Student(db, "ZVF");
            var active = db.Scalar<int>("select sid from lut_status where sname='Active' and stype='general status'");
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id, closed_at, closed_by) values ('{w.School}', '2025-26', '2025-04-01', '2026-03-31', false, {active}, now(), {TaxDb.UserA})");
            async Task<int> Try(DateOnly from) => (await L.Svc(db).SaveRuleAsync(w.School, TaxDb.UserA, L.Save(types: Both(db, w.School), from: from), default)).StatusCode;

            Assert.Equal(409, await Try(new DateOnly(2026, 3, 31)));       // the last day of the closed year
            Assert.Equal(409, await Try(new DateOnly(2025, 4, 1)));
            Assert.Equal(400, await Try(new DateOnly(2024, 12, 1)));       // not in a closed year, but before the oldest open one
            Assert.Equal(409, (await L.Svc(db).ImpactAsync(w.School, L.Save(from: new DateOnly(2026, 1, 1)), default)).StatusCode);   // the preview refuses the same
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_school_late_fee_rule_versions where school_id='{w.School}'"));
            Assert.Equal(200, await Try(new DateOnly(2026, 4, 1)));        // the first day of the oldest open year
            Assert.Equal(L.YearStart, (await L.Svc(db).GetRuleAsync(w.School, default)).Data!.EarliestEffectiveFrom);

            db.Exec($"update tb_academic_years set closed_at=null, closed_by=null where school_id='{w.School}' and year_name='2025-26'");   // reopened: now it is the oldest open year
            Assert.Equal(200, await Try(new DateOnly(2025, 4, 1)));
        }

        [DbFact]
        public async Task Only_a_future_version_can_be_deleted_with_an_audit_row_and_the_history_says_where_each_stands()
        {
            using var db = new TaxDb();
            var (w, _, _, _) = L.Student(db, "ZVG");
            await Save(db, w.School, L.Save(amount: 40, types: Both(db, w.School)));
            await Save(db, w.School, L.Save(amount: 50, types: Both(db, w.School), from: Oct));
            await Save(db, w.School, L.Save(amount: 60, types: Both(db, w.School), from: Today));
            var rule = await Save(db, w.School, L.Save(amount: 90, types: Both(db, w.School), from: Today.AddDays(30)));
            Assert.Equal(new[] { "FUTURE", "CURRENT", "EARLIER", "EARLIER" }, rule.Versions.Select(v => v.State).ToArray());
            Assert.Equal(60m, rule.Amount);                                                    // the form shows today's version, not the future one
            Assert.Equal(new[] { true, false, false, false }, rule.Versions.Select(v => v.CanDelete).ToArray());
            // the same rule again adds nothing
            await Save(db, w.School, L.Save(amount: 60, types: Both(db, w.School), from: Today));
            Assert.Equal(4, db.Scalar<int>($"select count(*) from tb_school_late_fee_rule_versions where school_id='{w.School}'"));

            foreach (var v in rule.Versions.Skip(1))
                Assert.Equal(409, (await L.Svc(db).DeleteVersionAsync(w.School, TaxDb.UserA, v.VersionId, default)).StatusCode);
            var future = rule.Versions[0].VersionId;
            var deleted = await L.Svc(db).DeleteVersionAsync(w.School, TaxDb.UserA, future, default);
            Assert.True(deleted.Status, deleted.Message);
            Assert.Equal(3, deleted.Data!.Versions.Count);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_school_late_fee_rule_version_audit where school_id='{w.School}' and version_id={future} and action='DELETED' and done_by={TaxDb.UserA} and (details->>'amount')::numeric = 90 and jsonb_array_length(details->'fee_type_ids') = 2"));
            Assert.Equal(404, (await L.Svc(db).DeleteVersionAsync(w.School, TaxDb.UserA, future, default)).StatusCode);

            // a version whose date is today has taken effect: the day it starts it can no longer be removed
            var dated = await Save(db, w.School, L.Save(amount: 95, types: Both(db, w.School), from: Today.AddDays(1)));
            Assert.Equal(409, (await L.Svc(db).DeleteVersionAsync(w.School, TaxDb.UserA, dated.Versions[0].VersionId, default, Today.AddDays(1))).StatusCode);
        }

        [DbFact]
        public async Task One_schools_versions_are_never_read_or_removed_by_another()
        {
            using var db = new TaxDb();
            var (a, sa, tuiA, _) = L.Student(db, "ZVH");
            var (b, sb, tuiB, _) = L.Student(db, "ZVI");
            var ruleB = await Save(db, b.School, L.Save(amount: 70, types: new[] { L.Type(db, b.School, "TUI") }));
            var futureB = (await Save(db, b.School, L.Save(amount: 75, types: new[] { L.Type(db, b.School, "TUI") }, from: Today.AddDays(30)))).Versions[0].VersionId;

            var ruleA = (await L.Svc(db).GetRuleAsync(a.School, default)).Data!;
            Assert.Empty(ruleA.Versions); Assert.False(ruleA.Charging);
            Assert.Empty((await Preview(db, a.School, sa, (tuiA, 1000))).Lines);
            Assert.Null((await B.Rec(db, a.School, sa, B.Pay(tuiA, 100))).LateFee);
            Assert.Equal(404, (await L.Svc(db).DeleteVersionAsync(a.School, TaxDb.UserA, futureB, default)).StatusCode);
            Assert.Equal(2, db.Scalar<int>($"select count(*) from tb_school_late_fee_rule_versions where school_id='{b.School}'"));
            var impactA = (await L.Svc(db).ImpactAsync(a.School, L.Save(types: new[] { L.Type(db, a.School, "TUI") }), default)).Data!;
            Assert.Equal((1, 1), (impactA.NewlyChargeableCount, impactA.NewlyChargeableStudents));   // school A's overdue Tuition only, never school B's
            Assert.Equal(404, (await L.Svc(db).ImpactAsync(a.School, L.Save(types: new[] { L.Type(db, b.School, "TUI") }), default)).StatusCode);
            Assert.Equal(70m, ruleB.Amount);
            Assert.Equal(70m, (await Preview(db, b.School, sb, (tuiB, 1000))).Total);
        }

        // ------------------------------------------------------------------------------------------------ script 32
        private static string Script()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null && !File.Exists(Path.Combine(dir.FullName, "Docs", "smss-late-fee-versions-RUN-ME.sql"))) dir = dir.Parent;
            return File.ReadAllText(Path.Combine(dir!.FullName, "Docs", "smss-late-fee-versions-RUN-ME.sql"));
        }

        [DbFact]
        public async Task The_migration_makes_each_existing_rule_version_1_from_the_beginning_and_a_second_run_changes_nothing()
        {
            using var db = new TaxDb();
            var (w, s, tui, bus) = L.Student(db, "ZVJ");
            // back to the state before script 32, with a rule and a ticked fee type as the old build left them
            db.Exec("alter table public.tb_fee_payment_late_fees drop column rule_version_id; drop table public.tb_school_late_fee_rule_version_audit, public.tb_school_late_fee_rule_version_types, public.tb_school_late_fee_rule_versions");
            db.Exec($"insert into tb_school_late_fee_rules (school_id, is_enabled, rule_type, amount, grace_days, cap_per_due, tax_applies, updated_by) values ('{w.School}', true, 'FLAT', 50, 5, 100, true, {TaxDb.UserA})");
            db.Exec($"update tb_fee_types set applies_late_fee = true where school_id='{w.School}' and fee_type_code='TUI'");

            db.Exec(Script());
            var rule = (await L.Svc(db).GetRuleAsync(w.School, default)).Data!;
            var v = Assert.Single(rule.Versions);
            Assert.Equal((true, LateFeeVersions.Beginning, true, "FLAT", 50m, 5, 100m, true, "CURRENT"), (v.FromBeginning, v.EffectiveFrom, v.Enabled, v.RuleType, v.Amount!.Value, v.GraceDays, v.CapPerDue!.Value, v.TaxApplies, v.State));
            Assert.Equal(new[] { "Tuition" }, v.FeeTypes.ToArray());
            var preview = await Preview(db, w.School, s, (tui, 1000), (bus, 500));            // the same charge as before: Tuition only
            Assert.Equal(new[] { tui }, preview.Lines.Select(l => l.FeeDueId).ToArray());
            Assert.Equal(50m, preview.Total);

            var snapshot = db.Scalar<string>("select md5(coalesce(string_agg(x, '|' order by x), '')) from (select v::text x from tb_school_late_fee_rule_versions v union all select t::text from tb_school_late_fee_rule_version_types t) q");
            db.Exec(Script());
            Assert.Equal(snapshot, db.Scalar<string>("select md5(coalesce(string_agg(x, '|' order by x), '')) from (select v::text x from tb_school_late_fee_rule_versions v union all select t::text from tb_school_late_fee_rule_version_types t) q"));
        }
    }
}
