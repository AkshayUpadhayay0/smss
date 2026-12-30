using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.context;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using Xunit;
using Xunit.Abstractions;

namespace smss_api_tests
{
    /// <summary>
    /// NO endpoint, list, report or export may return a school employee's salary to anyone but the School Admin and the Accountant, and only through SchoolFinanceController, the transactions list / cash book of SchoolLedgerController and the salary register of SchoolFinanceReportsController.
    /// The one other place is the salary TOTAL (never a person's row) on the School Admin's dashboard, for the School Admin alone.
    /// Three guards: (1) only the named source files touch the salary tables; (2) no response type outside school finance has a salary member;
    /// (3) every signed-in GET of the whole API is called, as every role, on a database holding a distinctive salary and payment, and the answers are searched for them.
    /// Plus: the answers of the writes that handle salary, as every role; and the application log and error messages, on success, refusal and database failure.
    /// </summary>
    public class SchoolSalaryLeakTests
    {
        private readonly ITestOutputHelper _out;
        public SchoolSalaryLeakTests(ITestOutputHelper o) => _out = o;

        private static string Root()
        {
            var d = new DirectoryInfo(AppContext.BaseDirectory);
            while (d != null && !Directory.Exists(Path.Combine(d.FullName, "smss-api-tests"))) d = d.Parent;
            return d!.FullName;
        }

        [Fact]
        public void Only_the_school_finance_code_touches_the_salary_tables()
        {
            var allowed = new[]
            {
                "SchoolFinanceEntities.cs", "dbContext.cs", "ISchoolPayrollRepository.cs", "SchoolPayrollRepository.cs", "SalaryRules.cs", "EmployeeSalaryService.cs", "PayrollService.cs",
                "SchoolLedgerRepository.cs",   // the transactions list and cash book: School Admin and Accountant only
                "VehicleEarningsRepository.cs",   // vehicle earnings (driver salary per bus): School Admin and Accountant only
                "IEmployeeRepository.cs", "EmployeeRepository.cs", "EmployeeService.cs",   // the form's write path only (the response tests below cover what comes back)
                "DriverService.cs",   // Add Driver's write path (the same two write-only fields) and the joining-date guard
            };
            var touches = new System.Text.RegularExpressions.Regex(@"\b(TbEmployeeSalary|TbSalaryPayment|EmployeeSalaries|SalaryPayments|tb_employee_salaries|tb_salary_payments)\b");
            var offenders = new[] { "smss-api", "smss-api-service-layer", "smss-api-db-layer" }
                .SelectMany(p => Directory.EnumerateFiles(Path.Combine(Root(), p), "*.cs", SearchOption.AllDirectories))
                .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}"))
                .Where(f => !allowed.Contains(Path.GetFileName(f)) && !Path.GetFileName(f).StartsWith("CompanyFinance", StringComparison.Ordinal) && !Path.GetFileName(f).StartsWith("CompanySalary", StringComparison.Ordinal))
                .Where(f => File.ReadLines(f).Any(l => touches.IsMatch(l) && !l.Contains("CompanySalary")))
                .Select(Path.GetFileName).ToList();
            Assert.True(offenders.Count == 0, "These files touch the salary tables and are not on the list: " + string.Join(", ", offenders));
        }

