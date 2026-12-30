using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>Which bus a transport student uses (script 45: the trigger and StudentBusService). Each test builds its own school on a throwaway clone.</summary>
    public class StudentBusTests
    {
        private const string School = "BUSSCH0001", Other = "BUSSCH0002";
        private static readonly DateOnly Start = SchoolClock.Today().AddDays(-60);

        private sealed class World : IDisposable
        {
            public readonly TaxDb Db = new();
            public long Active, Inactive, Year, AreaOne, AreaTwo, Bus1, Bus2, ForeignBus;
            public static string Script()
            {
                var d = new DirectoryInfo(AppContext.BaseDirectory);
                while (d != null && !File.Exists(Path.Combine(d.FullName, "Docs", "smss-student-bus-RUN-ME.sql"))) d = d.Parent;
                return File.ReadAllText(Path.Combine(d!.FullName, "Docs", "smss-student-bus-RUN-ME.sql"));
            }

            /// <summary>Area one is served by Bus 1 only; area two by Bus 1 and Bus 2.</summary>
            public World(bool script = true)
            {
                if (script) Db.Exec(Script());
                else Db.Exec("drop trigger if exists trg_tb_student_transport_bus on tb_student_transport; drop table if exists tb_student_transport_vehicles");   // as before script 45
                Active = Db.Scalar<long>("select sid from lut_status where sname = 'Active' and stype = 'general status'");
                Inactive = Db.Scalar<long>("select sid from lut_status where sname = 'Inactive' and stype = 'general status'");
                foreach (var s in new[] { School, Other })
                {
                    Db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{s}', '{s}', '{s}', {Active})");
                    Db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{s}', 'y', date '{Start.AddDays(-30):yyyy-MM-dd}', date '{Start.AddDays(330):yyyy-MM-dd}', true, {Active})");
                }
                Year = Db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id = '{School}'");
                AreaOne = Area("one"); AreaTwo = Area("two");
                Bus1 = Vehicle(School, "Bus 1"); Bus2 = Vehicle(School, "Bus 2"); ForeignBus = Vehicle(Other, "Foreign");
                Driver("D1", Bus1, AreaOne, AreaTwo); Driver("D2", Bus2, AreaTwo);
            }

            private long Area(string name) => Db.Scalar<long>($"insert into tb_transport_areas (school_id, area_name, transport_fee, status_id) values ('{School}', '{name}', 500, {Active}) returning area_id");
            private long Vehicle(string school, string label) => Db.Scalar<long>(
                $"insert into tb_vehicles (school_id, vehicle_label, registration_number, vehicle_type_id, ownership_id, status_id) values ('{school}', '{label}', '{label.Replace(" ", "")}', (select min(vehicle_type_id) from lut_vehicle_type), (select min(ownership_id) from lut_vehicle_ownership), {Active}) returning vehicle_id");

            private void Driver(string id, long bus, params long[] areas)
            {
                var designation = Db.Scalar<long>($"insert into tb_employee_designations (school_id, designation_name) values ('{School}', 'driver {id}') returning designation_id");
                var department = Db.Scalar<long>($"insert into tb_employee_departments (school_id, department_name) values ('{School}', 'transport {id}') returning department_id");
                Db.Exec($"insert into tb_employees (school_id, employee_id, first_name, last_name, mobile_number, address, employee_type, date_of_birth, date_of_joining, designation_id, department_id, employment_status_id, status_id) values ('{School}', '{id}', '{id}', 'k', '90000000{id[1..]}1', 'a', 'Non-Teaching', date '1990-01-01', date '2020-01-01', {designation}, {department}, (select min(employment_status_id) from lut_employment_status), {Active})");
                Db.Exec($"insert into tb_drivers (school_id, driver_id, dl_number, dl_valid_upto, vehicle_id, status_id) values ('{School}', '{id}', 'DL-{id}', date '2035-01-01', {bus}, {Active})");
                foreach (var a in areas) Db.Exec($"insert into tb_driver_areas (school_id, driver_id, area_id) values ('{School}', '{id}', {a})");
            }

            public void Assign(string student, long area)
            {
                Db.Exec($"insert into tb_students (school_id, student_id, admission_number, first_name, date_of_birth, admission_date, admission_type_id, status_id) values ('{School}', '{student}', '{student}', '{student}', date '2015-01-01', date '2020-04-01', (select min(admission_type_id) from lut_admission_type), {Active})");
                Db.Exec($"insert into tb_student_transport (school_id, student_id, academic_year_id, area_id, status_id, start_date, fee_amount) values ('{School}', '{student}', {Year}, {area}, {Active}, date '{Start:yyyy-MM-dd}', 500)");
            }

            public void Update(string student, string set) => Db.Exec($"update tb_student_transport set {set} where student_id = '{student}'");

            /// <summary>"bus@date" rows of a student, oldest first ("-" = not known).</summary>
            public string History(string student) => Db.Scalar<string>(
                $"select coalesce(string_agg(coalesce(h.vehicle_id::text, '-') || '@' || to_char(h.from_date, 'YYYY-MM-DD'), ',' order by h.from_date), '') from tb_student_transport_vehicles h join tb_student_transport t using (student_transport_id) where t.student_id = '{student}'");

            public StudentBusService Service() => new(new StudentBusRepository(Db.Ctx()), NullLogger<StudentBusService>.Instance);
            public Task<ApiResponse<SetStudentBusResultDto>> Set(long bus, params string[] students) =>
                Service().SetAsync(School, new SetStudentBusRequest { VehicleId = bus, StudentIds = students.ToList() }, 1, default);
            public void Dispose() => Db.Dispose();
        }

        private static string D(DateOnly d) => d.ToString("yyyy-MM-dd");

        [DbFact]
        public async Task The_only_bus_of_an_area_is_filled_in_and_a_shared_area_is_left_to_the_school()
        {
            using var w = new World();
            w.Assign("S1", w.AreaOne);
            w.Assign("S2", w.AreaTwo);
            Assert.Equal($"{w.Bus1}@{D(Start)}", w.History("S1"));
            Assert.Equal("", w.History("S2"));

            var list = (await w.Service().ListAsync(School, default)).Data!;
            Assert.Equal(1, list.WithoutBus);
            Assert.Equal(new[] { w.Bus1, w.Bus2 }, list.Students.Single(s => s.StudentId == "S2").AreaVehicleIds);
            Assert.DoesNotContain(list.Vehicles, v => v.VehicleId == w.ForeignBus);

            // the first choice counts from the day transport started
            Assert.Equal(1, (await w.Set(w.Bus2, "S2")).Data!.Changed);
            Assert.Equal($"{w.Bus2}@{D(Start)}", w.History("S2"));
        }

        [DbFact]
        public async Task A_change_of_bus_or_area_keeps_the_earlier_months()
        {
            using var w = new World();
            var today = SchoolClock.Today();
            w.Assign("S1", w.AreaOne);
            Assert.Equal(1, (await w.Set(w.Bus2, "S1")).Data!.Changed);
            Assert.Equal($"{w.Bus1}@{D(Start)},{w.Bus2}@{D(today)}", w.History("S1"));
            Assert.Equal(0, (await w.Set(w.Bus2, "S1")).Data!.Changed);

            w.Update("S1", $"area_id = {w.AreaTwo}");   // two buses serve it: the old bus ends today and nothing is guessed
            Assert.Equal($"{w.Bus1}@{D(Start)},-@{D(today)}", w.History("S1"));

            // stopping keeps the history
            w.Update("S1", $"status_id = {w.Inactive}");
            Assert.Equal($"{w.Bus1}@{D(Start)},-@{D(today)}", w.History("S1"));
        }

        [DbFact]
        public async Task Another_schools_bus_or_student_is_refused_and_nothing_changes()
        {
            using var w = new World();
            w.Assign("S1", w.AreaOne);
            var before = w.History("S1");
            Assert.Equal(404, (await w.Set(w.ForeignBus, "S1")).StatusCode);
            Assert.Equal(404, (await w.Set(w.Bus2, "S1", "NOBODY")).StatusCode);
            Assert.Equal(404, (await w.Service().SetAsync(Other, new SetStudentBusRequest { VehicleId = w.ForeignBus, StudentIds = new() { "S1" } }, 1, default)).StatusCode);
            Assert.Equal(before, w.History("S1"));
        }

        [DbFact]
        public void The_script_fills_existing_assignments_and_changes_no_money()
        {
            using var w = new World(script: false);
            w.Assign("S1", w.AreaOne);
            w.Assign("S2", w.AreaTwo);
            const string money = "select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) from tb_student_transport x";
            var before = w.Db.Scalar<string>(money);
            w.Db.Exec(World.Script());
            w.Db.Exec(World.Script());   // twice: no second row
            Assert.Equal(before, w.Db.Scalar<string>(money));
            Assert.Equal($"{w.Bus1}@{D(Start)}", w.History("S1"));
            Assert.Equal("", w.History("S2"));
        }
    }
}
