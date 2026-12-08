using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using System.Reflection;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// School finance stage 4: the transactions list (a read over fee, salary, expense and income tables) and the daily cash book.
    /// The [DbFact] tests need a template with scripts 33 and 34. Fee receipts are inserted by SQL: the fee payment write path is not part of this stage.
    /// </summary>
    public class SchoolLedgerTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121, Accountant = 120, OtherAdmin = TaxDb.UserB;
        private const string Emp = "GHS001EM001", Student = "GHS001ST001";
        private static readonly DateOnly Today = SchoolClock.Today();
        private static DateOnly Day(int back) => Today.AddDays(-back);

        private static SchoolLedgerService Ledger(TaxDb db) => new(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance);
        private static FinanceEntryService Entries(TaxDb db) => new(new SchoolFinanceBookRepository(db.Ctx()), Fake.Of<IFileStorageService>(), NullLogger<FinanceEntryService>.Instance);
        private static FinanceCategoryService Categories(TaxDb db) => new(new SchoolFinanceBookRepository(db.Ctx()), NullLogger<FinanceCategoryService>.Instance);

        private static int _receipt;

        /// <summary>A fee receipt taken at 10:00 India time on the day (or at the given UTC instant).</summary>
        internal static void Fee(TaxDb db, DateOnly day, decimal fee, decimal late = 0, decimal tax = 0, string mode = "Cash", bool voided = false, string? atUtc = null)
        {
            var n = Interlocked.Increment(ref _receipt);
            string N(decimal d) => d.ToString(System.Globalization.CultureInfo.InvariantCulture);
            var lateColumns = late > 0 ? $"'APPLIED', {Admin}, '{{}}'::jsonb" : "null, null, null";
            var voidColumns = voided ? $"'Voided', {Admin}, now(), 'test'" : "'Active', null, null, null";
            db.Exec($@"insert into tb_fee_payments (student_id, school_id, payment_date, amount, payment_mode, receipt_number, collected_by, fee_amount, tax_amount, late_fee_amount,
                          late_fee_decision, late_fee_decided_by, late_fee_rule_snapshot, status, voided_by, voided_at, void_reason)
                       values ('{Student}', '{School}', '{atUtc ?? $"{day:yyyy-MM-dd} 04:30:00+00"}', {N(fee + late + tax)}, '{mode}', 'T-{n:D5}', {Admin}, {N(fee)}, {N(tax)}, {N(late)},
                          {lateColumns}, {voidColumns})");
        }

        internal static async Task<FinanceEntryDto> Book(TaxDb db, string kind, decimal amount, DateOnly day, string mode = "Cash", string school = School)
        {
            var category = (await Categories(db).GetAsync(school, kind, default)).Data![0].CategoryId;
            var r = await Entries(db).CreateAsync(school, kind, new FinanceEntryRequest
            {
                Date = day, CategoryId = category, Amount = amount, Description = $"{kind} of {amount}", Party = "Someone", PaymentMode = mode, RequestId = Guid.NewGuid()
            }, school == School ? Admin : OtherAdmin, true, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        internal static async Task VoidEntry(TaxDb db, string kind, long id) =>
            Assert.True((await Entries(db).VoidAsync(School, kind, id, new FinanceVoidRequest { Reason = "test" }, Admin, true, default)).Status);

        internal static async Task<SalaryPaymentDto> Salary(TaxDb db, decimal amount, DateOnly day, string mode = "Cash", string employee = Emp)
        {
            db.Exec($@"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null,
                       status_id = (select sid from lut_status where sname='Active' and stype='general status'),
                       employment_status_id = (select employment_status_id from lut_employment_status where status_code='ACTIVE') where employee_id = '{employee}'");
            var salaries = new EmployeeSalaryService(new SchoolPayrollRepository(db.Ctx()), NullLogger<EmployeeSalaryService>.Instance);
            await salaries.AddRevisionAsync(School, employee, new SalaryRevisionRequest { MonthlyAmount = amount, EffectiveFrom = new DateOnly(2020, 1, 1) }, Admin, default);
            var month = new DateOnly(Today.Year, Today.Month, 1).AddMonths(-1);
            var r = await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance).PayAsync(School,
                new PaySalaryRequest { EmployeeId = employee, Month = month.Month, Year = month.Year, Amount = amount, PaymentDate = day, PaymentMode = mode }, Admin, true, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static LedgerQuery Query(DateOnly? from = null, DateOnly? to = null, string? type = null, string? direction = null, string? mode = null,
            long? category = null, string? search = null, bool voided = false, int page = 1, int size = 100) =>
            new(from ?? Day(60), to ?? Today, type, direction, mode, category, search, voided, page, size);

        private static async Task<LedgerPageDto> List(TaxDb db, LedgerQuery q, string school = School)
        {
            var r = await Ledger(db).GetTransactionsAsync(school, q, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static async Task<CashBookDto> CashBook(TaxDb db, DateOnly day, string school = School)
        {
            var r = await Ledger(db).GetCashBookAsync(school, day, true, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        internal static async Task<CashTransferDto> Transfer(TaxDb db, string direction, decimal amount, DateOnly day)
        {
            var r = await Ledger(db).AddTransferAsync(School, new CashTransferRequest { Date = day, Direction = direction, Amount = amount, RequestId = Guid.NewGuid() }, Admin, true, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        internal static async Task Mixed(TaxDb db)
        {
            Fee(db, Day(3), 1000.10m, late: 50.05m, tax: 18.01m);
            Fee(db, Day(2), 500.25m, mode: "UPI");
            Fee(db, Day(2), 999.99m, tax: 1.11m, voided: true);
            await Salary(db, 700.33m, Day(2));
            await Book(db, FinanceRules.Expense, 120.40m, Day(1));
            await VoidEntry(db, FinanceRules.Expense, (await Book(db, FinanceRules.Expense, 77.77m, Day(1))).EntryId);
            await Book(db, FinanceRules.Income, 60.60m, Day(1), "Cheque");
            await VoidEntry(db, FinanceRules.Income, (await Book(db, FinanceRules.Income, 88.88m, Day(1))).EntryId);
        }

        [DbFact]
        public async Task The_list_agrees_with_the_source_tables_to_the_paisa_and_voided_money_is_never_counted()
        {
            using var db = new TaxDb();
            await Mixed(db);
            var d = await List(db, Query());
            decimal Of(string type) => d.ByType.Where(t => t.SourceType == type).Sum(t => t.Amount);
            decimal Source(string column, string table) => db.Scalar<decimal>($"select coalesce(sum({column}), 0) from {table} where school_id = '{School}' and status = 'Active'");

            Assert.Equal(Source("fee_amount", "tb_fee_payments"), Of("FEE"));
            Assert.Equal(Source("late_fee_amount", "tb_fee_payments"), Of("LATE_FEE"));
            Assert.Equal(Source("tax_amount", "tb_fee_payments"), Of("FEE_TAX"));
            Assert.Equal(Source("amount", "tb_salary_payments"), Of("SALARY"));
            Assert.Equal(Source("amount", "tb_school_expenses"), Of("EXPENSE"));
            Assert.Equal(Source("amount", "tb_school_incomes"), Of("INCOME"));
            Assert.Equal(Source("amount", "tb_fee_payments") + Source("amount", "tb_school_incomes"), d.MoneyIn);
            Assert.Equal(Source("amount", "tb_salary_payments") + Source("amount", "tb_school_expenses"), d.MoneyOut);
            Assert.Equal((1629.01m, 820.73m, 808.28m), (d.MoneyIn, d.MoneyOut, d.Net));
            Assert.Equal(d.MoneyIn, d.Items.Where(i => i.Direction == "IN").Sum(i => i.Amount));
            Assert.Equal(d.MoneyOut, d.Items.Where(i => i.Direction == "OUT").Sum(i => i.Amount));
            Assert.All(d.Items, i => Assert.Equal("Active", i.Status));

            // a receipt's fee, late fee and tax are separate lines under the one receipt number
            var receipt = d.Items.Where(i => i.Amount is 1000.10m or 50.05m or 18.01m).ToList();
            Assert.Equal(new[] { "FEE", "FEE_TAX", "LATE_FEE" }, receipt.Select(i => i.SourceType).Order());
            Assert.Single(receipt.Select(i => i.VoucherNumber).Distinct());

            // asking to see voided lines adds the rows, not the money
            var all = await List(db, Query(voided: true));
            Assert.Equal(d.TotalCount + 4, all.TotalCount);   // the voided receipt is two lines
            Assert.Equal((d.MoneyIn, d.MoneyOut), (all.MoneyIn, all.MoneyOut));
        }

        [DbFact]
        public async Task Filters_paging_and_bad_input()
        {
            using var db = new TaxDb();
            await Mixed(db);
            var all = await List(db, Query());
            var seen = new List<LedgerLineDto>();
            for (var page = 1; page <= 10; page++)
            {
                var p = await List(db, Query(page: page, size: 2));
                Assert.Equal((all.TotalCount, all.MoneyIn, all.MoneyOut), (p.TotalCount, p.MoneyIn, p.MoneyOut));   // totals are of the filter, not the page
                seen.AddRange(p.Items);
            }
            Assert.Equal(all.TotalCount, seen.Count);
            Assert.Equal(seen.Count, seen.Select(i => (i.SourceType, i.SourceId)).Distinct().Count());

            Assert.Equal(700.33m, (await List(db, Query(type: "salary"))).MoneyOut);
            Assert.Equal(0m, (await List(db, Query(direction: "OUT"))).MoneyIn);
            Assert.Equal(500.25m, (await List(db, Query(mode: "upi"))).MoneyIn);
            Assert.Equal(1068.16m, (await List(db, Query(from: Day(3), to: Day(3)))).MoneyIn);
            var category = (await Categories(db).GetAsync(School, "EXPENSE", default)).Data![0].CategoryId;
            Assert.Equal((1, 120.40m), ((await List(db, Query(category: category))).TotalCount, (await List(db, Query(category: category))).MoneyOut));
            Assert.Equal(60.60m, (await List(db, Query(search: "INCOME of 60"))).MoneyIn);

            // no dates = this month so far
            var now = await List(db, new LedgerQuery(null, null, null, null, null, null, null, false, 1, 25));
            Assert.Equal((new DateOnly(Today.Year, Today.Month, 1), Today), (now.From, now.To));

            foreach (var bad in new[] { Query(from: Today, to: Day(1)), Query(from: Today.AddMonths(-61)), Query(type: "REFUNDS"), Query(direction: "UP"), Query(mode: "Barter") })
                Assert.Equal(400, (await Ledger(db).GetTransactionsAsync(School, bad, default)).StatusCode);
        }

        [DbFact]
        public async Task A_fee_belongs_to_the_india_day_of_its_receipt()
        {
            using var db = new TaxDb();
            Fee(db, Day(5), 10, atUtc: $"{Day(5):yyyy-MM-dd} 19:00:00+00");   // 00:30 the next day in India
            Assert.Equal(0, (await List(db, Query(Day(5), Day(5)))).TotalCount);
            Assert.Equal(1, (await List(db, Query(Day(4), Day(4)))).TotalCount);
        }

        [DbFact]
        public async Task A_line_voided_after_the_period_is_announced()
        {
            using var db = new TaxDb();
            var day = new DateOnly(Today.Year, Today.Month, 1).AddDays(-1);
            var e = await Book(db, FinanceRules.Expense, 40, day);
            Assert.Equal(0, (await List(db, Query(day, day))).VoidedAfterPeriodCount);
            await VoidEntry(db, FinanceRules.Expense, e.EntryId);
            var after = await List(db, Query(day, day));
            Assert.Equal((1, 0m, 0), (after.VoidedAfterPeriodCount, after.MoneyOut, after.TotalCount));
        }

        [DbFact]
        public async Task Another_school_sees_none_of_it()
        {
            using var db = new TaxDb();
            await Mixed(db);
            await Book(db, FinanceRules.Expense, 5, Today, school: OtherSchool);
            var theirs = await List(db, Query(), OtherSchool);
            Assert.All(theirs.Items, i => Assert.True(i.SourceType is "EXPENSE" or "FEE" or "LATE_FEE" or "FEE_TAX" or "INCOME" or "SALARY"));
            var schoolAVouchers = (await List(db, Query())).Items.Where(i => i.SourceType.StartsWith("FEE")).Select(i => i.VoucherNumber).ToHashSet();
            Assert.DoesNotContain(theirs.Items, i => schoolAVouchers.Contains(i.VoucherNumber) || i.Amount is 1000.10m or 700.33m or 120.40m or 60.60m);
            Assert.Null((await CashBook(db, Today, OtherSchool)).OpeningBalance);

            var t = await Transfer(db, SchoolLedgerService.CashToBank, 10, Today);
            Assert.Equal(404, (await Ledger(db).VoidTransferAsync(OtherSchool, t.TransferId, new FinanceVoidRequest { Reason = "x" }, OtherAdmin, true, default)).StatusCode);
            Assert.Empty((await CashBook(db, Today, OtherSchool)).Transfers);
        }

        // ---------------------------------------------------------------- cash book
        [DbFact]
        public async Task The_cash_book_carries_the_opening_balance_forward_with_cash_and_transfers_only()
        {
            using var db = new TaxDb();
            var unset = await CashBook(db, Today);
            Assert.Equal((null, null, null), (unset.OpeningDate, unset.OpeningBalance, unset.ClosingBalance));   // never 0

            Assert.True((await Ledger(db).SaveSettingsAsync(School, new FinanceSettingsRequest { OpeningCash = 1000.50m, OpeningDate = Day(5) }, Admin, default)).Status);
            Fee(db, Day(6), 9999);                                  // before the opening date: already inside the opening cash
            Fee(db, Day(5), 100.25m, tax: 4.75m);
            Fee(db, Day(5), 300, mode: "UPI");                      // not cash
            Fee(db, Day(5), 50, voided: true);
            await Book(db, FinanceRules.Expense, 25.50m, Day(5));
            await Transfer(db, SchoolLedgerService.CashToBank, 600, Day(5));
            var gone = await Transfer(db, SchoolLedgerService.CashToBank, 1, Day(5));
            Assert.True((await Ledger(db).VoidTransferAsync(School, gone.TransferId, new FinanceVoidRequest { Reason = "twice" }, Admin, true, default)).Status);

            var first = await CashBook(db, Day(5));
            Assert.Equal((1000.50m, 105.00m, 25.50m, 600m, 0m, 480.00m), (first.OpeningBalance, first.CashReceived, first.CashPaid, first.Deposited, first.Withdrawn, first.ClosingBalance));
            Assert.Equal(2, first.Transfers.Count);                  // the voided one is shown
            Assert.DoesNotContain(first.Entries, e => e.Amount is 300 or 50);
            var upi = Assert.Single(first.OtherModes);
            Assert.Equal(("UPI", 300m, 0m), (upi.PaymentMode, upi.Received, upi.Paid));

            await Salary(db, 200, Day(3));
            await Transfer(db, SchoolLedgerService.BankToCash, 50, Day(2));
            await Book(db, FinanceRules.Income, 20, Day(2));
            Assert.Equal(480.00m, (await CashBook(db, Day(4))).ClosingBalance);   // a quiet day
            var third = await CashBook(db, Day(2));
            Assert.Equal((280.00m, 20m, 0m, 50m, 350.00m), (third.OpeningBalance, third.CashReceived, third.CashPaid, third.Withdrawn, third.ClosingBalance));
            Assert.Equal(350.00m, (await CashBook(db, Today)).OpeningBalance);

            Assert.Null((await CashBook(db, Day(6))).OpeningBalance);             // before the opening date
            Assert.Equal(400, (await Ledger(db).GetCashBookAsync(School, Today.AddDays(1), true, default)).StatusCode);

            // more banked than was in hand shows as a negative balance, it is not hidden
            await Transfer(db, SchoolLedgerService.CashToBank, 1000, Today);
            Assert.Equal(-650.00m, (await CashBook(db, Today)).ClosingBalance);
        }

        [DbFact]
        public async Task Opening_balance_input_is_checked_and_replaced_not_duplicated()
        {
            using var db = new TaxDb();
            Task<ApiResponse<FinanceSettingsDto>> Save(decimal cash, DateOnly day) => Ledger(db).SaveSettingsAsync(School, new FinanceSettingsRequest { OpeningCash = cash, OpeningDate = day }, Admin, default);
            Assert.Equal(400, (await Save(-1, Today)).StatusCode);
            Assert.Equal(400, (await Save(1.005m, Today)).StatusCode);
            Assert.Equal(400, (await Save(1, Today.AddDays(1))).StatusCode);
            Assert.True((await Save(0, Day(3))).Status);
            Assert.True((await Save(25, Day(2))).Status);
            Assert.Equal(1L, db.Scalar<long>("select count(*) from tb_school_finance_settings"));
            var got = (await Ledger(db).GetSettingsAsync(School, false, default)).Data!;
            Assert.Equal((25m, Day(2), false), (got.OpeningCash, got.OpeningDate, got.CanEdit));
        }

        [DbFact]
        public async Task A_transfer_has_a_voucher_is_saved_once_and_follows_the_void_rules()
        {
            using var db = new TaxDb();
            var req = new CashTransferRequest { Date = Today, Direction = "cash_to_bank", Amount = 100, RequestId = Guid.NewGuid() };
            var first = await Ledger(db).AddTransferAsync(School, req, Accountant, false, default);
            Assert.Equal(201, first.StatusCode);
            Assert.Equal($"TRF-{Today.Year}-0001", first.Data!.VoucherNumber);
            Assert.Equal(200, (await Ledger(db).AddTransferAsync(School, req, Accountant, false, default)).StatusCode);
            Assert.Equal(1L, db.Scalar<long>("select count(*) from tb_cash_transfers"));

            foreach (var bad in new[]
            {
                new CashTransferRequest { Date = Today, Direction = "SIDEWAYS", Amount = 1, RequestId = Guid.NewGuid() },
                new CashTransferRequest { Date = Today.AddDays(1), Direction = "BANK_TO_CASH", Amount = 1, RequestId = Guid.NewGuid() },
                new CashTransferRequest { Date = Today, Direction = "BANK_TO_CASH", Amount = 0, RequestId = Guid.NewGuid() },
                new CashTransferRequest { Date = Today, Direction = "BANK_TO_CASH", Amount = 1 },
            })
                Assert.Equal(400, (await Ledger(db).AddTransferAsync(School, bad, Admin, true, default)).StatusCode);

            Assert.Equal(400, (await Ledger(db).VoidTransferAsync(School, first.Data.TransferId, new FinanceVoidRequest { Reason = " " }, Admin, true, default)).StatusCode);
            var old = await Transfer(db, SchoolLedgerService.BankToCash, 5, new DateOnly(Today.Year, Today.Month, 1).AddDays(-1));
            var refused = await Ledger(db).VoidTransferAsync(School, old.TransferId, new FinanceVoidRequest { Reason = "x" }, Accountant, false, default);
            Assert.Equal((403, FinanceRules.EarlierMonthVoidMessage), (refused.StatusCode, refused.Message));
            Assert.True((await Ledger(db).VoidTransferAsync(School, old.TransferId, new FinanceVoidRequest { Reason = "x" }, Admin, true, default)).Status);
            Assert.True((await Ledger(db).VoidTransferAsync(School, first.Data.TransferId, new FinanceVoidRequest { Reason = "x" }, Accountant, false, default)).Status);
            Assert.Equal(404, (await Ledger(db).VoidTransferAsync(School, first.Data.TransferId, new FinanceVoidRequest { Reason = "x" }, Admin, true, default)).StatusCode);
        }

        // ---------------------------------------------------------------- roles
        [Fact]
        public async Task Only_the_school_admin_and_the_accountant_get_through_and_only_the_admin_sets_the_opening_balance()
        {
            var actions = typeof(SchoolLedgerController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);
            Assert.Equal(6, actions.Length);
            foreach (var action in actions)
                foreach (var role in new[] { "School Admin", "Accountant", "Principal", "Teacher", "Student", "Guardian", "Admission Staff", "Super Admin", "Driver" })
                {
                    var allowed = role == "School Admin" || (role == "Accountant" && action.Name != nameof(SchoolLedgerController.SaveSettings));
                    var outcome = await EndpointRoleMatrixTests.TryAsync(typeof(SchoolLedgerController), action, role);
                    Assert.True(allowed ? outcome == "REACHES" : outcome == "403", $"{action.Name} as {role}: {outcome}");
                }
        }
    }
}