        [Fact]
        public void No_data_shape_outside_school_finance_has_a_salary_member()
        {
            var financeDtos = new[] { nameof(SalaryRevisionDto), nameof(EmployeeSalaryDto), nameof(SalaryRevisionRequest), nameof(SalaryPaymentDto), nameof(PayrollRowDto), nameof(PayrollMonthDto),
                                      nameof(PaySalaryRequest), nameof(BulkPayItemRequest), nameof(BulkPaySalaryRequest), nameof(BulkPayRowResultDto), nameof(BulkPayResultDto),
                                      nameof(SalaryRegisterRowDto), nameof(SalaryRegisterDto), nameof(SalarySlipDto),
                                      nameof(VehicleFiguresDto), nameof(VehicleEarningRowDto), nameof(VehicleEarningMonthDto),   // vehicle earnings: School Admin and Accountant only
                                      nameof(SchoolAdminDashboardMoneyDto) };   // salary TOTALS on the School Admin's own dashboard (the endpoint refuses every other role)
            var found = typeof(ApiResponse<object>).Assembly.GetTypes()
                .Where(t => t.Namespace == "smss_api_service_layer.dto" && !financeDtos.Contains(t.Name) && !t.Name.Contains("Company") && !t.Name.Contains("Finance") && !t.Name.Contains("SuperAdmin") && t.Name != "DashboardStatsDto")   // Company* and DashboardStatsDto are the Super Admin's own company, not a school's staff
                .SelectMany(t => t.GetProperties().Where(p => p.Name.Contains("Salary", StringComparison.OrdinalIgnoreCase)).Select(p => $"{t.Name}.{p.Name}"))
                .OrderBy(x => x).ToList();
            // the ONLY ones: the two optional WRITE-ONLY fields of the employee form and of Add Driver (request bodies; no action returns either)
            Assert.Equal(new[] { "DriverRequest.MonthlySalary", "DriverRequest.SalaryEffectiveFrom", "EmployeeRequest.MonthlySalary", "EmployeeRequest.SalaryEffectiveFrom" }, found);
        }

        // ---------------------------------------------------------------- the sweep
        private const string School = TaxDb.SchoolA, Emp = "GHS001EM005";
        private const long UserId = 120;   // the login of Emp, so that "my ..." endpoints answer with this employee
        private static readonly string[] Roles = { "Student", "Guardian", "Teacher", "Accountant", "Admission Staff", "Store Keeper", "Driver", "Principal", "School Admin", "Super Admin" };
        private static readonly string[] Needles = { "87654.32", "87654", "86123.45", "86123" };

        private static ServiceProvider Services(TaxDb db, ILoggerProvider? log = null)
        {
            var s = new ServiceCollection();
            s.AddLogging(b => { if (log != null) b.SetMinimumLevel(LogLevel.Trace).AddProvider(log); });
            s.AddSingleton<IConfiguration>(new ConfigurationBuilder().Build());
            s.AddSingleton(TimeProvider.System);
            s.AddOptions();
            if (log == null) s.AddScoped(_ => db.Ctx());
            else   // EF Core's own log lines (the SQL it runs and its failures) go to the same capture, configured as the app configures it
                s.AddScoped(sp => new dbContext(new DbContextOptionsBuilder<dbContext>().UseNpgsql(db.Conn).UseLoggerFactory(sp.GetRequiredService<ILoggerFactory>()).Options));
            s.AddMemoryCache();
            s.AddHttpClient();
            var assemblies = new[] { typeof(ApiResponse<object>).Assembly, typeof(dbContext).Assembly, typeof(AuthController).Assembly };
            var all = assemblies.SelectMany(a => a.GetTypes()).ToList();
            // a class that needs a path or another plain value (the file stores) can't be built here: its interface gets a fake (files are not what is searched)
            static bool Buildable(Type t) => t.IsClass && !t.IsAbstract && !t.ContainsGenericParameters && t.GetConstructors().Any(c => c.GetParameters().All(p => p.ParameterType != typeof(string) && !p.ParameterType.IsValueType));
            foreach (var t in all.Where(t => Buildable(t) && t.Namespace != null && (t.Namespace.Contains(".service") || t.Namespace.Contains(".helper") || t.Namespace.Contains(".repository")) && !typeof(Exception).IsAssignableFrom(t)))
                s.AddScoped(t);
            foreach (var i in all.Where(t => t.IsInterface && t.IsPublic && !t.ContainsGenericParameters))
            {
                var impl = all.FirstOrDefault(t => Buildable(t) && t.Name == i.Name[1..] && i.IsAssignableFrom(t)) ?? all.FirstOrDefault(t => Buildable(t) && i.IsAssignableFrom(t));
                if (impl != null) s.AddScoped(i, impl);
                else s.AddScoped(i, _ => typeof(Fake).GetMethod("Of")!.MakeGenericMethod(i).Invoke(null, new object?[] { null })!);
            }
            return s.BuildServiceProvider();
        }

