using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;
using B = smss_api_tests.LateFee5bTests;
using Kit = smss_api_tests.SchoolLedgerTests;

namespace smss_api_tests
{
    /// <summary>
    /// School finance stage 6: fee refunds, the earlier-month rule for voiding a fee receipt, and the salary-slip snapshot of script 36.
    /// The [DbFact] tests need scripts 33 to 36. A refund is money out of its own: the payment, its allocations, its receipt and the student's dues never change.
    /// </summary>
    public class FeeRefundTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121, Accountant = 120, OtherAdmin = TaxDb.UserB;
        private const string Emp = "GHS001EM001", Emp2 = "GHS001EM005";
        private static readonly DateOnly Today = SchoolClock.Today();
        private static DateOnly Day(int back) => Today.AddDays(-back);
        private static int FyOf(DateOnly d) => d.Month >= 4 ? d.Year : d.Year - 1;

        private static FeeRefundService Refunds(TaxDb db) => new(new FeeRefundRepository(db.Ctx()), NullLogger<FeeRefundService>.Instance);
        private static SchoolLedgerService Ledger(TaxDb db) => new(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance);
        private static SchoolFinanceReportService Reports(TaxDb db) =>
            new(new SchoolLedgerRepository(db.Ctx()), new SchoolPayrollRepository(db.Ctx()), Ledger(db), new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance),
                NullLogger<SchoolFinanceReportService>.Instance);

        private static FeeRefundRequest Req(decimal amount, DateOnly? date = null, string mode = "Cash", string? reason = "Fee paid twice", Guid? requestId = null, string? reference = null) =>
            new() { Amount = amount, Date = date ?? Today, PaymentMode = mode, Reason = reason, RequestId = requestId ?? Guid.NewGuid(), Reference = reference };

        private static async Task<FeeRefundDto> Refund(TaxDb db, long paymentId, decimal amount, DateOnly? date = null, string mode = "Cash", string school = School, long user = Admin)
        {
            var r = await Refunds(db).CreateAsync(school, paymentId, Req(amount, date, mode), user, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        /// <summary>A fee receipt of the given total, taken today (SQL, like the ledger tests), and its id.</summary>
        private static long Paid(TaxDb db, decimal fee, decimal late = 0, decimal tax = 0, DateOnly? day = null, bool voided = false)
        {
            Kit.Fee(db, day ?? Today, fee, late, tax, voided: voided);
            return db.Scalar<long>($"select max(payment_id) from tb_fee_payments where school_id = '{School}'");
        }

        private static string Fingerprint(TaxDb db, string school) => db.Scalar<string>($@"select md5(coalesce(string_agg(x, '|' order by x), '')) from (
            select p::text x from tb_fee_payments p where school_id='{school}' union all select a::text from tb_fee_payment_allocations a join tb_fee_payments p using(payment_id) where p.school_id='{school}'
            union all select d::text from tb_student_fee_dues d where school_id='{school}') q");

        private static string Json(object? o) => JsonSerializer.Serialize(o);

        private static List<string> Strings(TaxDb db, string sql)
        {
            var list = new List<string>();
            using var c = new Npgsql.NpgsqlConnection(db.Conn); c.Open();
            using var cmd = new Npgsql.NpgsqlCommand(sql, c);
            using var r = cmd.ExecuteReader();
            while (r.Read()) list.Add(r.GetString(0));
            return list;
        }

        // ------------------------------------------------------------------------------------------------ what a refund is
        [DbFact]
        public async Task A_refund_is_its_own_money_out_and_leaves_the_payment_the_allocations_the_dues_and_the_receipt_untouched()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZRF");
            var taken = await B.Rec(db, w.School, s, B.Pay(tui, 400));
            var before = Fingerprint(db, w.School);
            async Task<string> Receipt() => Json((await db.Payments().GetReceiptAsync(w.School, taken.PaymentId, default)).Data);
            var receipt = await Receipt();
            var dues = db.Dues(s);

            var refund = await Refund(db, taken.PaymentId, 150.25m, school: w.School);
            Assert.Equal(("Active", 150.25m, "Cash"), (refund.Status, refund.Amount, refund.PaymentMode));
            Assert.StartsWith($"RFD-{Today.Year}-0001", refund.VoucherNumber);
            Assert.Equal(taken.ReceiptNumber, refund.ReceiptNumber);
            Assert.Equal(taken.Amount - 150.25m, refund.PaymentRefundable);

            Assert.Equal(before, Fingerprint(db, w.School));                 // payment, allocations and dues: byte for byte
            Assert.Equal(dues, db.Dues(s));
            Assert.Equal(receipt, await Receipt());                          // the receipt reprints identically
            Assert.Equal(Json(taken), receipt);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_fee_payments where school_id='{w.School}' and status = 'Active'"));

            // the money out appears next to the receipt's money in
            var list = (await Ledger(db).GetTransactionsAsync(w.School, new LedgerQuery(Today.AddDays(-1), Today, null, null, null, null, null, false, 1, 100), default)).Data!;
            var line = Assert.Single(list.Items, x => x.SourceType == "REFUND");
            Assert.Equal(("OUT", 150.25m, refund.VoucherNumber, "Fee refund"), (line.Direction, line.Amount, line.VoucherNumber, line.CategoryName));
            Assert.Equal(taken.FeeAmount, list.ByType.Single(t => t.SourceType == "FEE").Amount);
            Assert.Equal(150.25m, list.MoneyOut);
        }

        [DbFact]
        public async Task The_request_is_checked_before_anything_is_saved()
        {
            using var db = new TaxDb();
            var id = Paid(db, 1000);
            async Task<(int, string)> Try(FeeRefundRequest r) { var a = await Refunds(db).CreateAsync(School, id, r, Admin, default); return (a.StatusCode, a.Message); }

            Assert.Equal(400, (await Try(Req(100, reason: null))).Item1);
            Assert.Equal(400, (await Try(Req(100, reason: "   "))).Item1);
            Assert.Contains("reason", (await Try(Req(100, reason: ""))).Item2, StringComparison.OrdinalIgnoreCase);
            Assert.Equal(400, (await Try(Req(0))).Item1);
            Assert.Equal(400, (await Try(Req(-5))).Item1);
            Assert.Equal(400, (await Try(Req(10.123m))).Item1);
            Assert.Equal(400, (await Try(Req(100, date: Today.AddDays(1)))).Item1);              // no future dates
            Assert.Equal(400, (await Try(Req(100, date: Day(1)))).Item1);                        // not before the payment
            Assert.Equal(400, (await Try(Req(100, mode: "Barter"))).Item1);
            var noDate = Req(100); noDate.Date = null;
            Assert.Equal(400, (await Try(noDate)).Item1);
            var noRequest = Req(100); noRequest.RequestId = null;
            Assert.Equal(400, (await Try(noRequest)).Item1);
            Assert.Equal(0, db.Scalar<int>("select count(*) from tb_fee_refunds"));
        }

        [DbFact]
        public async Task The_same_submit_sent_twice_is_one_refund()
        {
            using var db = new TaxDb();
            var id = Paid(db, 1000);
            var request = Guid.NewGuid();
            var first = await Refunds(db).CreateAsync(School, id, Req(400, requestId: request), Admin, default);
            var again = await Refunds(db).CreateAsync(School, id, Req(400, requestId: request), Admin, default);
            Assert.Equal((201, 200), (first.StatusCode, again.StatusCode));
            Assert.Equal(first.Data!.RefundId, again.Data!.RefundId);
            Assert.Equal(1, db.Scalar<int>("select count(*) from tb_fee_refunds"));
            // the request id belongs to one payment
            var other = Paid(db, 500);
            Assert.Equal(409, (await Refunds(db).CreateAsync(School, other, Req(100, requestId: request), Admin, default)).StatusCode);
        }

        // ------------------------------------------------------------------------------------------------ the cap
        [DbFact]
        public async Task Partial_refunds_add_up_and_never_pass_the_payment_total_including_the_late_fee_and_tax()
        {
            using var db = new TaxDb();
            var id = Paid(db, 1000, late: 50.05m, tax: 18.01m);   // total 1068.06
            await Refund(db, id, 400);
            var second = await Refund(db, id, 350.50m);
            var tooMuch = await Refunds(db).CreateAsync(School, id, Req(317.57m), Admin, default);   // 1068.06 - 750.50 = 317.56
            Assert.Equal(409, tooMuch.StatusCode);
            Assert.Contains("317.56", tooMuch.Message);

            var last = await Refund(db, id, 317.56m);
            Assert.Equal(0m, last.PaymentRefundable);
            Assert.Equal(1068.06m, db.Scalar<decimal>($"select sum(amount) from tb_fee_refunds where payment_id = {id} and status = 'Active'"));
            var full = await Refunds(db).CreateAsync(School, id, Req(0.01m), Admin, default);
            Assert.Equal(409, full.StatusCode);
            Assert.Contains("in full", full.Message);

            // voiding one refund gives its room back, and only that much
            Assert.True((await Refunds(db).VoidAsync(School, second.RefundId, new FinanceVoidRequest { Reason = "wrong mode" }, Admin, default)).Status);
            Assert.Equal(409, (await Refunds(db).CreateAsync(School, id, Req(350.51m), Admin, default)).StatusCode);
            Assert.True((await Refunds(db).CreateAsync(School, id, Req(350.50m), Admin, default)).Status);
            // vouchers are numbered per school in order and never reused
            Assert.Equal(new[] { 1, 2, 3, 4 }.Select(n => $"RFD-{Today.Year}-{n:D4}"), Strings(db, "select voucher_number from tb_fee_refunds order by refund_id"));
        }

        [DbFact]
        public async Task A_payment_with_nothing_paid_and_a_voided_payment_cannot_be_refunded()
        {
            using var db = new TaxDb();
            var voided = Paid(db, 500, voided: true);
            var gone = await Refunds(db).CreateAsync(School, voided, Req(10), Admin, default);
            Assert.Equal(409, gone.StatusCode);
            Assert.Contains("voided", gone.Message);
            Assert.Equal(404, (await Refunds(db).CreateAsync(School, 999999, Req(10), Admin, default)).StatusCode);
            Assert.Equal(0, db.Scalar<int>("select count(*) from tb_fee_refunds"));
        }

        [DbFact]
        public async Task Eight_refunds_at_once_never_pass_the_payment_total()
        {
            using var db = new TaxDb();
            var id = Paid(db, 1000);
            var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(async () => await Refunds(db).CreateAsync(School, id, Req(200), Admin, default))));
            Assert.Equal(5, results.Count(r => r.StatusCode == 201));
            Assert.Equal(3, results.Count(r => r.StatusCode == 409));
            Assert.Equal(1000m, db.Scalar<decimal>($"select sum(amount) from tb_fee_refunds where payment_id = {id} and status = 'Active'"));
            // five different vouchers, in order, none twice
            Assert.Equal(Enumerable.Range(1, 5).Select(n => $"RFD-{Today.Year}-{n:D4}"), Strings(db, "select voucher_number from tb_fee_refunds order by voucher_number"));
        }

        [DbFact]
        public async Task A_refund_and_a_void_of_the_same_payment_at_once_end_in_one_state_never_both()
        {
            for (var round = 0; round < 3; round++)
            {
                using var db = new TaxDb();
                var id = Paid(db, 1000);
                var refund = Task.Run(async () => await Refunds(db).CreateAsync(School, id, Req(100), Admin, default));
                var voided = Task.Run(async () => await db.Payments().VoidPaymentAsync(School, id, Admin, new VoidPaymentRequest { VoidReason = "wrong student" }, default, true));
                await Task.WhenAll(refund, voided);
                var activeRefunds = db.Scalar<int>($"select count(*) from tb_fee_refunds where payment_id = {id} and status = 'Active'");
                var paymentStatus = db.Scalar<string>($"select status from tb_fee_payments where payment_id = {id}");
                // either the refund was recorded (and the void refused) or the payment was voided (and the refund refused): money never leaves the books twice
                Assert.False(activeRefunds > 0 && paymentStatus == "Voided", $"round {round}: refunded money of a voided payment");
                Assert.Equal(activeRefunds == 1, voided.Result.StatusCode == 409);
                Assert.Equal(paymentStatus == "Voided", refund.Result.StatusCode == 409);
            }
        }

        // ------------------------------------------------------------------------------------------------ voids
        [DbFact]
        public async Task A_payment_with_an_active_refund_cannot_be_voided_until_the_refund_is()
        {
            using var db = new TaxDb();
            var (w, s, tui, _) = await B.World(db, "ZRV");
            var taken = await B.Rec(db, w.School, s, B.Pay(tui, 400));
            var refund = await Refund(db, taken.PaymentId, 100, school: w.School);
            var before = Fingerprint(db, w.School);

            var blocked = await db.Payments().VoidPaymentAsync(w.School, taken.PaymentId, TaxDb.UserA, new VoidPaymentRequest { VoidReason = "wrong student" }, default, true);
            Assert.Equal(409, blocked.StatusCode);
            Assert.Contains("Void the refund first", blocked.Message);
            Assert.Contains(taken.ReceiptNumber, blocked.Message);
            Assert.Equal(before, Fingerprint(db, w.School));

            // a refund is voided by a reason; it frees the payment, and the payment's own void then works as always
            Assert.Equal(400, (await Refunds(db).VoidAsync(w.School, refund.RefundId, new FinanceVoidRequest { Reason = " " }, TaxDb.UserA, default)).StatusCode);
            var voidedRefund = await Refunds(db).VoidAsync(w.School, refund.RefundId, new FinanceVoidRequest { Reason = "Entered for the wrong payment" }, TaxDb.UserA, default);
            Assert.True(voidedRefund.Status, voidedRefund.Message);
            Assert.Equal(("Voided", "Entered for the wrong payment"), (voidedRefund.Data!.Status, voidedRefund.Data.VoidReason));
            Assert.Equal(404, (await Refunds(db).VoidAsync(w.School, refund.RefundId, new FinanceVoidRequest { Reason = "again" }, TaxDb.UserA, default)).StatusCode);
            var ok = await db.Payments().VoidPaymentAsync(w.School, taken.PaymentId, TaxDb.UserA, new VoidPaymentRequest { VoidReason = "wrong student" }, default, true);
            Assert.True(ok.Status, ok.Message);
            Assert.Equal(0, db.Dues(s).Sum(d => d.Paid));

            // and the voided payment can't be refunded afterwards
            Assert.Equal(409, (await Refunds(db).CreateAsync(w.School, taken.PaymentId, Req(10), TaxDb.UserA, default)).StatusCode);
        }

        [DbFact]
        public async Task A_receipt_dated_in_an_earlier_month_is_voided_only_by_a_school_admin_with_a_reason()
        {
            using var db = new TaxDb();
            var firstOfMonth = new DateOnly(Today.Year, Today.Month, 1);
            var old = Paid(db, 300, day: firstOfMonth.AddDays(-1));
            var current = Paid(db, 200);

            // an Accountant: this month's receipt yes, last month's no (the service default is the safe side)
            var refused = await db.Payments().VoidPaymentAsync(School, old, Accountant, new VoidPaymentRequest { VoidReason = "typo" }, default, isSchoolAdmin: false);
            Assert.Equal(403, refused.StatusCode);
            Assert.Contains("School Admin", refused.Message);
            Assert.Equal(403, (await db.Payments().VoidPaymentAsync(School, old, Accountant, new VoidPaymentRequest { VoidReason = "typo" }, default)).StatusCode);
            Assert.Equal("Active", db.Scalar<string>($"select status from tb_fee_payments where payment_id = {old}"));
            Assert.Equal(200, (await db.Payments().VoidPaymentAsync(School, current, Accountant, new VoidPaymentRequest { VoidReason = "typo" }, default)).StatusCode);

            // the reason is needed for everyone, and the School Admin may void the old one
            Assert.Equal(400, (await db.Payments().VoidPaymentAsync(School, old, Admin, new VoidPaymentRequest { VoidReason = " " }, default, true)).StatusCode);
            Assert.Equal(200, (await db.Payments().VoidPaymentAsync(School, old, Admin, new VoidPaymentRequest { VoidReason = "entered twice" }, default, true)).StatusCode);
        }

        [DbFact]
        public async Task The_void_button_of_the_fee_payment_endpoint_passes_the_callers_role_on()
        {
            using var db = new TaxDb();
            var old = Paid(db, 300, day: new DateOnly(Today.Year, Today.Month, 1).AddDays(-1));
            async Task<int> Void(string role, long user)
            {
                var controller = new FeePaymentController(db.Payments())
                {
                    ControllerContext = new ControllerContext
                    {
                        HttpContext = new DefaultHttpContext
                        {
                            User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, user.ToString()), new Claim("school_id", School), new Claim(ClaimTypes.Role, role) }, "test"))
                        }
                    }
                };
                return Assert.IsType<ObjectResult>(await controller.VoidPayment(old, new VoidPaymentRequest { VoidReason = "entered twice" }, default)).StatusCode!.Value;
            }
            Assert.Equal(403, await Void("Accountant", Accountant));
            Assert.Equal(403, await Void("Teacher", 1));
            Assert.Equal(200, await Void("School Admin", Admin));
        }

        // ------------------------------------------------------------------------------------------------ who may
        [Fact]
        public async Task Only_the_school_admin_records_or_voids_a_refund_and_the_accountant_may_read_the_list()
        {
            var type = typeof(SchoolFinanceRefundsController);
            foreach (var role in new[] { "School Admin", "Accountant", "Principal", "Teacher", "Student", "Guardian", "Admission Staff", "Store Keeper", "Super Admin", "Driver" })
            {
                foreach (var name in new[] { nameof(SchoolFinanceRefundsController.CreateRefund), nameof(SchoolFinanceRefundsController.VoidRefund) })
                {
                    var outcome = await EndpointRoleMatrixTests.TryAsync(type, type.GetMethod(name)!, role);
                    Assert.True(role == "School Admin" ? outcome == "REACHES" : outcome == "403", $"{name} {role}: {outcome}");
                }
                foreach (var name in new[] { nameof(SchoolFinanceRefundsController.GetRefunds), nameof(SchoolFinanceRefundsController.GetRefund) })
                {
                    var outcome = await EndpointRoleMatrixTests.TryAsync(type, type.GetMethod(name)!, role);
                    Assert.True(role is "School Admin" or "Accountant" ? outcome == "REACHES" : outcome == "403", $"{name} {role}: {outcome}");
                }
            }
        }

        [DbFact]
        public async Task Another_schools_payment_and_refund_are_not_found_and_its_lists_stay_apart()
        {
            using var db = new TaxDb();
            var id = Paid(db, 1000);
            var refund = await Refund(db, id, 100);

            Assert.Equal(404, (await Refunds(db).CreateAsync(OtherSchool, id, Req(10), OtherAdmin, default)).StatusCode);
            Assert.Equal(404, (await Refunds(db).VoidAsync(OtherSchool, refund.RefundId, new FinanceVoidRequest { Reason = "x" }, OtherAdmin, default)).StatusCode);
            Assert.Equal(404, (await Refunds(db).GetAsync(OtherSchool, refund.RefundId, default)).StatusCode);
            Assert.Empty((await Refunds(db).ListAsync(OtherSchool, null, null, null, null, null, null, 1, 50, default)).Data!.Items);
            Assert.Equal(404, (await Refunds(db).CreateAsync(OtherSchool, 999999, Req(10), OtherAdmin, default)).StatusCode);
            var list = await Ledger(db).GetTransactionsAsync(OtherSchool, new LedgerQuery(Day(5), Today, null, null, null, null, null, true, 1, 100), default);
            Assert.DoesNotContain(list.Data!.Items, x => x.SourceType == "REFUND");
            Assert.Equal(0m, (await Reports(db).GetSummaryAsync(OtherSchool, new FinanceReportQuery("financial", FyOf(Today), null), true, default)).Data!.Totals.Refunds);
            // the database refuses a cross-school link by itself
            var bad = Assert.ThrowsAny<Npgsql.PostgresException>(() => db.Exec($@"insert into tb_fee_refunds (school_id, payment_id, student_id, amount, refund_date, payment_mode, reason, voucher_number, request_id, recorded_by)
                select '{OtherSchool}', {id}, student_id, 1, current_date, 'Cash', 'x', 'RFD-X', gen_random_uuid(), {OtherAdmin} from tb_fee_payments where payment_id = {id}"));
            Assert.Contains("fk_tb_fee_refunds_payment", bad.ConstraintName);
            // and one school's refund list shows its own refund, with its student and receipt
            var mine = Assert.Single((await Refunds(db).ListAsync(School, null, null, null, null, null, null, 1, 50, default)).Data!.Items);
            Assert.Equal((refund.VoucherNumber, 100m), (mine.VoucherNumber, mine.Amount));
        }

        // ------------------------------------------------------------------------------------------------ money out everywhere
        [DbFact]
        public async Task The_ledger_the_cash_book_the_reports_and_the_dashboards_agree_with_the_refund_table_to_the_paisa_and_leave_voided_refunds_out()
        {
            using var db = new TaxDb();
            var a = Paid(db, 1000, late: 20.20m, tax: 5.05m);
            var b = Paid(db, 700.70m);
            await Kit.Book(db, FinanceRules.Expense, 120.40m, Day(1));
            await Refund(db, a, 250.25m, mode: "Cash");
            await Refund(db, b, 100.10m, mode: "UPI");
            var gone = await Refund(db, a, 30.03m, mode: "Cash");
            Assert.True((await Refunds(db).VoidAsync(School, gone.RefundId, new FinanceVoidRequest { Reason = "mistake" }, Admin, default)).Status);

            decimal Source(string where = "") => db.Scalar<decimal>($"select coalesce(sum(amount), 0) from tb_fee_refunds where school_id = '{School}' and status = 'Active' {where}");
            Assert.Equal(350.35m, Source());

            // transactions list: the refunds are money OUT, the voided one only when asked for
            var list = (await Ledger(db).GetTransactionsAsync(School, new LedgerQuery(Day(5), Today, "REFUND", null, null, null, null, false, 1, 100), default)).Data!;
            Assert.Equal((2, 350.35m), (list.TotalCount, list.MoneyOut));
            Assert.All(list.Items, x => Assert.Equal("OUT", x.Direction));
            Assert.Equal(3, (await Ledger(db).GetTransactionsAsync(School, new LedgerQuery(Day(5), Today, "REFUND", null, null, null, null, true, 1, 100), default)).Data!.TotalCount);
            var all = (await Ledger(db).GetTransactionsAsync(School, new LedgerQuery(Day(5), Today, null, null, null, null, null, false, 1, 100), default)).Data!;
            Assert.Equal(Source() + 120.40m, all.MoneyOut);
            Assert.Equal(1000m + 700.70m, all.ByType.Single(t => t.SourceType == "FEE").Amount);            // the fee lines are what they were

            // cash book: only the Cash refund is cash paid; the UPI one is in its mode's line
            var book = (await Ledger(db).GetCashBookAsync(School, Today, true, default)).Data!;
            Assert.Equal(Source("and payment_mode = 'Cash'"), book.CashPaid);
            Assert.Equal(Source("and payment_mode = 'UPI'"), book.OtherModes.Single(m => m.PaymentMode == "UPI").Paid);
            Assert.Contains(book.Entries, x => x.SourceType == "REFUND" && x.Amount == 250.25m);

            // reports: a line of its own, inside total expense and net, in the months and the categories
            var summary = (await Reports(db).GetSummaryAsync(School, new FinanceReportQuery("financial", FyOf(Today), null), true, default)).Data!;
            var t = summary.Totals;
            Assert.Equal(Source(), t.Refunds);
            Assert.Equal(t.Salaries + t.Expenses + t.Refunds, t.TotalExpense);
            Assert.Equal(t.TotalIncome - t.TotalExpense, t.Net);
            Assert.Equal(t.Refunds, summary.Months!.Sum(m => m.Refunds));
            Assert.Equal(t.TotalExpense, summary.Months!.Sum(m => m.TotalExpense));
            Assert.Equal(t.TotalExpense, summary.Categories!.Where(c => c.Direction == "OUT").Sum(c => c.Amount));
            Assert.Equal(350.35m, summary.Categories!.Single(c => c.SourceType == "REFUND").Amount);
            Assert.Equal(1000m + 700.70m, t.Fees);

            // the Accountant's finance dashboard
            var d = (await Reports(db).GetDashboardAsync(School, Admin, true, default)).Data!;
            Assert.Empty(d.PartsUnavailable);
            Assert.Equal(Source() + (Day(1).Month == Today.Month ? 120.40m : 0), d.MonthOut);
            Assert.Equal(Source(), d.TodayOut);

            // the School Admin's: expenses this month take the refunds, and the net falls by them
            var c = db.Ctx();
            var dash = (await new SchoolAdminDashboardService(new SchoolAdminDashboardRepository(c), new SchoolDashboardRepository(c), NullLogger<SchoolAdminDashboardService>.Instance,
                ledger: new SchoolLedgerRepository(c)).GetAsync(School, default, null, null)).Data!;
            var monthList = (await Ledger(db).GetTransactionsAsync(School, new LedgerQuery(dash.MonthStart, dash.MonthEnd < Today ? dash.MonthEnd : Today, null, null, null, null, null, false, 1, 100), default)).Data!;
            Assert.Equal((monthList.MoneyOut, monthList.MoneyIn - monthList.MoneyOut), (dash.ExpensesThisMonth!.Value, dash.Money!.NetThisMonth));
            Assert.True(dash.ExpensesThisMonth >= Source());
        }

        [DbFact]
        public async Task A_principal_still_gets_totals_only_and_the_salary_dash_rule_holds_with_refunds_in_the_period()
        {
            using var db = new TaxDb();
            var day = Day(2);
            if (FyOf(Day(1)) != FyOf(day)) return;   // the two days straddle 31 March
            var id = Paid(db, 1000, day: Day(2));
            await Refund(db, id, 200.20m, date: Day(1));
            async Task<FinanceSummaryDto> Principal() => (await Reports(db).GetSummaryAsync(School, new FinanceReportQuery("financial", FyOf(day), null), false, default)).Data!;

            await Kit.Salary(db, 70033.07m, day, employee: Emp);
            await Kit.Salary(db, 41111.13m, day, employee: Emp2);
            var p = await Principal();
            Assert.False(p.Detailed);
            Assert.Null(p.Months); Assert.Null(p.Categories);
            Assert.Equal(200.20m, p.Totals.Refunds);                                      // refunds hold no salary: shown
            Assert.Null(p.Totals.Salaries); Assert.Null(p.Totals.TotalExpense); Assert.Null(p.Totals.Net);   // two payments: the "—" rule, unchanged
            var json = JsonSerializer.Serialize(p, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            foreach (var secret in new[] { "70033", "41111", "SAL-", Emp, Emp2, "RFD-" }) Assert.DoesNotContain(secret, json);

            var third = db.Scalar<string>($"select min(employee_id) from tb_employees where school_id = '{School}' and employee_id not in ('{Emp}', '{Emp2}')");
            await Kit.Salary(db, 30000.30m, day, employee: third);
            var three = await Principal();
            Assert.Equal(141144.50m, three.Totals.Salaries);
            Assert.Equal(141144.50m + 200.20m, three.Totals.TotalExpense);
            Assert.Equal(three.Totals.TotalIncome - three.Totals.TotalExpense, three.Totals.Net);
        }
    }
}
