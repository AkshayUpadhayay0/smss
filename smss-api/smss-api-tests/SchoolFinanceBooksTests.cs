using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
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
    /// School finance stage 3 (Docs/school-finance-design.md): categories, expenses and other income, bills.
    /// The [DbFact] tests need a template with script 34 (Docs/smss-fin-s3-income-expense-cashbook-RUN-ME.sql).
    /// </summary>
    public class SchoolFinanceBooksTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121, Accountant = 120, OtherAdmin = TaxDb.UserB;

        private static readonly DateOnly Today = SchoolClock.Today();
        private static readonly DateOnly EarlierMonth = new DateOnly(Today.Year, Today.Month, 1).AddDays(-1);

        private static FinanceCategoryService Categories(TaxDb db) => new(new SchoolFinanceBookRepository(db.Ctx()), NullLogger<FinanceCategoryService>.Instance);

        private static FinanceEntryService Entries(TaxDb db, IFileStorageService? storage = null) =>
            new(new SchoolFinanceBookRepository(db.Ctx()), storage ?? Fake.Of<IFileStorageService>(), NullLogger<FinanceEntryService>.Instance);

        private static async Task<long> Category(TaxDb db, string kind = FinanceRules.Expense, string school = School) =>
            (await Categories(db).GetAsync(school, kind, default)).Data![0].CategoryId;

        private static async Task<FinanceEntryRequest> Req(TaxDb db, decimal amount, string kind = FinanceRules.Expense, DateOnly? date = null, string mode = "Cash", string school = School) => new()
        {
            Date = date ?? Today, CategoryId = await Category(db, kind, school), Amount = amount, Party = "Vendor", Description = "Bill", PaymentMode = mode, RequestId = Guid.NewGuid()
        };

        private static async Task<FinanceEntryDto> Save(TaxDb db, decimal amount, string kind = FinanceRules.Expense, DateOnly? date = null, string mode = "Cash", string school = School, long user = Admin)
        {
            var r = await Entries(db).CreateAsync(school, kind, await Req(db, amount, kind, date, mode, school), user, true, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static FinanceEntryFilter All => new(null, null, null, null, null, null);

        // ---------------------------------------------------------------- pure
        [Fact]
        public void Only_a_school_admin_voids_an_entry_dated_in_an_earlier_month()
        {
            var today = new DateOnly(2026, 3, 1);
            Assert.False(FinanceRules.MayVoid(new DateOnly(2026, 2, 28), false, today));
            Assert.True(FinanceRules.MayVoid(new DateOnly(2026, 2, 28), true, today));
            Assert.True(FinanceRules.MayVoid(today, false, today));
            Assert.False(FinanceRules.MayVoid(new DateOnly(2025, 3, 15), false, today));   // same month of an earlier year
        }

        // ---------------------------------------------------------------- categories
        [DbFact]
        public async Task An_existing_school_gets_the_suggested_categories_once_and_only_its_own()
        {
            using var db = new TaxDb();
            var first = await Task.WhenAll(Categories(db).GetAsync(School, "expense", default), Categories(db).GetAsync(School, "EXPENSE", default));
            Assert.All(first, r => Assert.Equal(FinanceRules.SuggestedExpense.Count, r.Data!.Count));
            Assert.Equal(FinanceRules.SuggestedIncome.Count, (await Categories(db).GetAsync(School, "INCOME", default)).Data!.Count);
            Assert.Equal(0L, db.Scalar<long>($"select count(*) from tb_finance_categories where school_id <> '{School}'"));
            Assert.Equal(400, (await Categories(db).GetAsync(School, "other", default)).StatusCode);
        }

        [DbFact]
        public async Task Categories_are_added_renamed_and_switched_off_but_never_a_salary_or_a_duplicate()
        {
            using var db = new TaxDb();
            var added = await Categories(db).CreateAsync(School, new FinanceCategoryRequest { Kind = "EXPENSE", CategoryName = " Security " }, default);
            Assert.Equal(201, added.StatusCode);
            Assert.Equal("Security", added.Data!.CategoryName);
            // adding first still brings the suggestions
            Assert.Equal(FinanceRules.SuggestedExpense.Count + 1, (await Categories(db).GetAsync(School, "EXPENSE", default)).Data!.Count);

            foreach (var name in new[] { "Salary", " salaries " })
                Assert.Equal(400, (await Categories(db).CreateAsync(School, new FinanceCategoryRequest { Kind = "EXPENSE", CategoryName = name }, default)).StatusCode);
            Assert.Equal(400, (await Categories(db).RenameAsync(School, added.Data.CategoryId, new FinanceCategoryRequest { CategoryName = "Salary" }, default)).StatusCode);
            Assert.Equal(409, (await Categories(db).CreateAsync(School, new FinanceCategoryRequest { Kind = "EXPENSE", CategoryName = "SECURITY" }, default)).StatusCode);
            Assert.Equal(201, (await Categories(db).CreateAsync(School, new FinanceCategoryRequest { Kind = "INCOME", CategoryName = "Security" }, default)).StatusCode);

            Assert.False((await Categories(db).ToggleStatusAsync(School, added.Data.CategoryId, default)).Data!.IsActive);
            var req = await Req(db, 100);
            req.CategoryId = added.Data.CategoryId;
            Assert.Equal(400, (await Entries(db).CreateAsync(School, FinanceRules.Expense, req, Admin, true, default)).StatusCode);

            // another school can neither rename nor switch it
            Assert.Equal(404, (await Categories(db).RenameAsync(OtherSchool, added.Data.CategoryId, new FinanceCategoryRequest { CategoryName = "x" }, default)).StatusCode);
            Assert.Equal(404, (await Categories(db).ToggleStatusAsync(OtherSchool, added.Data.CategoryId, default)).StatusCode);
        }

        // ---------------------------------------------------------------- registration
        private static SchoolRegistrationService Registration(TaxDb db) => new(
            new SchoolRegistrationRepository(db.Ctx()), Fake.Of<IFileStorageService>(), Fake.Of<IEmailService>(), new ConfigurationBuilder().Build(),
            new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);

        private static CreateSchoolRequest NewSchool(string code) => new()
        {
            SchoolCode = code, SchoolName = "Finance Test School", SchoolShortName = "FTS",
            CurrentAcademicYear = new CurrentAcademicYearRequest { StartYear = Today.Year },
            Contacts = new() { new SchoolContactRequest { ContactType = "Primary", ContactName = "Head", MobileNumber = "9876543210", Email = "head@example.test", IsPrimary = true } }
        };

        [DbFact]
        public async Task Registering_a_school_creates_its_categories_in_the_same_transaction()
        {
            using var db = new TaxDb();
            var ok = await Registration(db).RegisterSchoolAsync(NewSchool("99999000001"), default);
            Assert.True(ok.Status, ok.Message);
            var id = db.Scalar<string>("select school_id from tb_schools where school_code = '99999000001'");
            Assert.Equal((long)FinanceRules.SuggestedExpense.Count, db.Scalar<long>($"select count(*) from tb_finance_categories where school_id = '{id}' and kind = 'EXPENSE'"));
            Assert.Equal((long)FinanceRules.SuggestedIncome.Count, db.Scalar<long>($"select count(*) from tb_finance_categories where school_id = '{id}' and kind = 'INCOME'"));

            // if the categories can't be written there is no school either
            db.Exec("alter table tb_finance_categories add constraint zz_block check (category_name <> 'Donation') not valid");
            var failed = await Registration(db).RegisterSchoolAsync(NewSchool("99999000002"), default);
            Assert.False(failed.Status);
            Assert.Equal(0L, db.Scalar<long>("select count(*) from tb_schools where school_code = '99999000002'"));
        }

        // ---------------------------------------------------------------- entries
        [DbFact]
        public async Task An_entry_gets_a_voucher_and_the_same_submit_is_saved_once()
        {
            using var db = new TaxDb();
            var req = await Req(db, 1250.50m);
            var first = await Entries(db).CreateAsync(School, FinanceRules.Expense, req, Accountant, false, default);
            Assert.Equal(201, first.StatusCode);
            Assert.Equal($"EXP-{Today.Year}-0001", first.Data!.VoucherNumber);
            var again = await Entries(db).CreateAsync(School, FinanceRules.Expense, req, Accountant, false, default);
            Assert.Equal(200, again.StatusCode);
            Assert.Equal(first.Data.EntryId, again.Data!.EntryId);
            Assert.Equal(1L, db.Scalar<long>("select count(*) from tb_school_expenses"));

            Assert.Equal($"EXP-{Today.Year}-0002", (await Save(db, 10)).VoucherNumber);
            Assert.Equal($"INC-{Today.Year}-0001", (await Save(db, 10, FinanceRules.Income)).VoucherNumber);
        }

        [DbFact]
        public async Task Bad_input_is_refused_and_nothing_is_saved()
        {
            using var db = new TaxDb();
            async Task Refused(Action<FinanceEntryRequest> change)
            {
                var req = await Req(db, 100);
                change(req);
                var r = await Entries(db).CreateAsync(School, FinanceRules.Expense, req, Admin, true, default);
                Assert.True(r.StatusCode == 400, $"{r.StatusCode} {r.Message}");
            }
            var income = await Category(db, FinanceRules.Income);
            await Category(db, FinanceRules.Expense, OtherSchool);
            var foreign = db.Scalar<long>($"select min(category_id) from tb_finance_categories where school_id = '{OtherSchool}'");

            await Refused(r => r.Date = Today.AddDays(1));
            await Refused(r => r.Amount = 0);
            await Refused(r => r.Amount = 1.005m);
            await Refused(r => r.PaymentMode = "Barter");
            await Refused(r => r.Description = "  ");
            await Refused(r => r.RequestId = null);
            await Refused(r => r.CategoryId = income);     // an income category on an expense
            await Refused(r => r.CategoryId = foreign);    // another school's category
            Assert.Equal(0L, db.Scalar<long>("select count(*) from tb_school_expenses"));
        }

        [DbFact]
        public async Task Only_description_and_reference_change_and_a_void_needs_a_reason_and_stays_on_record()
        {
            using var db = new TaxDb();
            var e = await Save(db, 500);
            var edited = await Entries(db).UpdateAsync(School, FinanceRules.Expense, e.EntryId, new FinanceEntryUpdateRequest { Description = "Corrected", Reference = "R1" }, Admin, true, default);
            Assert.Equal(("Corrected", "R1", 500m, Today), (edited.Data!.Description, edited.Data.Reference, edited.Data.Amount, edited.Data.Date));
            // the update request has nothing else to change (the vehicle is not money: Docs/vehicle-earnings-design.md)
            Assert.Equal(new[] { "Description", "Reference", "VehicleId" }, typeof(FinanceEntryUpdateRequest).GetProperties().Select(p => p.Name).Order().ToArray());

            Assert.Equal(400, (await Entries(db).VoidAsync(School, FinanceRules.Expense, e.EntryId, new FinanceVoidRequest { Reason = " " }, Admin, true, default)).StatusCode);
            var voided = await Entries(db).VoidAsync(School, FinanceRules.Expense, e.EntryId, new FinanceVoidRequest { Reason = "Entered twice" }, Accountant, false, default);
            Assert.Equal((SalaryRulesVoided, "Entered twice", false), (voided.Data!.Status, voided.Data.VoidReason, voided.Data.CanVoid));
            Assert.Equal(404, (await Entries(db).VoidAsync(School, FinanceRules.Expense, e.EntryId, new FinanceVoidRequest { Reason = "x" }, Admin, true, default)).StatusCode);
            Assert.Equal(409, (await Entries(db).UpdateAsync(School, FinanceRules.Expense, e.EntryId, new FinanceEntryUpdateRequest { Description = "x" }, Admin, true, default)).StatusCode);
            // the voucher number is not used again
            Assert.Equal($"EXP-{Today.Year}-0002", (await Save(db, 1)).VoucherNumber);
        }

        private static string SalaryRulesVoided => SalaryRules.Voided;

        [DbFact]
        public async Task An_accountant_cannot_void_an_entry_of_an_earlier_month_but_a_school_admin_can()
        {
            using var db = new TaxDb();
            foreach (var kind in new[] { FinanceRules.Expense, FinanceRules.Income })
            {
                var e = await Save(db, 300, kind, EarlierMonth);
                var seen = (await Entries(db).GetAsync(School, kind, e.EntryId, false, default)).Data!;
                Assert.False(seen.CanVoid);
                var refused = await Entries(db).VoidAsync(School, kind, e.EntryId, new FinanceVoidRequest { Reason = "wrong" }, Accountant, false, default);
                Assert.Equal((403, FinanceRules.EarlierMonthVoidMessage), (refused.StatusCode, refused.Message));
                Assert.True((await Entries(db).VoidAsync(School, kind, e.EntryId, new FinanceVoidRequest { Reason = "wrong" }, Admin, true, default)).Status);
            }
        }

        [DbFact]
        public async Task The_list_filters_pages_and_totals_the_whole_filter_without_voided_entries()
        {
            using var db = new TaxDb();
            await Save(db, 100.10m);
            await Save(db, 200.20m, mode: "UPI");
            var gone = await Save(db, 999);
            await Entries(db).VoidAsync(School, FinanceRules.Expense, gone.EntryId, new FinanceVoidRequest { Reason = "x" }, Admin, true, default);
            await Save(db, 50, date: EarlierMonth);

            async Task<FinanceEntryPageDto> List(FinanceEntryFilter f, int page = 1, int size = 20) =>
                (await Entries(db).ListAsync(School, FinanceRules.Expense, f, page, size, true, default)).Data!;

            var all = await List(All, size: 2);
            Assert.Equal((4, 350.30m, 2), (all.TotalCount, all.ActiveTotal, all.Items.Count));
            Assert.Equal(2, (await List(All, 2, 2)).Items.Count);
            Assert.Equal(200.20m, (await List(All with { PaymentMode = "UPI" })).ActiveTotal);
            Assert.Equal(50m, (await List(All with { To = EarlierMonth })).ActiveTotal);
            Assert.Equal(300.30m, (await List(All with { From = Today })).ActiveTotal);
            Assert.Equal(1, (await List(All with { Status = SalaryRules.Voided })).TotalCount);
            Assert.Equal(1, (await List(All with { Search = gone.VoucherNumber })).TotalCount);
            Assert.Equal(400, (await Entries(db).ListAsync(School, FinanceRules.Expense, All with { From = Today, To = EarlierMonth }, 1, 20, true, default)).StatusCode);
        }

        [DbFact]
        public async Task Another_school_never_sees_or_changes_an_entry()
        {
            using var db = new TaxDb();
            var e = await Save(db, 100);
            Assert.Equal(404, (await Entries(db).GetAsync(OtherSchool, FinanceRules.Expense, e.EntryId, true, default)).StatusCode);
            Assert.Equal(404, (await Entries(db).UpdateAsync(OtherSchool, FinanceRules.Expense, e.EntryId, new FinanceEntryUpdateRequest { Description = "x" }, OtherAdmin, true, default)).StatusCode);
            Assert.Equal(404, (await Entries(db).VoidAsync(OtherSchool, FinanceRules.Expense, e.EntryId, new FinanceVoidRequest { Reason = "x" }, OtherAdmin, true, default)).StatusCode);
            Assert.Equal(0, (await Entries(db).ListAsync(OtherSchool, FinanceRules.Expense, All, 1, 20, true, default)).Data!.TotalCount);
            // each school numbers its own vouchers
            Assert.Equal(e.VoucherNumber, (await Save(db, 5, school: OtherSchool, user: OtherAdmin)).VoucherNumber);
        }

        // ---------------------------------------------------------------- bills
        [DbFact]
        public async Task A_bill_is_checked_kept_privately_and_limited_to_three()
        {
            var root = Path.Combine(Path.GetTempPath(), "smss-fin-" + Guid.NewGuid().ToString("N"));
            try
            {
                using var db = new TaxDb();
                var storage = new LocalFileStorageService(Path.Combine(root, "public"), "/uploads", Path.Combine(root, "private"), NullLogger<LocalFileStorageService>.Instance);
                var e = await Save(db, 100);
                var pdf = "%PDF-1.4\nbill"u8.ToArray();
                Task<ApiResponse<FinanceEntryDto>> Add(byte[] bytes, string name = "bill.pdf", string school = School) =>
                    Entries(db, storage).AddAttachmentAsync(school, e.EntryId, new MemoryStream(bytes), name, bytes.Length, Admin, true, default);

                Assert.Equal(400, (await Add("not a pdf"u8.ToArray())).StatusCode);
                Assert.Equal(400, (await Add(pdf, "bill.exe")).StatusCode);
                Assert.Equal(404, (await Add(pdf, school: OtherSchool)).StatusCode);

                var one = await Add(pdf, "..\\..\\evil.pdf");
                Assert.Equal(201, one.StatusCode);
                var file = Assert.Single(one.Data!.Attachments);
                Assert.Equal("evil.pdf", file.FileName);
                Assert.False(Directory.Exists(Path.Combine(root, "public")));

                var (open, _) = await Entries(db, storage).OpenAttachmentAsync(School, e.EntryId, file.AttachmentId, default);
                await using (open!.Content) Assert.Equal(pdf.Length, open.Content.Length);
                Assert.Null((await Entries(db, storage).OpenAttachmentAsync(OtherSchool, e.EntryId, file.AttachmentId, default)).File);
                Assert.Equal(404, (await Entries(db, storage).RemoveAttachmentAsync(OtherSchool, e.EntryId, file.AttachmentId, OtherAdmin, true, default)).StatusCode);

                await Add(pdf); await Add(pdf);
                Assert.Equal(409, (await Add(pdf)).StatusCode);
                Assert.Equal(2, (await Entries(db, storage).RemoveAttachmentAsync(School, e.EntryId, file.AttachmentId, Admin, true, default)).Data!.Attachments.Count);
                Assert.Null((await Entries(db, storage).OpenAttachmentAsync(School, e.EntryId, file.AttachmentId, default)).File);
                Assert.Equal(1L, db.Scalar<long>("select count(*) from tb_finance_attachments where removed_at is not null"));   // the row (and file) are kept
            }
            finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
        }

        // ---------------------------------------------------------------- roles
        [Fact]
        public async Task Only_the_school_admin_and_the_accountant_get_through_any_endpoint()
        {
            var actions = typeof(SchoolFinanceBooksController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);
            Assert.True(actions.Length >= 17, $"{actions.Length} actions");
            foreach (var action in actions)
                foreach (var role in new[] { "Principal", "Teacher", "Student", "Guardian", "Admission Staff", "Super Admin", "Driver" })
                {
                    var outcome = await EndpointRoleMatrixTests.TryAsync(typeof(SchoolFinanceBooksController), action, role);
                    Assert.True(outcome == "403", $"{action.Name} as {role}: {outcome}");
                }
        }
    }
}