        private sealed class Capture : ILoggerProvider, ILogger
        {
            public readonly System.Collections.Concurrent.ConcurrentQueue<string> Lines = new();
            public ILogger CreateLogger(string categoryName) => this;
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull { Lines.Enqueue("scope: " + state); return null; }
            public bool IsEnabled(LogLevel logLevel) => true;
            public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> formatter)
            {
                var values = state is IEnumerable<KeyValuePair<string, object?>> kv ? string.Join(" ", kv.Select(x => $"{x.Key}={x.Value}")) : state?.ToString();
                Lines.Enqueue($"{level} {formatter(state, ex)} | {values} | {ex}");
            }
            public void Dispose() { }
        }

        private static async Task<(int Code, string Body)> Call<T>(ServiceProvider provider, string role, Func<T, Task<IActionResult>> action) where T : ControllerBase
        {
            using var scope = provider.CreateScope();
            var c = ActivatorUtilities.CreateInstance<T>(scope.ServiceProvider);
            c.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "121"), new Claim("school_id", School), new Claim(ClaimTypes.Role, role) }, "test")),
                    RequestServices = scope.ServiceProvider
                }
            };
            var result = await action(c);
            var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            return result switch
            {
                ObjectResult o => (o.StatusCode ?? 200, JsonSerializer.Serialize(o.Value, json)),
                StatusCodeResult s => (s.StatusCode, ""),
                _ => (0, "")
            };
        }

        private static int _mobiles;
        /// <summary>A number of its own for every form: one school can't have two employees with the same mobile.</summary>
        private static string NewMobile() => "61" + Interlocked.Increment(ref _mobiles).ToString("D8");

        private static EmployeeRequest Form(TaxDb db, string email, decimal salary, DateOnly? from = null) => new()
        {
            DesignationId = db.Scalar<long>($"select min(designation_id) from tb_employee_designations where school_id = '{School}'"),
            DepartmentId = db.Scalar<long>($"select min(department_id) from tb_employee_departments where school_id = '{School}'"),
            EmployeeType = "Teaching", FirstName = "Leak", LastName = "Check", DateOfBirth = new DateOnly(1990, 1, 1), MobileNumber = NewMobile(), Email = email,
            Address = "Street 1", DateOfJoining = new DateOnly(2021, 4, 1), MonthlySalary = salary, SalaryEffectiveFrom = from
        };

        private static DriverRequest DriverForm(string email, string dl, decimal salary) => new()
        {
            FirstName = "Leak", LastName = "Driver", DateOfBirth = new DateOnly(1990, 1, 1), DateOfJoining = new DateOnly(2021, 4, 1), MobileNumber = "9876500001", Email = email,
            Address = "Street 1", DlNumber = dl, DlValidUpto = new DateOnly(2035, 1, 1), MonthlySalary = salary
        };

        private static bool HasSalary(string text) => text.Contains("87654") || text.Contains("86123");

        /// <summary>Every write that handles salary, as every role, on success and refusal; then again with the database failing. Returns each answer.</summary>
        private static async Task<List<(string Action, string Role, int Code, string Body)>> RunWrites(TaxDb db, ServiceProvider provider)
        {
            var today = SchoolClock.Today();
            var answers = new List<(string, string, int, string)>();
            async Task Add<T>(string action, string role, Func<T, Task<IActionResult>> run) where T : ControllerBase
            {
                var (code, body) = await Call(provider, role, run);
                answers.Add((action, role, code, body));
            }
            PaySalaryRequest Pay(string employee, decimal amount, string? note = null) => new()
            { EmployeeId = employee, Month = today.Month, Year = today.Year, Amount = amount, PaymentDate = today, PaymentMode = "Cash", DifferenceNote = note };

            var n = 0;
            foreach (var role in Roles)
            {
                // employee create and update, with a salary in the request
                await Add<EmployeeController>("Employee.Create", role, c => c.Create(Form(db, $"leak{++n}@x.test", 87654.32m), default));
                var made = db.Scalar<string>("select coalesce(max(employee_id), '') from tb_employees where email like 'leak%'");
                var target = made.Length > 0 ? made : Emp;
                await Add<EmployeeController>("Employee.Update", role, c => c.Update(target, Form(db, "upd" + target + "@x.test", 86123.45m, today), default));
                await Add<EmployeeController>("Employee.Update.sameDate", role, c => c.Update(target, Form(db, "upd" + target + "@x.test", 87654m, today), default));   // refused: that date has a salary
                // Add Driver with a salary, and a salary sent to the driver update (refused)
                await Add<DriversController>("Driver.Create", role, c => c.Create(DriverForm($"drv{++n}@x.test", $"DL-LEAK-{n:D4}", 87654.32m), default));
                var driver = db.Scalar<string>("select coalesce(max(employee_id), '') from tb_employees where email like 'drv%'");
                await Add<DriversController>("Driver.Update", role, c => c.Update(driver.Length > 0 ? driver : "GHS001DR999", DriverForm("drvu@x.test", "DL-LEAK-9999", 86123.45m), default));
                // payroll: mark paid, again (refused), a different amount without a note (refused), bulk, void, void again (refused)
                await Add<SchoolFinanceController>("Payroll.Pay", role, c => c.Pay(Pay(target, 86123.45m, "adjusted"), default));
                await Add<SchoolFinanceController>("Payroll.Pay.twice", role, c => c.Pay(Pay(target, 86123.45m, "adjusted"), default));
                await Add<SchoolFinanceController>("Payroll.Pay.noNote", role, c => c.Pay(Pay(Emp, 86123m), default));
                await Add<SchoolFinanceController>("Payroll.PayBulk", role, c => c.PayBulk(new BulkPaySalaryRequest
                {
                    Month = today.Month, Year = today.Year, PaymentDate = today, PaymentMode = "Cash",
                    Items = new() { new() { EmployeeId = Emp, Amount = 87654.32m }, new() { EmployeeId = target, Amount = 86123.45m }, new() { EmployeeId = "NOPE", Amount = 87654.32m } }
                }, default));
                var payment = db.Scalar<long>("select coalesce(max(salary_payment_id), 0) from tb_salary_payments where status = 'Active'");
                await Add<SchoolFinanceController>("Payroll.Void", role, c => c.VoidPayment(payment, new FinanceVoidRequest { Reason = "check" }, default));
                await Add<SchoolFinanceController>("Payroll.Void.twice", role, c => c.VoidPayment(payment, new FinanceVoidRequest { Reason = "check" }, default));
            }
            return answers;
        }

        private static TaxDb WriteWorld()
        {
            var db = new TaxDb();
            db.Exec($"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null where employee_id = '{Emp}'");
            db.Exec($"insert into tb_employee_salaries (school_id, employee_id, monthly_amount, effective_from, recorded_by) values ('{School}', '{Emp}', 87654.32, '2020-01-01', 121)");
            return db;
        }

        [DbFact]
        public async Task The_answers_of_the_salary_writes_carry_it_only_in_payroll_for_admin_and_accountant_and_never_in_a_message()
        {
            using var db = WriteWorld();
            using var provider = Services(db);
            var answers = await RunWrites(db, provider);

            foreach (var (action, role, code, body) in answers)
            {
                var finance = role is "School Admin" or "Accountant";
                if (action.StartsWith("Employee") || action.StartsWith("Driver")) Assert.False(HasSalary(body), $"{action} as {role} returned the salary: {body}");   // nobody, not even the School Admin
                else if (!finance) { Assert.True(code == 403, $"{action} as {role}: {code}"); Assert.False(HasSalary(body), $"{action} as {role}: {body}"); }
                if (code >= 400) Assert.False(HasSalary(body), $"an error answer of {action} as {role} names an amount: {body}");
                if (code > 0 && body.Length > 0) Assert.False(HasSalary(JsonDocument.Parse(body).RootElement.GetProperty("message").GetString()!), $"{action} as {role}: the message names an amount");
            }
            // not vacuous: the writes really happened, and payroll really answered the two roles with the amounts
            Assert.Contains(answers, a => a.Action == "Employee.Create" && a.Role == "School Admin" && a.Code == 201);
            Assert.Contains(answers, a => a.Action == "Driver.Create" && a.Role == "School Admin" && a.Code == 201);
            Assert.All(answers.Where(a => a.Action.StartsWith("Driver") && a.Role != "School Admin"), a => Assert.Equal(403, a.Code));   // Accountant included: drivers are School Admin only
            Assert.Contains(answers, a => a.Action == "Employee.Update" && a.Role == "School Admin" && a.Code == 200);
            Assert.Contains(answers, a => a.Action == "Employee.Update.sameDate" && a.Role == "School Admin" && a.Code == 409);
            foreach (var role in new[] { "School Admin", "Accountant" })
            {
                Assert.Contains(answers, a => a.Action.StartsWith("Payroll.Pay") && a.Role == role && a.Code == 201 && HasSalary(a.Body));
                Assert.Contains(answers, a => a.Action == "Payroll.Void" && a.Role == role && a.Code == 200 && HasSalary(a.Body));
                Assert.Contains(answers, a => a.Action == "Payroll.PayBulk" && a.Role == role && a.Code == 200);
            }
        }

        [DbFact]
        public async Task The_application_log_never_holds_a_salary_amount_even_when_the_database_fails()
        {
            using var db = WriteWorld();
            var log = new Capture();
            using var provider = Services(db, log);
            await RunWrites(db, provider);
            await Call<SchoolFinanceController>(provider, "School Admin", c => c.AddSalary(Emp, new SalaryRevisionRequest { MonthlyAmount = 86123.45m, EffectiveFrom = new DateOnly(2022, 1, 1) }, default));

            // now the database itself refuses the rows: PostgreSQL's error detail holds the whole failing row, amounts included
            db.Exec("alter table tb_employee_salaries add constraint zz_fail check (monthly_amount <> 87654.32) not valid; alter table tb_salary_payments add constraint zz_fail check (amount <> 86123.45) not valid; update tb_salary_payments set status = status where false");
            var today = SchoolClock.Today();
            var failures = new[]
            {
                await Call<EmployeeController>(provider, "School Admin", c => c.Create(Form(db, "boom@x.test", 87654.32m), default)),
                await Call<SchoolFinanceController>(provider, "School Admin", c => c.AddSalary(Emp, new SalaryRevisionRequest { MonthlyAmount = 87654.32m, EffectiveFrom = new DateOnly(2023, 1, 1) }, default)),
                await Call<SchoolFinanceController>(provider, "School Admin", c => c.Pay(new PaySalaryRequest { EmployeeId = Emp, Month = today.Month == 1 ? 12 : today.Month - 1, Year = today.Month == 1 ? today.Year - 1 : today.Year, Amount = 86123.45m, PaymentDate = today, PaymentMode = "Cash", DifferenceNote = "n" }, default)),
            };
            foreach (var (code, body) in failures) { Assert.True(code == 500, $"{code} {body}"); Assert.False(HasSalary(body), body); }

            var lines = log.Lines.ToList();
            var bad = lines.Where(HasSalary).Take(3).ToList();
            Assert.True(bad.Count == 0, "A salary amount reached the log: " + string.Join(" || ", bad));
            // not vacuous: EF's SQL and the three failures were captured
            Assert.Contains(lines, l => l.Contains("tb_employee_salaries"));
            Assert.Contains(lines, l => l.StartsWith("Error") && l.Contains("zz_fail"));
        }

        [Fact]
        public void The_app_never_asks_for_parameter_values_error_detail_or_request_bodies_in_its_logs()
        {
            var risky = new System.Text.RegularExpressions.Regex(@"EnableSensitiveDataLogging|Include\s*Error\s*Detail|IncludeErrorDetail|UseHttpLogging|AddHttpLogging|UseW3CLogging");
            var offenders = new[] { "smss-api", "smss-api-service-layer", "smss-api-db-layer" }
                .SelectMany(p => Directory.EnumerateFiles(Path.Combine(Root(), p), "*.*", SearchOption.AllDirectories))
                .Where(f => (f.EndsWith(".cs") || (f.EndsWith(".json") && Path.GetFileName(f).StartsWith("appsettings"))) && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}"))
                .Where(f => risky.IsMatch(File.ReadAllText(f))).Select(Path.GetFileName).ToList();
            Assert.True(offenders.Count == 0, "These would put salary values into logs: " + string.Join(", ", offenders));
        }

        private static object? Argument(ParameterInfo p, DateOnly today, long sectionId, long yearId)
        {
            var n = p.Name!.ToLowerInvariant();
            var t = Nullable.GetUnderlyingType(p.ParameterType) ?? p.ParameterType;
            if (n == "sectionid") return (object)sectionId;
            if (n == "academicyearid") return (object)yearId;
            if (n == "type" && t == typeof(string)) return p.Member.DeclaringType == typeof(SchoolLedgerController) ? null : "STAFF";   // the transactions list: no type = everything
            if (t == typeof(CancellationToken)) return default(CancellationToken);
            if (t == typeof(string)) return n == "schoolid" ? School : n == "employeeid" ? Emp : n == "studentid" ? "GHS001ST001" : p.HasDefaultValue ? p.DefaultValue : null;
            if (n == "month") return (object)today.Month;
            if (n == "year") return p.Member.DeclaringType == typeof(SchoolFinanceReportsController) ? null : (object)today.Year;   // reports: no year = the current financial year
            if (n == "page") return 1;
            if (n == "pagesize") return 100;
            if (t == typeof(int) || t == typeof(long)) return p.HasDefaultValue ? p.DefaultValue : Nullable.GetUnderlyingType(p.ParameterType) != null ? null : Convert.ChangeType(1, t);
            if (t == typeof(bool)) return false;
            if (p.HasDefaultValue) return p.DefaultValue;
            if (Nullable.GetUnderlyingType(p.ParameterType) != null) return null;
            return t.IsValueType ? Activator.CreateInstance(t) : t.GetConstructor(Type.EmptyTypes) != null ? Activator.CreateInstance(t) : null;
        }

        [DbFact]
        public async Task No_signed_in_GET_of_the_whole_API_returns_the_salary_except_school_finance_to_admin_and_accountant()
        {
            using var db = new TaxDb();
            var today = SchoolClock.Today();
            db.Exec($"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null where employee_id = '{Emp}'");
            db.Exec($"insert into tb_employee_salaries (school_id, employee_id, monthly_amount, effective_from, recorded_by) values ('{School}', '{Emp}', 87654.32, '2020-01-01', {UserId})");
            db.Exec($@"insert into tb_salary_payments (school_id, employee_id, period_month, period_year, salary_id, salary_amount, amount, difference_note, payment_date, payment_mode, voucher_number, recorded_by)
                       select '{School}', '{Emp}', {today.Month}, {today.Year}, salary_id, 87654.32, 86123.45, 'seed', date '{today:yyyy-MM-dd}', 'Cash', 'SAL-LEAK-1', {UserId} from tb_employee_salaries where employee_id = '{Emp}'");
            // a SECOND salary and payment: the totals a Principal may see are then neither person's figure, so the strict search below stays meaningful
            const string Other = "GHS001EM001";
            db.Exec($"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null where employee_id = '{Other}'");
            db.Exec($"insert into tb_employee_salaries (school_id, employee_id, monthly_amount, effective_from, recorded_by) values ('{School}', '{Other}', 1000, '2020-01-01', {UserId})");
            db.Exec($@"insert into tb_salary_payments (school_id, employee_id, period_month, period_year, salary_id, salary_amount, amount, payment_date, payment_mode, voucher_number, recorded_by)
                       select '{School}', '{Other}', {today.Month}, {today.Year}, salary_id, 1000, 1000, date '{today:yyyy-MM-dd}', 'Cash', 'SAL-LEAK-2', {UserId} from tb_employee_salaries where employee_id = '{Other}'");
            using var provider = Services(db);
            var yearId = db.CurrentYear(School);
            var sectionId = db.Scalar<long>($"select min(s.section_id) from tb_academic_year_sections s join tb_academic_years y on y.academic_year_id = s.academic_year_id where y.school_id = '{School}' and y.is_current");
            var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles };

            var controllers = typeof(AuthController).Assembly.GetTypes().Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract && t.IsPublic).ToList();
            var answered = new HashSet<string>();       // actions that gave a 2xx to someone
            var leaks = new List<string>();
            var allowedSeen = new HashSet<string>();
            var unbuildable = new HashSet<string>();
            foreach (var type in controllers)
                foreach (var m in type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Where(m => m.GetCustomAttributes<HttpGetAttribute>(true).Any()))
                    foreach (var role in Roles)
                    {
                        using var scope = provider.CreateScope();
                        ControllerBase c;
                        try { c = (ControllerBase)ActivatorUtilities.CreateInstance(scope.ServiceProvider, type); }
                        catch (Exception ex) { unbuildable.Add(type.Name); _out.WriteLine($"{type.Name}: {ex.Message}"); continue; }
                        var http = new DefaultHttpContext
                        {
                            User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, UserId.ToString()), new Claim("school_id", School), new Claim(ClaimTypes.Role, role),
                                new Claim(ClaimTypes.Name, "Leak"), new Claim("user_type", role) }, "test")),
                            RequestServices = scope.ServiceProvider
                        };
                        c.ControllerContext = new ControllerContext { HttpContext = http };
                        object? result;
                        try
                        {
                            result = m.Invoke(c, m.GetParameters().Select(p => Argument(p, today, sectionId, yearId)).ToArray());
                            if (result is Task task) { await task; result = task.GetType().GetProperty("Result")?.GetValue(task); }
                        }
                        catch (Exception) { continue; }
                        var (code, body) = result switch
                        {
                            ObjectResult o => (o.StatusCode ?? 200, JsonSerializer.Serialize(o.Value, json)),
                            JsonResult j => (j.StatusCode ?? 200, JsonSerializer.Serialize(j.Value, json)),
                            ContentResult x => (x.StatusCode ?? 200, x.Content ?? ""),
                            FileContentResult f => (200, System.Text.Encoding.UTF8.GetString(f.FileContents)),
                            _ => (0, "")
                        };
                        var key = $"{type.Name}.{m.Name}";
                        if (code is >= 200 and < 300) answered.Add(key);
                        if (!Needles.Any(body.Contains)) continue;
                        var financeRead = type == typeof(SchoolFinanceController) || (type == typeof(SchoolLedgerController) && m.Name is "GetTransactions" or "GetCashBook")
                            || (type == typeof(SchoolFinanceReportsController) && m.Name == "GetSalaryRegister");
                        if (financeRead && role is "School Admin" or "Accountant") allowedSeen.Add(key);
                        else leaks.Add($"{key} as {role}");
                    }

            _out.WriteLine($"{answered.Count} GET actions answered 2xx; controllers not built: {string.Join(", ", unbuildable)}");
            Assert.True(leaks.Count == 0, "SALARY LEAK: " + string.Join("; ", leaks));
            // the sweep is not vacuous: the salary really is there where it should be, and the employee-returning endpoints really answered
            Assert.Equal(new[] { "SchoolFinanceController.GetPayroll", "SchoolFinanceController.GetSalary", "SchoolFinanceController.GetSalarySlip", "SchoolFinanceReportsController.GetSalaryRegister", "SchoolLedgerController.GetCashBook", "SchoolLedgerController.GetTransactions" }, allowedSeen.OrderBy(x => x));
            var mustAnswer = new[]
            {
                "EmployeeController.List", "EmployeeController.Get", "EmployeeController.GetMe", "EmployeeController.GetLookups", "EmployeeController.GetDocuments",
                "EmployeeLeaveController.My", "EmployeeLeaveController.List", "ClassTeacherController.EligibleTeachers", "TimetableController.Lookups", "TimetableController.My",
                "InventoryLookupController.Recipients", "InventoryIssueController.List", "DashboardController.SchoolAdmin", "PrincipalDashboardController.Summary", "AccountantDashboardController.Summary",
                "TeacherDashboardController.Get", "SchoolRegistrationController.GetMyStats", "SchoolFinanceReportsController.GetSummary", "SchoolFinanceReportsController.GetDashboard"
            };
            var silent = mustAnswer.Where(a => !answered.Contains(a)).ToList();
            Assert.True(silent.Count == 0, "These employee-returning endpoints did not answer, so the sweep did not check them: " + string.Join(", ", silent) + " | not built: " + string.Join(", ", unbuildable));
        }
    }
}
