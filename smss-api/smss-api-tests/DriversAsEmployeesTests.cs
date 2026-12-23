using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// A driver is an employee (same id): against a real scratch PostgreSQL with scripts 33 to 35. Services are wired as Program.cs wires them,
    /// one DbContext per call, so the driver service's transaction really covers the employee writes.
    /// </summary>
    public class DriversAsEmployeesTests
    {
        private const string A = TaxDb.SchoolA, B = TaxDb.SchoolB;

        private static DriverService Drivers(TaxDb db)
        {
            var c = db.Ctx();
            return new(new DriverRepository(c), new EmployeeRepository(c), Fake.Of<IFileStorageService>(), new FakeNotifier(), NullLogger<DriverService>.Instance);
        }
        private static EmployeeService Employees(TaxDb db) => new(new EmployeeRepository(db.Ctx()), Fake.Of<IFileStorageService>(), new FakeNotifier(), NullLogger<EmployeeService>.Instance);
        private static EmployeeDesignationService Designations(TaxDb db) => new(new EmployeeDesignationRepository(db.Ctx()), NullLogger<EmployeeDesignationService>.Instance);
        private static DriverDutyService Duty(TaxDb db) => new(new DriverDutyRepository(db.Ctx()), Options.Create(new TransportLiveOptions()), TimeProvider.System, NullLogger<DriverDutyService>.Instance);

        private static DriverRequest Req(string first = "Ramesh", string last = "Yadav", string dl = "DL-0420110149646", string mobile = "9000000011", string? email = null, long? vehicle = null) => new()
        {
            FirstName = first, LastName = last, DateOfBirth = new DateOnly(1985, 4, 12), DateOfJoining = new DateOnly(2022, 6, 1),
            MobileNumber = mobile, Email = email, Address = "12 Main Road", DlNumber = dl, DlValidUpto = new DateOnly(2035, 5, 1), VehicleId = vehicle
        };

        private static async Task<DriverDto> Add(TaxDb db, DriverRequest? req = null, string school = A)
        {
            var r = await Drivers(db).CreateAsync(school, req ?? Req(), default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static long Vehicle(TaxDb db, string school = A, string label = "Bus 9", string plate = "UP32ZZ0009")
        {
            db.Exec($@"insert into tb_vehicles (school_id, vehicle_label, registration_number, vehicle_type_id, ownership_id, status_id)
                       select '{school}', '{label}', '{plate}', (select min(vehicle_type_id) from lut_vehicle_type), (select min(ownership_id) from lut_vehicle_ownership), 1");
            return db.Scalar<long>($"select vehicle_id from tb_vehicles where school_id = '{school}' and vehicle_label = '{label}'");
        }

        private static long UserIdOf(TaxDb db, string driverId) => db.Scalar<long>($"select user_id from tb_users where org_user_id = '{driverId}'");
        private static string LoginStatus(TaxDb db, string driverId) => db.Scalar<string>($"select s.sname from tb_users u join lut_status s on s.sid = u.status_id where u.org_user_id = '{driverId}'");

        private static EmployeeRequest Edit(EmployeeDto e, long? employmentStatus = null, long? designation = null, string? type = null) => new()
        {
            DesignationId = designation ?? e.DesignationId, DepartmentId = e.DepartmentId, EmploymentStatusId = employmentStatus ?? e.EmploymentStatusId, EmployeeType = type ?? e.EmployeeType,
            FirstName = e.FirstName, LastName = e.LastName, DateOfBirth = e.DateOfBirth, MobileNumber = e.MobileNumber, Address = e.Address, DateOfJoining = e.DateOfJoining
        };

        [DbFact]
        public async Task Adding_a_driver_creates_the_employee_record_under_the_same_id_and_it_shows_in_All_Employees_and_its_filters()
        {
            using var db = new TaxDb();
            var one = await Add(db);
            var two = await Add(db, Req("Sunil", "Singh", "DL-0420110149647", "9000000012"));

            Assert.Equal(("Ramesh Yadav", "Ramesh", "Yadav", new DateOnly(1985, 4, 12), new DateOnly(2022, 6, 1)), (one.FullName, one.FirstName, one.LastName, one.DateOfBirth, one.DateOfJoining));
            Assert.True(one.IsWorking);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_employee_designations where school_id = '{A}' and lower(designation_name) = 'driver'"));   // made once, then reused
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_employee_departments where school_id = '{A}' and lower(department_name) = 'transport'"));

            var all = (await Employees(db).ListAsync(A, "Ramesh", null, null, null, null, null, 1, 10, default)).Data!;
            var row = Assert.Single(all.Items, x => x.EmployeeId == one.DriverId);
            Assert.Equal(("Driver", "Transport", "Non-Teaching", "Ramesh Yadav"), (row.DesignationName, row.DepartmentName, row.EmployeeType, row.FullName));

            var byDesignation = (await Employees(db).ListAsync(A, null, row.DesignationId, row.DepartmentId, null, "Non-Teaching", null, 1, 50, default)).Data!;
            Assert.Equal(new[] { one.DriverId, two.DriverId }.OrderBy(x => x), byDesignation.Items.Select(x => x.EmployeeId).OrderBy(x => x));
            Assert.Equal(one.DriverId, Assert.Single((await Drivers(db).ListAsync(A, "ramesh yadav", null, null, 1, 10, default)).Data!.Items).DriverId);
        }

        [DbFact]
        public async Task Editing_a_driver_edits_the_employee_record_and_the_email_is_unique_among_employees()
        {
            using var db = new TaxDb();
            var d = await Add(db);
            var changed = Req("Ramesh Kumar", "Yadav", mobile: "9000000099", email: "ramesh@driver.test");
            var r = await Drivers(db).UpdateAsync(A, d.DriverId, changed, default);
            Assert.True(r.Status, r.Message);
            Assert.Equal("Ramesh Kumar|9000000099|ramesh@driver.test", db.Scalar<string>($"select first_name || '|' || mobile_number || '|' || email from tb_employees where employee_id = '{d.DriverId}'"));

            db.Exec($"update tb_employees set email = 'clerk@school.test' where employee_id = (select min(employee_id) from tb_employees where school_id = '{A}' and employee_id <> '{d.DriverId}')");
            var clash = await Drivers(db).CreateAsync(A, Req("Other", "Man", "DL-0420110149000", email: "CLERK@school.test"), default);
            Assert.Equal((409, "Another employee in this school already uses this email."), (clash.StatusCode, clash.Message));
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_drivers where school_id = '{A}'"));
        }

        [DbFact]
        public async Task The_Driver_designation_cannot_be_renamed_or_switched_off()
        {
            using var db = new TaxDb();
            await Add(db);
            var id = db.Scalar<long>($"select designation_id from tb_employee_designations where school_id = '{A}' and designation_name = 'Driver'");

            var rename = await Designations(db).UpdateAsync(A, id, new UpdateEmployeeDesignationRequest { DesignationName = "Chauffeur" });
            var off = await Designations(db).ToggleStatusAsync(A, id);
            Assert.Equal((409, 409), (rename.StatusCode, off.StatusCode));
            Assert.Contains("cannot be renamed or deactivated", off.Message);
            Assert.Equal("Driver|1", db.Scalar<string>($"select designation_name || '|' || status_id from tb_employee_designations where designation_id = {id}"));

            var describe = await Designations(db).UpdateAsync(A, id, new UpdateEmployeeDesignationRequest { DesignationName = "Driver", Description = "Drives the school buses" });
            Assert.True(describe.Status, describe.Message);
            Assert.True(((EmployeeDesignationResponse)describe.Data!).IsProtected);

            // switched off some other way (old data): it can be switched back on; every other designation behaves as before
            db.Exec($"update tb_employee_designations set status_id = 2 where designation_id = {id}");
            Assert.True((await Designations(db).ToggleStatusAsync(A, id)).Status);
            var clerk = db.Scalar<long>($"select designation_id from tb_employee_designations where school_id = '{A}' and designation_name = 'Office Clerk'");
            Assert.True((await Designations(db).ToggleStatusAsync(A, clerk)).Status);
            Assert.Equal(404, (await Designations(db).ToggleStatusAsync(B, id)).StatusCode);
        }

        [DbFact]
        public async Task A_drivers_employee_record_keeps_the_designation_and_type_and_gets_no_staff_login()
        {
            using var db = new TaxDb();
            var d = await Add(db);
            var e = (await Employees(db).GetAsync(A, d.DriverId, default)).Data!;
            var clerk = db.Scalar<long>($"select designation_id from tb_employee_designations where school_id = '{A}' and designation_name = 'Office Clerk'");

            Assert.Equal(409, (await Employees(db).UpdateAsync(A, d.DriverId, Edit(e, designation: clerk), default)).StatusCode);
            Assert.Equal(409, (await Employees(db).UpdateAsync(A, d.DriverId, Edit(e, type: "Teaching"), default)).StatusCode);
            Assert.True((await Employees(db).UpdateAsync(A, d.DriverId, Edit(e), default)).Status);

            var teacher = db.Scalar<long>("select role_id from lut_roles where role_code = 'TEACHER'");
            var login = await Employees(db).CreateLoginAsync(A, d.DriverId, new CreateEmployeeLoginRequest { RoleIds = new() { teacher } }, default);
            Assert.Equal((409, "This employee is a driver. Create their sign-in from the Drivers page."), (login.StatusCode, login.Message));
        }

        [DbFact]
        public async Task A_driver_drives_and_signs_in_only_while_the_employee_record_is_working_and_the_driver_record_is_active()
        {
            using var db = new TaxDb();
            var d = await Add(db, Req(vehicle: Vehicle(db)));
            Assert.True((await Drivers(db).CreateLoginAsync(A, d.DriverId, default)).Status);
            var user = UserIdOf(db, d.DriverId);
            db.Exec($"insert into tb_refresh_tokens (user_id, token_hash, expires_at) values ({user}, repeat('c', 64), now() + interval '1 day')");
            var started = await Duty(db).StartAsync(A, user, default);
            Assert.True(started.Status, started.Message);
            Assert.Single((await Duty(db).GetLiveAsync(A, null, null, default)).Data!.Items);

            // the employee record is switched off: off duty at once, sign-in off and not renewable; the driver record itself is untouched
            Assert.True((await Employees(db).ToggleStatusAsync(A, d.DriverId, default)).Status);
            Assert.Equal("DRIVER_DEACTIVATED", db.Scalar<string>($"select end_reason from tb_driver_duty_sessions where driver_id = '{d.DriverId}'"));
            Assert.Equal("Inactive", LoginStatus(db, d.DriverId));
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_refresh_tokens where user_id = {user} and revoked_at is null"));
            Assert.Empty((await Duty(db).GetLiveAsync(A, null, null, default)).Data!.Items);
            var off = (await Drivers(db).GetAsync(A, d.DriverId, default)).Data!;
            Assert.Equal(("Active", false), (off.StatusName, off.IsWorking));
            Assert.Equal(403, (await Duty(db).StartAsync(A, user, default)).StatusCode);

            Assert.True((await Employees(db).ToggleStatusAsync(A, d.DriverId, default)).Status);
            Assert.Equal("Active", LoginStatus(db, d.DriverId));

            // resigned: the same, through the employee form; the Drivers page cannot switch them back on
            var resigned = db.Scalar<long>("select employment_status_id from lut_employment_status where status_code = 'RESIGNED'");
            var e = (await Employees(db).GetAsync(A, d.DriverId, default)).Data!;
            Assert.True((await Employees(db).UpdateAsync(A, d.DriverId, Edit(e, employmentStatus: resigned), default)).Status);
            Assert.Equal("Inactive", LoginStatus(db, d.DriverId));
            Assert.True((await Drivers(db).ToggleStatusAsync(A, d.DriverId, default)).Status);                 // deactivate on the Drivers page
            var again = await Drivers(db).ToggleStatusAsync(A, d.DriverId, default);
            Assert.Equal(409, again.StatusCode);
            Assert.Contains("employment has ended", again.Message);
        }

        [DbFact]
        public async Task Deactivating_on_the_Drivers_page_stops_the_driving_but_keeps_the_employment()
        {
            using var db = new TaxDb();
            var d = await Add(db);
            Assert.True((await Drivers(db).CreateLoginAsync(A, d.DriverId, default)).Status);
            Assert.True((await Drivers(db).ToggleStatusAsync(A, d.DriverId, default)).Status);

            Assert.Equal("Inactive", LoginStatus(db, d.DriverId));
            Assert.Equal("Active", (await Employees(db).GetAsync(A, d.DriverId, default)).Data!.StatusName);
            // saving the employee record does not re-open the driver's sign-in
            var e = (await Employees(db).GetAsync(A, d.DriverId, default)).Data!;
            Assert.True((await Employees(db).UpdateAsync(A, d.DriverId, Edit(e), default)).Status);
            Assert.Equal("Inactive", LoginStatus(db, d.DriverId));
        }

        [DbFact]
        public async Task Drivers_get_staff_notices_and_can_apply_for_their_own_leave()
        {
            using var db = new TaxDb();
            var d = await Add(db);
            Assert.True((await Drivers(db).CreateLoginAsync(A, d.DriverId, default)).Status);
            var user = UserIdOf(db, d.DriverId);

            var notices = new NoticeService(new NoticeRepository(db.Ctx()), NullLogger<NoticeService>.Instance);
            var posted = await notices.CreateAsync(A, new NoticeCaller(TaxDb.UserA, true, true), new SaveNoticeRequest { Title = "Staff meeting", Body = "Monday", Audience = "STAFF" }, default);
            Assert.True(posted.Status, posted.Message);
            var mine = await new NoticeService(new NoticeRepository(db.Ctx()), NullLogger<NoticeService>.Instance).GetMyAsync(A, new NoticeCaller(user, false, false), false, null, null, default);
            Assert.Contains(mine.Data!, n => n.Title == "Staff meeting");

            var leave = new EmployeeLeaveService(new LeaveRepository(db.Ctx()), NullLogger<EmployeeLeaveService>.Instance);
            var day = SchoolClock.Today().AddDays(3);
            var applied = await leave.ApplyAsync(A, user, false, new ApplyEmployeeLeaveRequest { LeaveTypeId = 1, FromDate = day, ToDate = day, Reason = "Family" }, default);
            Assert.True(applied.Status, applied.Message);
            Assert.Equal(d.DriverId, applied.Data!.EmployeeId);
            var other = db.Scalar<string>($"select min(employee_id) from tb_employees where school_id = '{A}' and employee_id <> '{d.DriverId}'");
            var forOther = await new EmployeeLeaveService(new LeaveRepository(db.Ctx()), NullLogger<EmployeeLeaveService>.Instance)
                .ApplyAsync(A, user, false, new ApplyEmployeeLeaveRequest { EmployeeId = other, LeaveTypeId = 1, FromDate = day, ToDate = day, Reason = "x" }, default);
            Assert.Equal(403, forOther.StatusCode);
        }

        [DbFact]
        public async Task The_dashboard_Employees_card_and_the_billing_count_include_drivers()
        {
            using var db = new TaxDb();
            var dashboard = () => new SchoolAdminDashboardRepository(db.Ctx()).EmployeesAsync(A, 1, default);
            var billing = () => new SubscriptionRepository(db.Ctx()).CountBillableUsersAsync(A, 1, default);
            var (cardBefore, billBefore) = (await dashboard(), await billing());

            var d = await Add(db);
            var (card, bill) = (await dashboard(), await billing());
            Assert.Equal((cardBefore.Drivers + 1, cardBefore.Total + 1), (card.Drivers, card.Total));
            Assert.Equal((billBefore.Staff + 1, billBefore.Teachers), (bill.Staff, bill.Teachers));   // billed as staff where staff billing is on

            // off the road but still employed: still counted and billed. Employee record off: neither.
            Assert.True((await Drivers(db).ToggleStatusAsync(A, d.DriverId, default)).Status);
            Assert.Equal((card.Drivers, bill.Staff), ((await dashboard()).Drivers, (await billing()).Staff));
            Assert.True((await Employees(db).ToggleStatusAsync(A, d.DriverId, default)).Status);
            Assert.Equal((cardBefore.Drivers, billBefore.Staff), ((await dashboard()).Drivers, (await billing()).Staff));
        }

        [DbFact]
        public async Task Another_school_cannot_see_or_change_a_driver()
        {
            using var db = new TaxDb();
            var d = await Add(db);
            Assert.Equal(404, (await Drivers(db).GetAsync(B, d.DriverId, default)).StatusCode);
            Assert.Equal(404, (await Drivers(db).UpdateAsync(B, d.DriverId, Req("Hijack"), default)).StatusCode);
            Assert.Equal(404, (await Drivers(db).ToggleStatusAsync(B, d.DriverId, default)).StatusCode);
            Assert.Equal(404, (await Drivers(db).CreateLoginAsync(B, d.DriverId, default)).StatusCode);
            Assert.Equal(404, (await Employees(db).GetAsync(B, d.DriverId, default)).StatusCode);
            Assert.Equal(404, (await Employees(db).ToggleStatusAsync(B, d.DriverId, default)).StatusCode);
            Assert.Empty((await Drivers(db).ListAsync(B, null, null, null, 1, 50, default)).Data!.Items);
            Assert.DoesNotContain((await Employees(db).ListAsync(B, null, null, null, null, null, null, 1, 100, default)).Data!.Items, x => x.EmployeeId == d.DriverId);
            Assert.Equal("Ramesh", db.Scalar<string>($"select first_name from tb_employees where employee_id = '{d.DriverId}'"));
        }

        [DbFact]
        public async Task A_driver_migrated_by_script_35_keeps_the_same_id_login_duty_history_and_live_map()
        {
            using var db = new TaxDb();
            var vehicle = Vehicle(db);
            // the shape before the script: a driver row with its own name and no employee record
            db.Exec("alter table tb_drivers drop constraint fk_tb_drivers_employee");
            db.Exec($@"insert into tb_drivers (driver_id, school_id, full_name, mobile_number, address, dl_number, dl_valid_upto, vehicle_id, status_id)
                       values ('GHS001DR001', '{A}', 'Ramesh Kumar Yadav', '9000000011', '12 Road', 'DL000001', '2035-01-01', {vehicle}, 1)");
            db.Exec($@"insert into tb_users (school_id, user_type, org_user_id, display_name, password_hash, is_first_login, status_id) values ('{A}', 'Driver', 'GHS001DR001', 'Ramesh Kumar Yadav', 'kept-hash', false, 1)");
            db.Exec($@"insert into tb_user_roles (user_id, role_id) select user_id, (select role_id from lut_roles where role_code = 'DRIVER') from tb_users where org_user_id = 'GHS001DR001'");
            db.Exec($@"insert into tb_driver_duty_sessions (school_id, driver_id, vehicle_id, started_at, ended_at, end_reason, tracking_token_hash)
                       values ('{A}', 'GHS001DR001', {vehicle}, now() - interval '1 day', now() - interval '23 hour', 'DRIVER_ENDED', repeat('a', 64))");

            var script = File.ReadAllText(Path.Combine(Root(), "..", "Docs", "smss-drivers-as-employees-RUN-ME.sql"));
            var filled = script.Replace("CREATE TEMP TABLE _drv_values (driver_id varchar(20), first_name text, last_name text, date_of_birth date, date_of_joining date) ON COMMIT DROP;",
                "CREATE TEMP TABLE _drv_values (driver_id varchar(20), first_name text, last_name text, date_of_birth date, date_of_joining date) ON COMMIT DROP;\n"
                + "INSERT INTO _drv_values VALUES ('GHS001DR001', NULL, NULL, DATE '1985-04-12', DATE '2022-06-01');");
            Assert.NotEqual(script, filled);

            // with the block empty it refuses and changes nothing
            var refused = Assert.ThrowsAny<Npgsql.PostgresException>(() => db.Exec(script));
            Assert.Contains("NOT MIGRATED", refused.MessageText);
            Assert.Equal(0, db.Scalar<int>("select count(*) from tb_employees where employee_id = 'GHS001DR001'"));

            db.Exec(filled);
            db.Exec(filled);   // second run: nothing changes
            Assert.Equal("Ramesh Kumar|Yadav|2022-06-01", db.Scalar<string>("select first_name || '|' || last_name || '|' || date_of_joining::text from tb_employees where employee_id = 'GHS001DR001'"));
            Assert.Equal("kept-hash", db.Scalar<string>("select password_hash from tb_users where org_user_id = 'GHS001DR001'"));

            // the mobile app's calls, by the same login
            var user = UserIdOf(db, "GHS001DR001");
            var me = await Duty(db).GetMeAsync(A, user, default);
            Assert.True(me.Status, me.Message);
            Assert.Equal(("GHS001DR001", "Ramesh Kumar Yadav", true), (me.Data!.DriverId, me.Data.FullName, me.Data.CanStartDuty));
            var start = await Duty(db).StartAsync(A, user, default);
            Assert.True(start.Status, start.Message);
            var fix = await Duty(db).RecordLocationAsync(start.Data!.TrackingToken, new DutyLocationRequest { Latitude = 26.85, Longitude = 80.95, RecordedAt = DateTimeOffset.UtcNow }, default);
            Assert.True(fix.Status, fix.Message);
            var live = Assert.Single((await Duty(db).GetLiveAsync(A, null, null, default)).Data!.Items);
            Assert.Equal(("GHS001DR001", "Ramesh Kumar Yadav"), (live.DriverId, live.DriverName));
            Assert.NotNull(live.Latitude);
            Assert.Equal(2, db.Scalar<int>("select count(*) from tb_driver_duty_sessions where driver_id = 'GHS001DR001'"));
            Assert.True((await Duty(db).EndForDriverAsync(A, user, default)).Status);

            // and the next driver is numbered after the migrated one
            Assert.EndsWith("DR002", (await Add(db, Req("Next", "One", "DL-0420110149648", "9000000013"))).DriverId);
        }

        [DbFact]
        public async Task A_salary_given_on_Add_Driver_is_saved_with_the_driver_and_shows_in_Payroll()
        {
            using var db = new TaxDb();
            var req = Req();
            req.MonthlySalary = 14500.50m;
            var r = await Drivers(db).CreateAsync(A, req, default, TaxDb.UserA);
            Assert.True(r.Status, r.Message);
            var id = r.Data!.DriverId;
            Assert.Equal("14500.50|2022-06-01|120", db.Scalar<string>($"select monthly_amount::text || '|' || effective_from::text || '|' || recorded_by from tb_employee_salaries where employee_id = '{id}'"));

            var today = SchoolClock.Today();
            var month = await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance).GetMonthAsync(A, today.Month, today.Year, TaxDb.UserA, true, default);
            Assert.True(month.Status, month.Message);
            var row = Assert.Single(month.Data!.Rows, x => x.EmployeeId == id);
            Assert.Equal(14500.50m, row.SalaryAmount);
            var paid = await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance)
                .PayAsync(A, new PaySalaryRequest { EmployeeId = id, Month = today.Month, Year = today.Year, Amount = 14500.50m, PaymentDate = today, PaymentMode = "Cash" }, TaxDb.UserA, true, default);
            Assert.True(paid.Status, paid.Message);

            // a salary now stands: the joining date cannot move past it, and the Drivers page cannot change the salary
            var later = Req(); later.DateOfJoining = new DateOnly(2023, 1, 1);
            Assert.Equal(409, (await Drivers(db).UpdateAsync(A, id, later, default)).StatusCode);
            Assert.Equal(400, (await Drivers(db).UpdateAsync(A, id, req, default)).StatusCode);
        }

        [DbFact]
        public async Task A_bad_salary_on_Add_Driver_adds_nothing()
        {
            using var db = new TaxDb();
            var negative = Req(); negative.MonthlySalary = -1m;
            var early = Req(); early.MonthlySalary = 100m; early.SalaryEffectiveFrom = new DateOnly(2000, 1, 1);   // before the joining date
            Assert.Equal(400, (await Drivers(db).CreateAsync(A, negative, default, TaxDb.UserA)).StatusCode);
            Assert.Equal(400, (await Drivers(db).CreateAsync(A, early, default, TaxDb.UserA)).StatusCode);
            // the salary insert itself fails (an unknown user as recorder): the employee, driver and areas are rolled back with it
            var good = Req(); good.MonthlySalary = 100m;
            Assert.False((await Drivers(db).CreateAsync(A, good, default, 999999)).Status);
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_drivers where school_id = '{A}'"));
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_employees where school_id = '{A}' and employee_id like '%DR%'"));
        }

        [DbFact]
        public async Task The_employee_list_and_record_say_who_is_a_driver()
        {
            using var db = new TaxDb();
            var d = await Add(db);
            var list = (await Employees(db).ListAsync(A, null, null, null, null, null, null, 1, 100, default)).Data!.Items;
            Assert.Equal(d.DriverId, Assert.Single(list, x => x.IsDriver).EmployeeId);
            Assert.True((await Employees(db).GetAsync(A, d.DriverId, default)).Data!.IsDriver);
            Assert.False((await Employees(db).GetAsync(A, list.First(x => !x.IsDriver).EmployeeId, default)).Data!.IsDriver);
        }

        [Fact]
        public async Task A_driver_login_reaches_no_salary_payroll_or_other_employee()
        {
            var user = Fake.User(A, 501, "Driver");
            var employees = Fake.Of<IEmployeeService>();
            var salaries = Fake.Of<IEmployeeSalaryService>();
            var payroll = Fake.Of<IPayrollService>();
            var c = Fake.WithUser(new EmployeeController(employees, Fake.Of<IEmployeePhotoService>(), Fake.Of<IOnboardingService>(), Fake.Of<IStaffLoginService>()), user);
            var f = Fake.WithUser(new SchoolFinanceController(salaries, payroll), user);

            Assert.Equal(403, Fake.Code(await c.List(null, null, null, null, null, null, 1, 10, default)));
            Assert.Equal(403, Fake.Code(await c.Get("GHS001EM001", default)));
            Assert.Equal(403, Fake.Code(await c.GetMe(default)));
            Assert.Equal(403, Fake.Code(await f.GetSalary("GHS001DR001", default)));
            Assert.Equal(403, Fake.Code(await f.GetPayroll(1, 2026, default)));
            Assert.Equal(403, Fake.Code(await f.GetSalarySlip(1, default)));
            Assert.Empty(Fake.ProxyOf(employees).Calls);
            Assert.Empty(Fake.ProxyOf(salaries).Calls);
            Assert.Empty(Fake.ProxyOf(payroll).Calls);
        }

        private static string Root()
        {
            var d = new DirectoryInfo(AppContext.BaseDirectory);
            while (d != null && !Directory.Exists(Path.Combine(d.FullName, "smss-api-tests"))) d = d.Parent;
            return d!.FullName;
        }
    }
}
