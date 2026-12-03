using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using Xunit;
using L = smss_api_tests.LateFee5aTests;
using B = smss_api_tests.LateFee5bTests;

namespace smss_api_tests
{
    /// <summary>
    /// Decision 5 trace (Docs/school-level-fee-settings-trace.md): the transport area fee and the late-fee rule are school-level, not per year. What a change to either can and cannot touch.
    /// The last test is the decided behaviour: an installment is charged under the rule version in force on its due date (Docs/late-fee-rule-versions-design.md).
    /// </summary>
    public class SchoolLevelFeeSettingsTraceTests
    {
        /// <summary>Every stored fee row of the school.</summary>
        private static string Stored(TaxDb db, string school) => db.Scalar<string>($@"select md5(coalesce(string_agg(x, '|' order by x), '')) from (
            select i::text x from tb_student_fee_items i where school_id='{school}'
            union all select d::text from tb_student_fee_dues d where school_id='{school}'
            union all select p::text from tb_fee_payments p where school_id='{school}'
            union all select l::text from tb_fee_payment_late_fees l where school_id='{school}'
            union all select a::text from tb_fee_payment_allocations a join tb_fee_payments p using(payment_id) where p.school_id='{school}'
            union all select s::text from tb_fee_structures s where school_id='{school}') q");

        private static async Task Change(TaxDb db, string school, bool enabled, string type, decimal? amount, decimal? percent, bool flagTuition = true)
        {
            var r = await L.Svc(db).SaveRuleAsync(school, TaxDb.UserA, L.Save(enabled: enabled, type: type, amount: amount, percent: percent, grace: 0, cap: null, tax: true,
                types: flagTuition ? new[] { L.Type(db, school, "TUI") } : new[] { L.Type(db, school, "BUS") }), default);
            Assert.True(r.Status, r.Message);
        }

        [DbFact]
        public async Task ChangingATransportAreaFee_TouchesNoFeeItemDueStructureOrPayment()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZYA");
            await B.Rec(db, w.School, s, B.Pay(tui, 400));
            db.Exec($"insert into tb_transport_areas (school_id, area_name, transport_fee, status_id) values ('{w.School}', 'North', 500, (select sid from lut_status where sname='Active' and stype='general status'))");
            var area = db.Scalar<long>($"select area_id from tb_transport_areas where school_id='{w.School}'");
            var before = Stored(db, w.School);

            var svc = new TransportAreaService(new TransportAreaRepository(db.Ctx()), NullLogger<TransportAreaService>.Instance);
            var r = await svc.UpdateAsync(w.School, area, new TransportAreaRequest { AreaName = "North", TransportFee = 999 }, default);

            Assert.True(r.Status, r.Message);
            Assert.Equal(999m, db.Scalar<decimal>($"select transport_fee from tb_transport_areas where area_id={area}"));
            Assert.Equal(before, Stored(db, w.School));
        }

        [DbFact]
        public async Task ChangingTheLateFeeRule_LeavesEveryStoredRowAndEveryEarlierReceiptAsItWas()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZYB");
            var paid = await B.Rec(db, w.School, s, B.Pay(tui, 400));
            Assert.Equal(50m, paid.LateFee!.Amount);
            async Task<string> Receipt() => JsonSerializer.Serialize((await db.Payments().GetReceiptAsync(w.School, paid.PaymentId, default)).Data);
            var (rows, receipt) = (Stored(db, w.School), await Receipt());

            await Change(db, w.School, true, "PERCENT", null, 25);
            Assert.Equal(rows, Stored(db, w.School));
            Assert.Equal(receipt, await Receipt());
            await Change(db, w.School, true, "PER_DAY", 9, null, flagTuition: false);
            Assert.Equal(receipt, await Receipt());
            await Change(db, w.School, false, "FLAT", 1, null);
            Assert.Equal(rows, Stored(db, w.School));
            Assert.Equal(receipt, await Receipt());
        }

        [DbFact]
        public async Task AnUnpaidOldInstallmentKeepsTheRuleOfItsDueDate_WhateverIsSavedLater()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZYC");                     // FLAT 50 from the year start; the installment is due 1 Sep
            async Task<decimal> WouldCharge()
            {
                var p = await L.Svc(db).PreviewAsync(w.School, s, new LateFeePreviewRequest { Allocations = new() { new() { FeeDueId = tui, Amount = 400 } } }, default);
                Assert.True(p.Status, p.Message);
                return p.Data!.Total;
            }
            Assert.Equal(50m, await WouldCharge());
            var raised = await L.Svc(db).SaveRuleAsync(w.School, TaxDb.UserA, L.Save(type: "FLAT", amount: 200, grace: 0, cap: null, types: new[] { L.Type(db, w.School, "TUI") }, from: SchoolClock.Today()), default);
            Assert.True(raised.Status, raised.Message);
            Assert.Equal(50m, await WouldCharge());
            var first = await B.Rec(db, w.School, s, B.Pay(tui, 400));
            Assert.Equal(50m, first.LateFee!.Amount);

            // a voided payment is unpaid again: paying it again uses the version of the installment's own due date
            var voided = await db.Payments().VoidPaymentAsync(w.School, first.PaymentId, TaxDb.UserA, new VoidPaymentRequest { VoidReason = "entered twice" }, default);
            Assert.True(voided.Status, voided.Message);
            Assert.Equal(50m, await WouldCharge());
        }
    }
}
