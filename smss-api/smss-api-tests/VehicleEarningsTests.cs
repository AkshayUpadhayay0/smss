using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Vehicle earnings stage V3 (Docs/vehicle-earnings-design.md): the report. The test builds its own school, so it needs only the schema and the master data,
    /// with scripts 45 and 46.
    /// </summary>
    public class VehicleEarningsTests
    {
        private const string School = "EARNSCH001", Other = "EARNSCH002";

        /// <summary>
        /// Year April 2025 to March 2026. S1 rides Bus 1 in April and Bus 2 from May. S2 has transport but no bus. S3 pays a transport fee with no assignment.
        /// </summary>
        private sealed class World : IDisposable
        {
            public readonly TaxDb Db = new();
            public readonly long Active, User, Concession, Year, Bus1, Bus2, Transport, Tuition, Fuel, Power, AdmissionType;
            private int _receipts;

            public World()
            {
                Active = Db.Scalar<long>("select sid from lut_status where sname = 'Active' and stype = 'general status'");
                foreach (var s in new[] { School, Other })
                    Db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{s}', '{s}', '{s}', {Active})");
                User = Id($"insert into tb_users (school_id, user_type, org_user_id, display_name, status_id) values ('{School}', 'School', '{School}', 'Admin', {Active}) returning user_id");
                Concession = Id($"insert into tb_fee_concessions (school_id, concession_name, concession_code, concession_type, value) values ('{School}', 'Sibling', 'SIB', 'FIXED', 100) returning concession_id");
                Year = Id($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{School}', '2025-26', date '2025-04-01', date '2026-03-31', true, {Active}) returning academic_year_id");
                Bus1 = Vehicle("Bus 1"); Bus2 = Vehicle("Bus 2");
                Transport = Id($"insert into tb_fee_types (school_id, fee_type_name, fee_type_code, is_optional, system_key) values ('{School}', 'Transport', 'TRANSPORT', true, 'TRANSPORT') returning fee_type_id");
                Tuition = Id($"insert into tb_fee_types (school_id, fee_type_name, fee_type_code) values ('{School}', 'Tuition', 'TUI') returning fee_type_id");
                Fuel = Id($"insert into tb_finance_categories (school_id, kind, category_name, is_transport) values ('{School}', 'EXPENSE', 'Fuel', true) returning category_id");
                Power = Id($"insert into tb_finance_categories (school_id, kind, category_name) values ('{School}', 'EXPENSE', 'Electricity') returning category_id");
                AdmissionType = Db.Scalar<long>("select min(admission_type_id) from lut_admission_type");
                var area = Id($"insert into tb_transport_areas (school_id, area_name, transport_fee, status_id) values ('{School}', 'one', 1000, {Active}) returning area_id");
                foreach (var (student, n) in new[] { ("S1", 1), ("S2", 2), ("S3", 3) })
                    Db.Exec($"insert into tb_students (student_id, school_id, admission_number, first_name, date_of_birth, admission_date, admission_type_id, status_id) values ('{student}', '{School}', 'A{n}', 'Child{n}', date '2015-01-01', date '2025-04-01', {AdmissionType}, {Active})");
                foreach (var student in new[] { "S1", "S2" })
                {
                    var assignment = Id($"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount) values ('{School}', '{student}', {Year}, {area}, {Active}, date '2025-04-01', 1000) returning student_transport_id");
                    if (student == "S1")
                        Db.Exec($"insert into tb_student_transport_vehicles (school_id, student_transport_id, vehicle_id, from_date) values ('{School}', {assignment}, {Bus1}, date '2025-04-01'), ('{School}', {assignment}, {Bus2}, date '2025-05-01')");
                }
            }

            public long Id(string sql) => Db.Scalar<long>(sql);

            private long Vehicle(string label) => Id($@"insert into tb_vehicles (school_id, vehicle_label, registration_number, vehicle_type_id, ownership_id, status_id)
                values ('{School}', '{label}', '{label.Replace(" ", "")}', (select min(vehicle_type_id) from lut_vehicle_type), (select min(ownership_id) from lut_vehicle_ownership), {Active}) returning vehicle_id");

            private long Item(string student, long feeType) =>
                Db.Scalar<long>($"select coalesce((select student_fee_item_id from tb_student_fee_items where student_id = '{student}' and fee_type_id = {feeType}), 0)") is var id and > 0
                    ? id
                    : Id($"insert into tb_student_fee_items (student_id, school_id, academic_year_id, fee_type_id, frequency_id, base_amount, net_amount) values ('{student}', '{School}', {Year}, {feeType}, (select min(frequency_id) from lut_fee_frequency), 1000, 1000) returning student_fee_item_id");

            public long Due(string student, string date, decimal amount, long? feeType = null) =>
                Id($"insert into tb_student_fee_dues (student_fee_item_id, student_id, school_id, due_date, amount_due) values ({Item(student, feeType ?? Transport)}, '{student}', '{School}', date '{date}', {amount}) returning fee_due_id");

            /// <summary>One receipt. <paramref name="parts"/>: due, amount put against it, how much of that was discounted.</summary>
            public long Pay(string student, string atUtc, (long Due, decimal Amount, decimal Discount)[] parts, decimal tax = 0, decimal late = 0, bool voided = false)
            {
                var fee = parts.Sum(p => p.Amount - p.Discount);
                var concession = parts.Sum(p => p.Discount);
                var payment = Id($@"insert into tb_fee_payments (student_id, school_id, payment_date, amount, payment_mode, receipt_number, fee_amount, tax_amount, late_fee_amount, concession_amount,
                        concession_id, concession_name_snapshot, concession_code_snapshot, concession_type_snapshot, concession_value_snapshot, concession_reason, concession_applied_by,
                        late_fee_decision, late_fee_decided_by, late_fee_rule_snapshot, status, voided_by, voided_at, void_reason)
                    values ('{student}', '{School}', timestamptz '{atUtc}', {fee + tax + late}, 'Cash', 'R-{++_receipts}', {fee}, {tax}, {late}, {concession},
                        {(concession > 0 ? $"{Concession}, 'Sibling', 'SIB', 'FIXED', 100, 'x', {User}" : "null, null, null, null, null, null, null")},
                        {(late > 0 ? $"'APPLIED', {User}, '{{}}'::jsonb" : "null, null, null")},
                        {Voided(voided)}) returning payment_id");
                foreach (var p in parts)
                    Db.Exec($"insert into tb_fee_payment_allocations (payment_id, fee_due_id, allocated_amount, concession_amount, fee_type_name_snapshot) values ({payment}, {p.Due}, {p.Amount}, {p.Discount}, 'x')");
                return payment;
            }

            private string Voided(bool voided) => voided ? $"'Voided', {User}, now(), 'x'" : "'Active', null, null, null";

            public void Refund(long payment, string student, string date, decimal amount, bool voided = false) =>
                Db.Exec($@"insert into tb_fee_refunds (school_id, payment_id, student_id, amount, refund_date, payment_mode, reason, voucher_number, request_id, recorded_by, status, voided_by, voided_at, void_reason)
                    values ('{School}', {payment}, '{student}', {amount}, date '{date}', 'Cash', 'x', 'RFD-{++_receipts}', gen_random_uuid(), {User}, {Voided(voided)})");

            public void Expense(long category, string date, decimal amount, long? vehicle, bool voided = false) =>
                Db.Exec($@"insert into tb_school_expenses (school_id, category_id, category_kind, amount, description, payment_mode, voucher_number, request_id, expense_date, recorded_by, vehicle_id, status, voided_by, voided_at, void_reason)
                    values ('{School}', {category}, 'EXPENSE', {amount}, 'd', 'Cash', 'EXP-{++_receipts}', gen_random_uuid(), date '{date}', {User}, {vehicle?.ToString() ?? "null"}, {Voided(voided)})");

            public void Driver(string id, long? vehicle)
            {
                var (department, designation) = (Id($"insert into tb_employee_departments (school_id, department_name, status_id) values ('{School}', 'd{id}', {Active}) returning department_id"),
                    Id($"insert into tb_employee_designations (school_id, designation_name, status_id) values ('{School}', 'g{id}', {Active}) returning designation_id"));
                Db.Exec($@"insert into tb_employees (employee_id, school_id, employee_type, first_name, last_name, date_of_birth, mobile_number, date_of_joining, designation_id, department_id, employment_status_id, address, status_id)
                    values ('{id}', '{School}', 'Non-Teaching', '{id}', 'Driver', date '1990-01-01', '{9000000000 + ++_receipts}', date '2020-01-01', {designation}, {department}, (select employment_status_id from lut_employment_status where status_code = 'ACTIVE'), 'a', {Active})");
                Db.Exec($"insert into tb_drivers (driver_id, school_id, dl_number, dl_valid_upto, vehicle_id, status_id) values ('{id}', '{School}', 'DL-{id}', date '2030-01-01', {vehicle?.ToString() ?? "null"}, {Active})");
            }

            public void Salary(string id, int month, decimal amount, long? vehicle, bool voided = false)
            {
                var salary = Id($"insert into tb_employee_salaries (school_id, employee_id, monthly_amount, effective_from, recorded_by) values ('{School}', '{id}', {amount}, date '2020-01-{1 + ++_receipts % 27:D2}', {User}) returning salary_id");
                Db.Exec($@"insert into tb_salary_payments (school_id, employee_id, period_month, period_year, salary_id, salary_amount, amount, payment_date, payment_mode, voucher_number, recorded_by, vehicle_id, employee_name_snapshot, status, voided_by, voided_at, void_reason)
                    values ('{School}', '{id}', {month}, 2025, {salary}, {amount}, {amount}, date '2025-07-01', 'Cash', 'SAL-{++_receipts}', {User}, {vehicle?.ToString() ?? "null"}, '{id} Driver', {Voided(voided)})");
            }

            public VehicleEarningsService Service() =>
                new(new VehicleEarningsRepository(Db.Ctx()), new SchoolFinanceBookRepository(Db.Ctx()), NullLogger<VehicleEarningsService>.Instance);

            public async Task<VehicleEarningsDto> Report(VehicleEarningsQuery query)
            {
                var r = await Service().GetAsync(School, query, default);
                Assert.True(r.Status, r.Message);
                return r.Data!;
            }

            public void Dispose() => Db.Dispose();
        }

        private static VehicleEarningsQuery Month(int month) => new("month", month, 2025, null);
        private static readonly VehicleEarningsQuery WholeYear = new("academic", null, null, null);

        private static (int, decimal, decimal, decimal, decimal, decimal) Figures(VehicleFiguresDto f) => (f.Students, f.Billed, f.Collected, f.Expenses, f.DriverSalary, f.Profit);

        private static World Full()
        {
            var w = new World();
            var april = w.Due("S1", "2025-04-10", 1000);
            var may = w.Due("S1", "2025-05-10", 1000);
            var noBus = w.Due("S2", "2025-04-10", 700);
            var structureOnly = w.Due("S3", "2025-04-10", 300);
            var tuition = w.Due("S1", "2025-04-10", 5000, w.Tuition);
            w.Due("S2", "2025-05-10", 700);

            // April: transport 900 of cash (100 discounted) beside 900 of tuition; tax and late fee on top
            var mixed = w.Pay("S1", "2025-04-12 05:00+00", new[] { (april, 1000m, 100m), (tuition, 900m, 0m) }, tax: 150, late: 50);
            // paid 20:00 UTC on 30 April = 1 May in India, for April's installment of a student with no bus
            w.Pay("S2", "2025-04-30 20:00+00", new[] { (noBus, 700m, 0m) });
            w.Pay("S3", "2025-04-15 05:00+00", new[] { (structureOnly, 300m, 0m) });
            w.Pay("S1", "2025-05-12 05:00+00", new[] { (may, 1000m, 0m) });
            w.Pay("S1", "2025-05-13 05:00+00", new[] { (may, 1000m, 0m) }, voided: true);
            // 200 back from the mixed receipt of 2000: transport was 900 of it, so 90 comes off transport in May
            w.Refund(mixed, "S1", "2025-05-20", 200);
            w.Refund(mixed, "S1", "2025-05-21", 100, voided: true);

            w.Expense(w.Fuel, "2025-04-05", 250, w.Bus1);
            w.Expense(w.Power, "2025-04-06", 40, w.Bus1);      // marked for a bus: counted whatever its category
            w.Expense(w.Fuel, "2025-04-07", 60, null);          // transport, no bus
            w.Expense(w.Power, "2025-04-08", 999, null);        // not transport at all
            w.Expense(w.Fuel, "2025-04-09", 888, w.Bus1, voided: true);

            w.Driver("D1", w.Bus2);                             // moved to Bus 2 since: April stays on Bus 1
            w.Driver("D2", null);
            w.Salary("D1", 4, 500, w.Bus1);
            w.Salary("D1", 5, 500, w.Bus2);
            w.Salary("D2", 4, 100, null);
            w.Salary("D2", 5, 777, null, voided: true);
            return w;
        }

        [DbFact]
        public async Task A_month_gives_each_bus_its_dues_its_money_and_its_costs()
        {
            using var w = Full();
            var april = await w.Report(Month(4));
            Assert.Equal(("April 2025", new DateOnly(2025, 4, 1), new DateOnly(2025, 4, 30)), (april.Label, april.From, april.To));
            Assert.Equal(new long?[] { w.Bus1, w.Bus2, null }, april.Rows.Select(r => r.VehicleId));
            Assert.Equal((1, 900m, 900m, 290m, 500m, 110m), Figures(april.Rows[0]));
            Assert.Equal((0, 0m, 0m, 0m, 0m, 0m), Figures(april.Rows[1]));
            // S2 (no bus) and S3 (no assignment) billed 700 + 300; only S3 paid in April (India time)
            Assert.Equal((2, 1000m, 300m, 60m, 100m, 140m), Figures(april.Rows[2]));
            Assert.Equal((3, 1900m, 1200m, 350m, 600m, 250m), Figures(april.Total));

            var may = await w.Report(Month(5));
            Assert.Equal((0, 0m, -90m, 0m, 0m, -90m), Figures(may.Rows[0]));      // the refund comes off the bus of the money
            Assert.Equal((1, 1000m, 1000m, 0m, 500m, 500m), Figures(may.Rows[1]));
            Assert.Equal((1, 700m, 700m, 0m, 0m, 700m), Figures(may.Rows[2]));
        }

        [DbFact]
        public async Task A_year_adds_its_months_and_agrees_with_the_source_tables()
        {
            using var w = Full();
            var year = await w.Report(WholeYear);
            Assert.Equal(("2025-26", 12, new DateOnly(2025, 4, 1), new DateOnly(2026, 3, 31)), (year.Label, year.Months.Count, year.From, year.To));
            Assert.Equal(year.Total.Billed, year.Rows.Sum(r => r.Billed));
            Assert.Equal(year.Total.Billed, year.Months.Sum(m => m.Billed));
            Assert.Equal(year.Total.Profit, year.Rows.Sum(r => r.Profit));
            Assert.Equal(year.Total.Profit, year.Months.Sum(m => m.Profit));
            Assert.Equal(3, year.Total.Students);

            // collected = the cash put against transport installments by receipts that stand, less the refund's share
            var collected = w.Db.Scalar<decimal>($@"select sum(a.allocated_amount - a.concession_amount) from tb_fee_payment_allocations a
                join tb_fee_payments p on p.payment_id = a.payment_id and p.status = 'Active'
                join tb_student_fee_dues d on d.fee_due_id = a.fee_due_id join tb_student_fee_items i on i.student_fee_item_id = d.student_fee_item_id
                where i.fee_type_id = {w.Transport}");
            Assert.Equal(collected - 90, year.Total.Collected);
            Assert.Equal(350m, year.Total.Expenses);
            Assert.Equal(1100m, year.Total.DriverSalary);
        }

        [DbFact]
        public async Task The_details_of_a_line_add_up_to_the_line()
        {
            using var w = Full();
            var report = await w.Report(WholeYear);
            foreach (var row in report.Rows)
            {
                var d = (await w.Service().GetDetailsAsync(School, WholeYear, row.VehicleId, default)).Data!;
                Assert.Equal((row.VehicleName, row.Billed, row.Collected, row.Expenses, row.DriverSalary),
                    (d.VehicleName, d.Students.Sum(s => s.Billed), d.Students.Sum(s => s.Collected), d.Expenses.Sum(x => x.Amount), d.DriverPay.Sum(x => x.Amount)));
                Assert.Equal(row.Students, d.Students.Count);
            }
        }

        [DbFact]
        public async Task Another_school_sees_none_of_it_and_bad_periods_are_refused()
        {
            using var w = Full();
            var theirs = (await w.Service().GetAsync(Other, Month(4), default)).Data!;
            Assert.Equal((0, 0m, 0m, 0m, 0m, 0m), Figures(theirs.Total));
            Assert.Equal(VehicleEarningsService.NotAssigned, Assert.Single(theirs.Rows).VehicleName);
            Assert.Equal(404, (await w.Service().GetDetailsAsync(Other, Month(4), w.Bus1, default)).StatusCode);
            Assert.Equal(404, (await w.Service().GetAsync(Other, new VehicleEarningsQuery("academic", null, null, w.Year), default)).StatusCode);
            foreach (var bad in new[] { new VehicleEarningsQuery("month", 13, 2025, null), new VehicleEarningsQuery("month", null, 2025, null), new VehicleEarningsQuery("week", 1, 2025, null) })
                Assert.Equal(400, (await w.Service().GetAsync(School, bad, default)).StatusCode);
        }
    }
}
