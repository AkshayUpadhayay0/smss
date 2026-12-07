using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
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
    /// NO endpoint, list, report or export may return a school employee's salary to anyone but the School Admin and the Accountant, and only through SchoolFinanceController.
    /// Three guards: (1) only the named source files touch the salary tables; (2) no response type outside school finance has a salary member;
    /// (3) every signed-in GET of the whole API is called, as every role, on a database holding a distinctive salary and payment, and the answers are searched for them.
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
                "IEmployeeRepository.cs", "EmployeeRepository.cs", "EmployeeService.cs",   // the form's write path only (the response tests below cover what comes back)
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
                                      nameof(PaySalaryRequest), nameof(BulkPayItemRequest), nameof(BulkPaySalaryRequest), nameof(BulkPayRowResultDto), nameof(BulkPayResultDto) };
            var found = typeof(ApiResponse<object>).Assembly.GetTypes()
                .Where(t => t.Namespace == "smss_api_service_layer.dto" && !financeDtos.Contains(t.Name) && !t.Name.Contains("Company") && !t.Name.Contains("Finance") && !t.Name.Contains("SuperAdmin") && t.Name != "DashboardStatsDto")   // Company* and DashboardStatsDto are the Super Admin's own company, not a school's staff
                .SelectMany(t => t.GetProperties().Where(p => p.Name.Contains("Salary", StringComparison.OrdinalIgnoreCase)).Select(p => $"{t.Name}.{p.Name}"))
                .OrderBy(x => x).ToList();
            // the ONLY ones: the two optional WRITE-ONLY fields of the employee form (a request body; no action returns EmployeeRequest)
            Assert.Equal(new[] { "EmployeeRequest.MonthlySalary", "EmployeeRequest.SalaryEffectiveFrom" }, found);
        }

        // ---------------------------------------------------------------- the sweep
        private const string School = TaxDb.SchoolA, Emp = "GHS001EM005";
        private const long UserId = 120;   // the login of Emp, so that "my ..." endpoints answer with this employee
        private static readonly string[] Roles = { "Student", "Guardian", "Teacher", "Accountant", "Admission Staff", "Store Keeper", "Driver", "Principal", "School Admin", "Super Admin" };
        private static readonly string[] Needles = { "87654.32", "87654", "86123.45", "86123" };

        private static ServiceProvider Services(TaxDb db)
        {
            var s = new ServiceCollection();
            s.AddLogging();
            s.AddSingleton<IConfiguration>(new ConfigurationBuilder().Build());
            s.AddSingleton(TimeProvider.System);
            s.AddOptions();
            s.AddScoped(_ => db.Ctx());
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

        private static object? Argument(ParameterInfo p, DateOnly today, long sectionId, long yearId)
        {
            var n = p.Name!.ToLowerInvariant();
            var t = Nullable.GetUnderlyingType(p.ParameterType) ?? p.ParameterType;
            if (n == "sectionid") return (object)sectionId;
            if (n == "academicyearid") return (object)yearId;
            if (n == "type" && t == typeof(string)) return "STAFF";
            if (t == typeof(CancellationToken)) return default(CancellationToken);
            if (t == typeof(string)) return n == "schoolid" ? School : n == "employeeid" ? Emp : n == "studentid" ? "GHS001ST001" : p.HasDefaultValue ? p.DefaultValue : null;
            if (n == "month") return (object)today.Month;
            if (n == "year") return (object)today.Year;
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
                       select '{School}', '{Emp}', {today.Month}, {today.Year}, salary_id, 87654.32, 86123.45, 'seed', date '{today:yyyy-MM-dd}', 'Cash', 'SAL-LEAK-1', {UserId} from tb_employee_salaries");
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
                        if (type == typeof(SchoolFinanceController) && role is "School Admin" or "Accountant") allowedSeen.Add(key);
                        else leaks.Add($"{key} as {role}");
                    }

            _out.WriteLine($"{answered.Count} GET actions answered 2xx; controllers not built: {string.Join(", ", unbuildable)}");
            Assert.True(leaks.Count == 0, "SALARY LEAK: " + string.Join("; ", leaks));
            // the sweep is not vacuous: the salary really is there where it should be, and the employee-returning endpoints really answered
            Assert.Equal(new[] { "SchoolFinanceController.GetPayroll", "SchoolFinanceController.GetSalary" }, allowedSeen.OrderBy(x => x));
            var mustAnswer = new[]
            {
                "EmployeeController.List", "EmployeeController.Get", "EmployeeController.GetMe", "EmployeeController.GetLookups", "EmployeeController.GetDocuments",
                "EmployeeLeaveController.My", "EmployeeLeaveController.List", "ClassTeacherController.EligibleTeachers", "TimetableController.Lookups", "TimetableController.My",
                "InventoryLookupController.Recipients", "InventoryIssueController.List", "DashboardController.SchoolAdmin", "PrincipalDashboardController.Summary", "AccountantDashboardController.Summary",
                "TeacherDashboardController.Get", "SchoolRegistrationController.GetMyStats"
            };
            var silent = mustAnswer.Where(a => !answered.Contains(a)).ToList();
            Assert.True(silent.Count == 0, "These employee-returning endpoints did not answer, so the sweep did not check them: " + string.Join(", ", silent) + " | not built: " + string.Join(", ", unbuildable));
        }
    }
}
