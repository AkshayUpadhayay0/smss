using System.Text.Json;
using smss_api_service_layer.dto;
using Xunit;
using B = smss_api_tests.LateFee5bTests;
using L = smss_api_tests.LateFee5aTests;

namespace smss_api_tests
{
    /// <summary>A reprint is identical to the receipt as taken (Docs/smss-fee-receipt-snapshot-RUN-ME.sql): later payments, voids of other receipts and edits do not move it.</summary>
    public class ReceiptSnapshotTests
    {
        private static string Json(object? o) => JsonSerializer.Serialize(o);

        [DbFact]
        public async Task A_receipt_is_byte_identical_after_a_later_payment_on_the_same_due_a_void_of_that_payment_and_edits_to_everything_it_names()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZRA");
            var taken = await B.Rec(db, w.School, s, B.Pay(tui, 400));
            async Task<string> Staff() => Json((await db.Payments().GetReceiptAsync(w.School, taken.PaymentId, default)).Data);
            async Task<string> Own() => Json((await db.Payments().GetReceiptForStudentAsync(w.School, s, taken.PaymentId, default)).Data);
            var (staff, own) = (await Staff(), await Own());
            Assert.Equal(Json(taken), staff);                       // what was handed over is what reprints
            Assert.Equal(400m, taken.Lines.Single().PaidToDate);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_fee_payments where payment_id={taken.PaymentId} and receipt_snapshot is not null"));

            var later = await B.Rec(db, w.School, s, B.Pay(tui, 100));
            Assert.Equal(500m, later.Lines.Single().PaidToDate);
            Assert.Equal(staff, await Staff());
            Assert.True((await db.Payments().VoidPaymentAsync(w.School, later.PaymentId, TaxDb.UserA, new VoidPaymentRequest { VoidReason = "wrong amount" }, default)).Status);
            Assert.Equal(staff, await Staff());

            db.Exec($"update tb_students set first_name='Renamed' where student_id='{s}'");
            db.Exec($"update tb_schools set school_name='New Name School' where school_id='{w.School}'");
            db.Exec($"update tb_classes set class_name=class_name || ' X' where school_id='{w.School}'");
            db.Exec($"update tb_academic_years set year_name=year_name || ' X' where school_id='{w.School}'");
            db.Exec($"update tb_student_fee_dues set amount_due=1234, due_date=due_date + 3 where fee_due_id={tui}");
            db.Exec($"update tb_users set display_name='Someone Else' where user_id={TaxDb.UserA}");
            Assert.Equal(staff, await Staff());
            Assert.Equal(own, await Own());
        }

        [DbFact]
        public async Task The_students_own_reprint_hides_what_the_live_one_hid_and_a_voided_receipt_says_so()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZRB");
            var c = db.Scalar<long>($"insert into tb_fee_concessions (school_id, concession_name, concession_code, concession_type, value) values ('{w.School}', 'Sibling', 'SIB', 'PERCENTAGE', 10) returning concession_id");
            var taken = await B.Rec(db, w.School, s, B.Pay(tui, 400, apply: false, note: "waived for hardship", concession: c, reason: "second child"));
            var own = (await db.Payments().GetReceiptForStudentAsync(w.School, s, taken.PaymentId, default)).Data!;
            Assert.Null(own.LateFee); Assert.Null(own.ConcessionReason); Assert.Null(own.ConcessionAppliedByName);
            var staff = (await db.Payments().GetReceiptAsync(w.School, taken.PaymentId, default)).Data!;
            Assert.Equal(("second child", "WAIVED", "waived for hardship"), (staff.ConcessionReason, staff.LateFee!.Decision, staff.LateFee.Note));

            Assert.True((await db.Payments().VoidPaymentAsync(w.School, taken.PaymentId, TaxDb.UserA, new VoidPaymentRequest { VoidReason = "entered twice" }, default)).Status);
            var voided = (await db.Payments().GetReceiptAsync(w.School, taken.PaymentId, default)).Data!;
            Assert.Equal(("Voided", "entered twice"), (voided.Status, voided.VoidReason));
            Assert.NotNull(voided.VoidedAt);
            Assert.Equal(400m, voided.Lines.Single().PaidToDate);
        }

        [DbFact]
        public async Task A_payment_without_a_snapshot_is_still_worked_out_from_todays_data()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZRC");
            var first = await B.Rec(db, w.School, s, B.Pay(tui, 400));
            await B.Rec(db, w.School, s, B.Pay(tui, 100));
            db.Exec($"update tb_fee_payments set receipt_snapshot=null where payment_id={first.PaymentId}");
            var live = (await db.Payments().GetReceiptAsync(w.School, first.PaymentId, default)).Data!;
            Assert.Equal(500m, live.Lines.Single().PaidToDate);
        }
    }
}
