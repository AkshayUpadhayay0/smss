using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Vehicle earnings stage V2 (Docs/vehicle-earnings-design.md): which bus an expense or a driver's salary belongs to.
    /// Needs a template with scripts 45 and 46.
    /// </summary>
    public class VehicleCostTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121;
        private static readonly DateOnly Today = SchoolClock.Today();

        private static FinanceCategoryService Categories(TaxDb db) => new(new SchoolFinanceBookRepository(db.Ctx()), NullLogger<FinanceCategoryService>.Instance);
        private static FinanceEntryService Entries(TaxDb db) => new(new SchoolFinanceBookRepository(db.Ctx()), Fake.Of<IFileStorageService>(), NullLogger<FinanceEntryService>.Instance);

        private static long Vehicle(TaxDb db, string label, string school = School)
        {
            db.Exec($@"insert into tb_vehicles (school_id, vehicle_label, registration_number, vehicle_type_id, ownership_id, status_id)
                select '{school}', '{label}', 'REG-{label.Replace(" ", "")}', (select min(vehicle_type_id) from lut_vehicle_type), (select min(ownership_id) from lut_vehicle_ownership),
                       (select sid from lut_status where sname = 'Active' and stype = 'general status')");
            return db.Scalar<long>($"select vehicle_id from tb_vehicles where school_id = '{school}' and vehicle_label = '{label}'");
        }

        private static async Task<FinanceEntryRequest> Req(TaxDb db, long? vehicle, string kind = FinanceRules.Expense) => new()
        {
            Date = Today, CategoryId = (await Categories(db).GetAsync(School, kind, default)).Data![0].CategoryId, Amount = 750, Description = "Diesel",
            PaymentMode = "Cash", VehicleId = vehicle, RequestId = Guid.NewGuid()
        };

        private static string Money(TaxDb db) =>
            db.Scalar<string>("select string_agg(concat_ws('|', voucher_number, expense_date, category_id, amount, payment_mode, status), ',' order by expense_id) from tb_school_expenses");

        [DbFact]
        public async Task An_expense_takes_only_the_schools_own_vehicle_and_it_can_be_corrected_without_touching_the_money()
        {
            using var db = new TaxDb();
            var (bus1, bus2, theirs) = (Vehicle(db, "Bus 1"), Vehicle(db, "Bus 2"), Vehicle(db, "Theirs", OtherSchool));

            Assert.Equal(400, (await Entries(db).CreateAsync(School, FinanceRules.Expense, await Req(db, theirs), Admin, true, default)).StatusCode);
            Assert.Equal(400, (await Entries(db).CreateAsync(School, FinanceRules.Income, await Req(db, bus1, FinanceRules.Income), Admin, true, default)).StatusCode);
            var saved = (await Entries(db).CreateAsync(School, FinanceRules.Expense, await Req(db, bus1), Admin, true, default)).Data!;
            Assert.Equal((bus1, "Bus 1 (REG-Bus1)"), (saved.VehicleId!.Value, saved.VehicleName));
            var money = Money(db);

            Task<ApiResponse<FinanceEntryDto>> Set(long? vehicle) => Entries(db).UpdateAsync(School, FinanceRules.Expense, saved.EntryId,
                new FinanceEntryUpdateRequest { Description = "Diesel", VehicleId = vehicle }, Admin, false, default);
            Assert.Equal(400, (await Set(theirs)).StatusCode);
            Assert.Equal(bus2, (await Set(bus2)).Data!.VehicleId);
            var cleared = (await Set(null)).Data!;
            Assert.Equal((null, null), (cleared.VehicleId, cleared.VehicleName));
            Assert.Equal(money, Money(db));

            await Entries(db).VoidAsync(School, FinanceRules.Expense, saved.EntryId, new FinanceVoidRequest { Reason = "Twice" }, Admin, true, default);
            Assert.Equal(409, (await Set(bus1)).StatusCode);
        }

        [DbFact]
        public async Task Only_an_expense_category_is_marked_as_transport_and_only_the_schools_own_vehicles_are_listed()
        {
            using var db = new TaxDb();
            Vehicle(db, "Bus 1");
            Vehicle(db, "Theirs", OtherSchool);
            var expense = (await Categories(db).GetAsync(School, "EXPENSE", default)).Data![0];
            var income = (await Categories(db).GetAsync(School, "INCOME", default)).Data![0];
            Assert.False(expense.IsTransport);

            Assert.True((await Categories(db).ToggleTransportAsync(School, expense.CategoryId, default)).Data!.IsTransport);
            Assert.True((await Categories(db).GetAsync(School, "EXPENSE", default)).Data!.Single(c => c.CategoryId == expense.CategoryId).IsTransport);
            Assert.Equal(400, (await Categories(db).ToggleTransportAsync(School, income.CategoryId, default)).StatusCode);
            Assert.Equal(404, (await Categories(db).ToggleTransportAsync(OtherSchool, expense.CategoryId, default)).StatusCode);

            var list = (await Entries(db).VehiclesAsync(School, default)).Data!;
            Assert.Equal(("Bus 1", true), Assert.Single(list.Select(v => (v.VehicleLabel, v.IsActive))));
        }

        [DbFact]
        public async Task A_salary_payment_keeps_the_bus_the_driver_had_when_it_was_recorded()
        {
            using var db = new TaxDb();
            var (bus1, bus2) = (Vehicle(db, "Bus 1"), Vehicle(db, "Bus 2"));
            db.Exec($@"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null,
                       status_id = (select sid from lut_status where sname='Active' and stype='general status'),
                       employment_status_id = (select employment_status_id from lut_employment_status where status_code='ACTIVE') where school_id = '{School}'");
            var staff = db.Scalar<string>($"select string_agg(employee_id, ',' order by employee_id) from tb_employees where school_id = '{School}'").Split(',');
            var (driver, clerk) = (staff[0], staff[1]);
            db.Exec($@"insert into tb_drivers (driver_id, school_id, dl_number, dl_valid_upto, vehicle_id, status_id)
                select '{driver}', '{School}', 'DL-1', current_date + 365, {bus1}, (select sid from lut_status where sname='Active' and stype='general status')");

            var salaries = new EmployeeSalaryService(new SchoolPayrollRepository(db.Ctx()), NullLogger<EmployeeSalaryService>.Instance);
            async Task Pay(string employee, DateOnly month)
            {
                var payroll = new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance);
                var r = await payroll.PayAsync(School, new PaySalaryRequest { EmployeeId = employee, Month = month.Month, Year = month.Year, Amount = 1000, PaymentDate = Today, PaymentMode = "Cash" }, Admin, true, default);
                Assert.True(r.Status, r.Message);
            }
            foreach (var employee in new[] { driver, clerk })
                Assert.True((await salaries.AddRevisionAsync(School, employee, new SalaryRevisionRequest { MonthlyAmount = 1000, EffectiveFrom = new DateOnly(2020, 1, 1) }, Admin, default)).Status);

            var thisMonth = new DateOnly(Today.Year, Today.Month, 1);
            await Pay(driver, thisMonth.AddMonths(-1));
            await Pay(clerk, thisMonth);
            db.Exec($"update tb_drivers set vehicle_id = {bus2} where driver_id = '{driver}'");
            await Pay(driver, thisMonth);

            string Buses(string employee) => db.Scalar<string>(
                $"select string_agg(coalesce(vehicle_id::text, '-'), ',' order by salary_payment_id) from tb_salary_payments where employee_id = '{employee}'");
            Assert.Equal($"{bus1},{bus2}", Buses(driver));
            Assert.Equal("-", Buses(clerk));
        }

        private static string Script()
        {
            for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
                if (File.Exists(Path.Combine(dir.FullName, "Docs", "smss-vehicle-costs-RUN-ME.sql")))
                    return File.ReadAllText(Path.Combine(dir.FullName, "Docs", "smss-vehicle-costs-RUN-ME.sql"));
            throw new FileNotFoundException("script 46");
        }

        [DbFact]
        public async Task The_script_gives_old_salary_payments_the_drivers_bus_once_and_changes_no_money()
        {
            using var db = new TaxDb();
            var bus = Vehicle(db, "Bus 1");
            var employee = db.Scalar<string>($"select min(employee_id) from tb_employees where school_id = '{School}'");
            db.Exec($@"insert into tb_drivers (driver_id, school_id, dl_number, dl_valid_upto, vehicle_id, status_id)
                select '{employee}', '{School}', 'DL-1', current_date + 365, {bus}, (select sid from lut_status where sname='Active' and stype='general status')");
            var salaries = new EmployeeSalaryService(new SchoolPayrollRepository(db.Ctx()), NullLogger<EmployeeSalaryService>.Instance);
            db.Exec($"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null where employee_id = '{employee}'");
            Assert.True((await salaries.AddRevisionAsync(School, employee, new SalaryRevisionRequest { MonthlyAmount = 1000, EffectiveFrom = new DateOnly(2020, 1, 1) }, Admin, default)).Status);
            db.Exec($@"insert into tb_salary_payments (school_id, employee_id, period_month, period_year, salary_id, salary_amount, amount, payment_date, payment_mode, voucher_number, recorded_by)
                select '{School}', '{employee}', 1, 2026, salary_id, 1000, 1000, current_date, 'Cash', 'SAL-OLD-1', {Admin} from tb_employee_salaries where employee_id = '{employee}'");
            db.Exec("alter table tb_salary_payments drop column vehicle_id");   // as before the script

            const string money = "select string_agg(concat_ws('|', voucher_number, amount, payment_date, status), ',') from tb_salary_payments";
            var before = db.Scalar<string>(money);
            db.Exec(Script());
            Assert.Equal(bus, db.Scalar<long>("select vehicle_id from tb_salary_payments"));
            db.Exec("update tb_salary_payments set vehicle_id = null");
            db.Exec(Script());   // twice: the fill does not run again
            Assert.Equal(0L, db.Scalar<long>("select count(vehicle_id) from tb_salary_payments"));
            Assert.Equal(before, db.Scalar<string>(money));
        }
    }
}
