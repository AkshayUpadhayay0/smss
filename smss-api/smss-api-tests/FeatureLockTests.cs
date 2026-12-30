using System.Reflection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api.Helpers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The per-school feature lock (Docs/feature-lock-design.md). The project has no HTTP pipeline tests, so "every mapped endpoint answers 403 when locked" is proven in two
    /// halves: reflection (exactly these actions carry [RequireFeature], with these codes) and the filter itself, run for each of those actions. The [DbFact] tests need a
    /// template with script 38.
    /// </summary>
    public class FeatureLockTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121;

        // ---------------------------------------------------------------- which actions are gated
        private static readonly Dictionary<Type, string> GatedControllers = new()
        {
            [typeof(ReportCardController)] = FeatureCodes.Examinations, [typeof(ReportCardSettingsController)] = FeatureCodes.Examinations,
            [typeof(GradeScaleController)] = FeatureCodes.Examinations, [typeof(ReportSchemeController)] = FeatureCodes.Examinations,
            [typeof(ReportActivityAreaController)] = FeatureCodes.Examinations, [typeof(ReportScheduleController)] = FeatureCodes.Examinations,
            [typeof(ReportMarksController)] = FeatureCodes.Examinations, [typeof(ReportClassController)] = FeatureCodes.Examinations,
            [typeof(ReportResultController)] = FeatureCodes.Examinations, [typeof(StudentReportCardController)] = FeatureCodes.Examinations,
            [typeof(SchoolFinanceController)] = FeatureCodes.Finance, [typeof(SchoolFinanceBooksController)] = FeatureCodes.Finance,
            [typeof(SchoolFinanceRefundsController)] = FeatureCodes.Finance, [typeof(SchoolFinanceReportsController)] = FeatureCodes.Finance,
            [typeof(SchoolLedgerController)] = FeatureCodes.Finance,
            [typeof(InventoryCategoryController)] = FeatureCodes.Inventory, [typeof(InventorySupplierController)] = FeatureCodes.Inventory,
            [typeof(InventoryItemController)] = FeatureCodes.Inventory, [typeof(InventoryStockInController)] = FeatureCodes.Inventory,
            [typeof(InventoryStockAdjustmentController)] = FeatureCodes.Inventory, [typeof(InventoryStockMovementController)] = FeatureCodes.Inventory,
            [typeof(InventoryIssueController)] = FeatureCodes.Inventory, [typeof(InventoryLookupController)] = FeatureCodes.Inventory,
            [typeof(InventoryDashboardController)] = FeatureCodes.Inventory,
            [typeof(PromotionController)] = FeatureCodes.Promotion, [typeof(StudentLeavingController)] = FeatureCodes.StudentLeaving,
            [typeof(SectionChangesController)] = FeatureCodes.SectionChange, [typeof(TransferCertificatesController)] = FeatureCodes.TransferCertificates,
            [typeof(AdmissionController)] = FeatureCodes.Students, [typeof(StudentDirectoryController)] = FeatureCodes.Students, [typeof(StudentImportController)] = FeatureCodes.Students, [typeof(LoginDirectoryController)] = FeatureCodes.Students, [typeof(StudentOnboardingController)] = FeatureCodes.Students,
            [typeof(FeeTypeController)] = FeatureCodes.FeeSetup, [typeof(FeeStructureController)] = FeatureCodes.FeeSetup, [typeof(FeeConcessionController)] = FeatureCodes.FeeSetup,
            [typeof(TaxTypeController)] = FeatureCodes.FeeSetup, [typeof(FeeRepairController)] = FeatureCodes.FeeSetup,
            [typeof(FeeDashboardController)] = FeatureCodes.Fees, [typeof(FeeReportsController)] = FeatureCodes.Fees, [typeof(FeeSectionStatusController)] = FeatureCodes.Fees, [typeof(StudentFeeController)] = FeatureCodes.Fees,
            [typeof(TimetablesController)] = FeatureCodes.Timetable, [typeof(TimetableController)] = FeatureCodes.Timetable, [typeof(AttendanceController)] = FeatureCodes.Attendance,
            [typeof(HomeworkController)] = FeatureCodes.Homework, [typeof(AssessmentController)] = FeatureCodes.Assessments, [typeof(EmployeeController)] = FeatureCodes.Employees, [typeof(StaffLoginsController)] = FeatureCodes.Employees,
            [typeof(EmployeeLeaveController)] = FeatureCodes.Leave, [typeof(StudentLeaveController)] = FeatureCodes.Leave, [typeof(LeaveTypeController)] = FeatureCodes.Leave,
            [typeof(NoticeController)] = FeatureCodes.Notices, [typeof(SchoolEventController)] = FeatureCodes.Calendar,
            [typeof(TransportAreasController)] = FeatureCodes.Transport, [typeof(VehiclesController)] = FeatureCodes.Transport, [typeof(DriversController)] = FeatureCodes.Transport,
            [typeof(TransportBillingController)] = FeatureCodes.Transport, [typeof(StudentTransportController)] = FeatureCodes.Transport, [typeof(StudentBusesController)] = FeatureCodes.Transport,
            [typeof(TransportLiveController)] = FeatureCodes.LiveTracking, [typeof(StudentBusController)] = FeatureCodes.LiveTracking, [typeof(DriverDutyController)] = FeatureCodes.LiveTracking,
        };

        /// <summary>Single actions of an otherwise open controller.</summary>
        private static readonly Dictionary<string, string> GatedActions = new[]
        {
            (FeatureCodes.Examinations, "FamilyController", "ExamSchedule ReportCards ReportCard ReportCardPdf"),
            (FeatureCodes.Attendance, "FamilyController", "Attendance"), (FeatureCodes.Homework, "FamilyController", "Homework"), (FeatureCodes.Timetable, "FamilyController", "Timetable"),
            (FeatureCodes.Leave, "FamilyController", "Leave"), (FeatureCodes.Notices, "FamilyController", "Notices UnreadNotices Notice"), (FeatureCodes.Calendar, "FamilyController", "Calendar"),
            (FeatureCodes.Students, "StudentController", "UploadPhoto RemovePhoto CreateLogin ResendLoginLink GetMyClass GetMyClassStudent"),
            (FeatureCodes.Students, "StudentDocumentsController", "Pending PendingCount Upload Waive Void"),
            (FeatureCodes.Students, "GuardiansController", "Duplicates MergePreview Merge Update Incomplete IncompleteCount BulkWhatsApp"),
            (FeatureCodes.Students, "ParentAccountsController", "Resend Reset BulkPreview BulkCreate"),
            (FeatureCodes.Fees, "FeePaymentController", "GetConcessions RecordPayment VoidPayment"),
            (FeatureCodes.Attendance, "DashboardController", "AttendanceTrend"), (FeatureCodes.Fees, "DashboardController", "FeeTrend"), (FeatureCodes.Students, "DashboardController", "RecentAdmissions"),
            (FeatureCodes.Fees, "LateFeeController", "Report Preview"), (FeatureCodes.FeeSetup, "LateFeeController", "GetRule SaveRule PreviewRule DeleteVersion"),
        }.SelectMany(x => x.Item3.Split(' ').Select(a => (Key: $"{x.Item2}.{a}", Code: x.Item1))).ToDictionary(x => x.Key, x => x.Code);

        /// <summary>Actions that need a second feature on top of their controller's.</summary>
        private static readonly Dictionary<string, string> AlsoGated = new()
        {
            ["SchoolFinanceReportsController.GetVehicleEarnings"] = FeatureCodes.Transport,
            ["SchoolFinanceReportsController.GetVehicleEarningDetails"] = FeatureCodes.Transport,
        };

        /// <summary>Every action of a gated controller that stays open when its feature is locked. Adding one is a decision, so it is listed here by name.</summary>
        private static readonly string[] OpenWhenLockedActions =
        {
            "StudentFeeController.Preview", "TimetableController.Lookups", "TimetableController.My", "AttendanceController.GetSection", "AttendanceController.GetMySections",
            "EmployeeController.GetLookups", "EmployeeController.List", "EmployeeController.GetMe", "EmployeeController.GetPhoto",
            "StudentTransportController.Get", "StudentTransportController.Remove", "StudentTransportController.PreviewRemove",
            "DriverDutyController.GetMe", "DriverDutyController.End",
            "TaxTypeController.GetAll", "LateFeeController.GetRule",
        };

        private static IEnumerable<(Type Type, MethodInfo Method)> AllActions() =>
            typeof(AuthController).Assembly.GetTypes().Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract && t.IsPublic)
                .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                    .Where(m => !m.IsSpecialName && m.GetCustomAttributes(true).Any(a => a is IActionHttpMethodProvider or RouteAttribute))
                    .Select(m => (t, m)));

        private static List<RequireFeatureAttribute> Gates(Type t, MethodInfo m) =>
            t.GetCustomAttributes<RequireFeatureAttribute>(true).Concat(m.GetCustomAttributes<RequireFeatureAttribute>(true)).ToList();

        private static string? Expected(Type t, MethodInfo m)
        {
            var key = $"{t.Name}.{m.Name}";
            var first = GatedControllers.TryGetValue(t, out var c) ? c : GatedActions.GetValueOrDefault(key);
            return AlsoGated.TryGetValue(key, out var also) ? $"{first},{also}" : first;
        }

        [Fact]
        public void Exactly_the_mapped_actions_require_their_feature()
        {
            var all = AllActions().ToList();
            var wrong = all.Where(a => string.Join(",", Gates(a.Type, a.Method).Select(g => g.FeatureCode)) != (Expected(a.Type, a.Method) ?? ""))
                .Select(a => $"{a.Type.Name}.{a.Method.Name}: has [{string.Join(",", Gates(a.Type, a.Method).Select(g => g.FeatureCode))}], expected [{Expected(a.Type, a.Method)}]").ToList();
            Assert.True(wrong.Count == 0, string.Join("\n", wrong));
            // nothing in the lists has silently disappeared
            Assert.All(GatedActions.Keys, k => Assert.Contains(all, a => $"{a.Type.Name}.{a.Method.Name}" == k));
            Assert.All(GatedControllers.Keys, t => Assert.Contains(all, a => a.Type == t));
            Assert.Equal(FeatureCodes.All.OrderBy(x => x), GatedControllers.Values.Concat(GatedActions.Values).Distinct().OrderBy(x => x));
            var open = all.Where(a => a.Method.IsDefined(typeof(OpenWhenLockedAttribute), true)).ToList();
            Assert.Equal(OpenWhenLockedActions.OrderBy(x => x), open.Select(a => $"{a.Type.Name}.{a.Method.Name}").OrderBy(x => x));
            Assert.All(open, a => Assert.NotEmpty(Gates(a.Type, a.Method)));
        }

        /// <summary>Controllers no lock touches: sign-in, dashboards, School Profile, School Setup, shared reads, the Super Admin and the public site.</summary>
        [Fact]
        public void Every_other_controller_is_open_on_purpose()
        {
            var neverLocked = new[]
            {
                "AcademicSetupController", "AcademicYearController", "AccountantDashboardController", "AdmissionDashboardController", "AdmissionTypesController", "AuthController", "ClassSubjectsController",
                "ClassTeacherController", "ClassesController", "CompanyEmployeeController", "CompanyExpenseController", "CompanyFinanceController", "CompanySalaryController",
                "DeviceController", "DocumentTypeController", "EmployeeDepartmentsController", "EmployeeDesignationsController", "HomeController", "IdCardSettingsController", "MasterDataController",
                "MasterImportController", "NotificationLogController", "NotificationSettingsController", "OnboardingController", "ParentAuthController", "PasswordResetController", "PeriodController",
                "PeriodSchedulesController", "PrincipalDashboardController", "PublicEnquiriesController", "PublicSchoolRegistrationsController", "PublicSiteController", "SchoolFeaturesController", "SchoolRegistrationController", "SchoolsController",
                "SchoolSubscriptionController", "SchoolWhatsAppUsageController", "SectionsController", "StudentDashboardController", "StudentIdCardController", "StudentSearchController", "SubjectsController",
                "SubscriptionInvoiceController", "SubscriptionPaymentController", "SubscriptionPricingController", "SuperAdminDashboardController", "SuperAdminEnquiriesController",
                "SuperAdminSchoolRegistrationsController", "SuperAdminSchoolsController", "SystemSetupController", "TeacherDashboardController", "WhatsAppSenderController", "WhatsAppWebhookController",
            };
            var ungated = AllActions().GroupBy(a => a.Type).Where(g => g.All(a => Gates(a.Type, a.Method).Count == 0)).Select(g => g.Key.Name).OrderBy(n => n, StringComparer.Ordinal);
            Assert.Equal(neverLocked.OrderBy(n => n, StringComparer.Ordinal), ungated);
        }

        /// <summary>A new finance, inventory or report-card controller cannot be added without a decision here.</summary>
        [Fact]
        public void No_controller_of_a_locked_area_is_left_ungated()
        {
            var open = AllActions().Where(a =>
                {
                    var route = a.Type.GetCustomAttributes<RouteAttribute>(true).FirstOrDefault()?.Template?.Replace("[controller]", a.Type.Name.Replace("Controller", "")) ?? "";
                    return route.StartsWith("api/SchoolFinance") || route.StartsWith("api/Inventory") || route.StartsWith("api/Report") || route.Contains("report-cards");
                })
                .Where(a => Gates(a.Type, a.Method).Count == 0).Select(a => $"{a.Type.Name}.{a.Method.Name}").ToList();
            Assert.True(open.Count == 0, string.Join(", ", open));
        }

        // ---------------------------------------------------------------- the filter
        private static async Task<IActionResult?> Run(RequireFeatureAttribute gate, bool open, bool signedIn = true, List<(string? School, string Code)>? asked = null, MethodInfo? action = null)
        {
            var features = Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = (Func<object?[], object?>)(a => { asked?.Add(((string?)a[0], (string)a[1]!)); return open; }) });
            var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton(features).BuildServiceProvider() };
            if (signedIn) http.User = Fake.User(School, Admin, "School Admin");
            var context = new AuthorizationFilterContext(new ActionContext(http, new RouteData(), action == null ? new ActionDescriptor() : new ControllerActionDescriptor { MethodInfo = action }), new List<IFilterMetadata>());
            await gate.OnAuthorizationAsync(context);
            return context.Result;
        }

        [Fact]
        public async Task Every_mapped_action_answers_403_FEATURE_LOCKED_when_locked_and_is_untouched_when_open()
        {
            var mapped = AllActions().Where(a => Expected(a.Type, a.Method) != null).ToList();
            Assert.True(mapped.Count > 100, $"found {mapped.Count}");
            foreach (var (type, method) in mapped)
            {
                var gates = Gates(type, method);
                Assert.Equal(Expected(type, method)!.Split(','), gates.Select(g => g.FeatureCode));
                foreach (var (gate, code) in gates.Zip(Expected(type, method)!.Split(',')))
                {
                if (OpenWhenLockedActions.Contains($"{type.Name}.{method.Name}"))
                {
                    Assert.Null(await Run(gate, open: false, action: method));
                    continue;
                }
                var asked = new List<(string? School, string Code)>();
                var refused = Assert.IsType<ObjectResult>(await Run(gate, open: false, asked: asked, action: method));
                var body = Assert.IsType<ApiResponse<object>>(refused.Value);
                Assert.Equal((403, 403, "FEATURE_LOCKED", false, "This feature is only available in the paid version."), (refused.StatusCode, body.StatusCode, body.Code, body.Status, body.Message));
                Assert.Equal((School, code), Assert.Single(asked));   // the school of the token
                Assert.Null(await Run(gate, open: true, action: method));
                }
            }
        }

        [Fact]
        public async Task An_anonymous_caller_is_left_to_Authorize() =>
            Assert.Null(await Run(new RequireFeatureAttribute(FeatureCodes.Finance), open: false, signedIn: false));

        [Fact]
        public void The_code_is_in_the_JSON_only_when_there_is_one()
        {
            var web = new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web);
            Assert.Contains("\"code\":\"FEATURE_LOCKED\"", System.Text.Json.JsonSerializer.Serialize(FeatureLock.Refusal<object>(), web));
            Assert.DoesNotContain("\"code\"", System.Text.Json.JsonSerializer.Serialize(new ApiResponse<object> { Status = true, StatusCode = 200 }, web));
        }

        [Fact]
        public void Only_the_Super_Admin_can_reach_the_lock_endpoints()
        {
            var gate = typeof(SuperAdminSchoolsController).GetCustomAttributes<SuperAdminOnlyAttribute>(true).Single();
            foreach (var role in new[] { "School Admin", "Principal", "Accountant", "Teacher", "Student", "Guardian" })
            {
                var http = new DefaultHttpContext { User = Fake.User(School, Admin, role) };
                var context = new AuthorizationFilterContext(new ActionContext(http, new RouteData(), new ActionDescriptor()), new List<IFilterMetadata>());
                gate.OnAuthorization(context);
                Assert.Equal(403, Assert.IsType<ObjectResult>(context.Result).StatusCode);
            }
            // and no other controller can change a school's features
            var writers = typeof(AuthController).Assembly.GetTypes().Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract
                && t.GetConstructors().Any(c => c.GetParameters().Any(p => p.ParameterType == typeof(IFeatureAccessService)))).Select(t => t.Name).OrderBy(n => n);
            Assert.Equal(new[] { nameof(SchoolFeaturesController), nameof(SuperAdminSchoolsController) }, writers);
        }

        [Theory]
        [InlineData(true, null, null, true)]             // no setting of its own: the default
        [InlineData(false, null, null, false)]
        [InlineData(false, true, null, true)]            // unlocked for good
        [InlineData(true, false, null, false)]           // locked for this school although open by default
        [InlineData(false, true, "2026-12-10", true)]    // a trial on its last day
        [InlineData(false, true, "2026-12-09", false)]   // the day after
        [InlineData(true, true, "2026-12-09", false)]    // an ended trial is locked, whatever the default
        public void The_rule(bool isDefault, bool? enabled, string? until, bool open) =>
            Assert.Equal(open, FeatureLock.IsOpen(isDefault, enabled, until == null ? null : DateOnly.Parse(until), new DateOnly(2026, 12, 10)));

        // ---------------------------------------------------------------- with the database
        private static FeatureAccessService Features(TaxDb db, DateOnly? today = null)
        {
            var repo = new SchoolFeatureRepository(db.Ctx());
            var day = today ?? SchoolClock.Today();
            return new(repo, NullLogger<FeatureAccessService>.Instance, () => day);
        }

        private static long SuperAdmin(TaxDb db) => db.Scalar<long>("select min(ur.user_id) from tb_user_roles ur join lut_roles r using (role_id) where r.role_name = 'Super Admin'");

        private static async Task<List<SchoolFeatureDto>> Change(TaxDb db, string school, string code, bool unlocked, DateOnly? until = null)
        {
            var r = await Features(db).ChangeAsync(school, new ChangeSchoolFeatureRequest { FeatureCode = code, Unlocked = unlocked, EnabledUntil = until }, SuperAdmin(db), default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static string NewSchool(TaxDb db)
        {
            db.Exec("insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('NEW261210001', 'NEW-C', 'New school', (select sid from lut_status where sname='Active' and stype='general status'))");
            return "NEW261210001";
        }

        /// <summary>What a school with no setting of its own gets: everything but the five paid features.</summary>
        private static IEnumerable<string> DefaultOpen =>
            FeatureCodes.All.Except(new[] { FeatureCodes.Examinations, FeatureCodes.Finance, FeatureCodes.Inventory, FeatureCodes.SectionChange, FeatureCodes.TransferCertificates });

        private static string ScriptPath(string name)
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (!File.Exists(Path.Combine(dir!.FullName, "Docs", name))) dir = dir.Parent;
            return Path.Combine(dir.FullName, "Docs", name);
        }

        private static async Task<List<SchoolFeatureDto>> All(TaxDb db, string school, string action, DateOnly? until = null)
        {
            var r = await Features(db).ChangeAllAsync(school, new ChangeAllSchoolFeaturesRequest { Action = action, EnabledUntil = until }, SuperAdmin(db), default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static async Task<List<string>> Open(TaxDb db, string school) => (await Features(db).GetOpenCodesAsync(school, default)).Data!.OrderBy(x => x).ToList();

        /// <summary>The website states these modules as paid (FeatureCodes.PaidByDefault is checked against its list by the web build), so they must be exactly what a new school has locked.</summary>
        [DbFact]
        public void The_paid_list_is_exactly_the_features_a_new_school_has_locked()
        {
            using var db = new TaxDb();
            Assert.Equal(string.Join(",", FeatureCodes.PaidByDefault.OrderBy(c => c, StringComparer.Ordinal)),
                db.Scalar<string>("select string_agg(feature_code, ',' order by feature_code collate \"C\") from lut_features where not is_default"));
        }

        [DbFact]
        public async Task A_new_school_has_only_the_default_features_and_a_school_that_existed_at_the_migration_has_all()
        {
            using var db = new TaxDb();
            Assert.Equal(FeatureCodes.All.OrderBy(x => x), await Open(db, School));
            Assert.Equal(FeatureCodes.All.OrderBy(x => x), await Open(db, OtherSchool));
            Assert.Equal(DefaultOpen.OrderBy(x => x), await Open(db, NewSchool(db)));
            Assert.Equal(0, db.Scalar<long>("select count(*) from tb_school_features where school_id = 'SUAD0000001'"));
        }

        [DbFact]
        public async Task A_second_run_of_scripts_38_and_39_changes_nothing()
        {
            using var db = new TaxDb();
            var school = NewSchool(db);
            db.Exec($"delete from tb_school_features where school_id = '{School}'");
            await Change(db, school, FeatureCodes.Students, false);
            const string state = "select (select string_agg(school_id || feature_id || is_enabled || coalesce(enabled_until::text, ''), ',' order by school_id, feature_id) from tb_school_features) || (select string_agg(feature_code || is_default, ',' order by feature_id) from lut_features)";
            var before = db.Scalar<string>(state);
            db.Exec(File.ReadAllText(ScriptPath("smss-feature-lock-RUN-ME.sql")));
            db.Exec(File.ReadAllText(ScriptPath("smss-feature-lock-modules-RUN-ME.sql")));
            Assert.Equal(before, db.Scalar<string>(state));
        }

        [DbFact]
        public async Task A_trial_is_open_on_its_last_day_and_locked_the_next()
        {
            using var db = new TaxDb();
            var school = NewSchool(db);
            var today = SchoolClock.Today();
            var rows = await Change(db, school, FeatureCodes.Finance, true, today.AddDays(5));
            Assert.Equal(("TRIAL", true), rows.Where(r => r.FeatureCode == FeatureCodes.Finance).Select(r => (r.State, r.IsOpen)).Single());
            Assert.True(await Features(db, today.AddDays(5)).IsOpenAsync(school, FeatureCodes.Finance, default));
            Assert.False(await Features(db, today.AddDays(6)).IsOpenAsync(school, FeatureCodes.Finance, default));
            Assert.Equal("LOCKED", (await Features(db, today.AddDays(6)).GetForSchoolAsync(school, default)).Data!.Single(r => r.FeatureCode == FeatureCodes.Finance).State);

            // a trial may end today, never in the past
            await Change(db, school, FeatureCodes.Inventory, true, today);
            var past = await Features(db).ChangeAsync(school, new ChangeSchoolFeatureRequest { FeatureCode = FeatureCodes.Examinations, Unlocked = true, EnabledUntil = today.AddDays(-1) }, SuperAdmin(db), default);
            Assert.Equal(400, past.StatusCode);
            Assert.False(await Features(db).IsOpenAsync(school, FeatureCodes.Examinations, default));
        }

        [DbFact]
        public async Task One_schools_unlock_never_affects_another_and_every_change_is_audited()
        {
            using var db = new TaxDb();
            var school = NewSchool(db);
            db.Exec($"delete from tb_school_features where school_id = '{OtherSchool}'");

            await Change(db, school, "finance", true);                       // the code is read whatever its case
            Assert.Contains(FeatureCodes.Finance, await Open(db, school));
            Assert.DoesNotContain(FeatureCodes.Finance, await Open(db, OtherSchool));
            await Change(db, school, FeatureCodes.Finance, true, SchoolClock.Today().AddDays(30));   // the same row, now a trial
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_school_features where school_id = '{school}'"));
            await Change(db, school, FeatureCodes.Finance, false);
            await Change(db, school, FeatureCodes.Finance, false);           // nothing to lock: no audit row
            Assert.DoesNotContain(FeatureCodes.Finance, await Open(db, school));
            Assert.Equal("UNLOCK,UNLOCK,LOCK", db.Scalar<string>($"select string_agg(action, ',' order by audit_id) from tb_school_feature_audit where school_id = '{school}'"));

            var admin = SuperAdmin(db);
            Assert.Equal(400, (await Features(db).ChangeAsync(school, new ChangeSchoolFeatureRequest { FeatureCode = "NOPE", Unlocked = true }, admin, default)).StatusCode);
            Assert.Equal(404, (await Features(db).ChangeAsync("NOSCHOOL", new ChangeSchoolFeatureRequest { FeatureCode = FeatureCodes.Finance, Unlocked = true }, admin, default)).StatusCode);
        }

        /// <summary>A default-open feature can be locked for one school; "Use default" removes the school's setting again.</summary>
        [DbFact]
        public async Task A_default_feature_can_be_locked_for_one_school_and_reset_to_the_default()
        {
            using var db = new TaxDb();
            var school = NewSchool(db);
            var locked = (await Change(db, school, FeatureCodes.Promotion, false)).Single(r => r.FeatureCode == FeatureCodes.Promotion);
            Assert.Equal((false, true, "LOCKED", true, "Students"), (locked.IsOpen, locked.HasOverride, locked.State, locked.IsDefault, locked.Area));
            Assert.True(await Features(db).IsOpenAsync(OtherSchool, FeatureCodes.Promotion, default));

            var admin = SuperAdmin(db);
            var request = new ResetSchoolFeatureRequest { FeatureCode = FeatureCodes.Promotion };
            var reset = (await Features(db).ResetAsync(school, request, admin, default)).Data!.Single(r => r.FeatureCode == FeatureCodes.Promotion);
            Assert.Equal((true, false, "UNLOCKED"), (reset.IsOpen, reset.HasOverride, reset.State));
            await Features(db).ResetAsync(school, request, admin, default);   // nothing to reset: no audit row
            Assert.Equal("LOCK,RESET", db.Scalar<string>($"select string_agg(action, ',' order by audit_id) from tb_school_feature_audit where school_id = '{school}'"));
        }

        [DbFact]
        public async Task Lock_all_and_unlock_all_delete_no_business_data_and_audit_each_feature()
        {
            using var db = new TaxDb();
            const string allBusinessRows = @"select string_agg(t || ':' || n, ',' order by t) from (
                select table_name as t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text as n
                  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not like 'tb\_school\_feature%') x";
            var before = db.Scalar<string>(allBusinessRows);

            Assert.All(await All(db, School, "LOCK_ALL"), r => Assert.Equal("LOCKED", r.State));
            Assert.Empty(await Open(db, School));
            Assert.Equal(20, db.Scalar<long>($"select count(*) from tb_school_feature_audit where school_id = '{School}' and action = 'LOCK'"));
            Assert.NotEmpty(await Open(db, OtherSchool));
            Assert.Equal(before, db.Scalar<string>(allBusinessRows));

            Assert.All(await All(db, School, "UNLOCK_ALL"), r => Assert.Equal("UNLOCKED", r.State));
            Assert.Equal(FeatureCodes.All.OrderBy(x => x), await Open(db, School));
            await All(db, School, "UNLOCK_ALL");   // already all open: nothing written
            Assert.Equal(20, db.Scalar<long>($"select count(*) from tb_school_feature_audit where school_id = '{School}' and action = 'UNLOCK'"));
            Assert.Equal(before, db.Scalar<string>(allBusinessRows));
        }

        /// <summary>A trial for everything must never take away, on its end date, what the school already has.</summary>
        [DbFact]
        public async Task Trial_all_touches_only_the_locked_features()
        {
            using var db = new TaxDb();
            var school = NewSchool(db);
            var today = SchoolClock.Today();
            await Change(db, school, FeatureCodes.Homework, false);
            var rows = await All(db, school, "TRIAL_ALL", today.AddDays(10));
            var trial = rows.Where(r => r.State == "TRIAL").Select(r => r.FeatureCode).OrderBy(x => x);
            Assert.Equal(new[] { FeatureCodes.Examinations, FeatureCodes.Finance, FeatureCodes.Homework, FeatureCodes.Inventory, FeatureCodes.SectionChange, FeatureCodes.TransferCertificates }, trial);
            Assert.Equal(6 + 1, db.Scalar<long>($"select count(*) from tb_school_feature_audit where school_id = '{school}'"));

            var after = (await Features(db, today.AddDays(11)).GetOpenCodesAsync(school, default)).Data!;
            Assert.Equal(DefaultOpen.Except(new[] { FeatureCodes.Homework }).OrderBy(x => x), after.OrderBy(x => x));

            foreach (var bad in new[] { new ChangeAllSchoolFeaturesRequest { Action = "TRIAL_ALL" }, new ChangeAllSchoolFeaturesRequest { Action = "TRIAL_ALL", EnabledUntil = today.AddDays(-1) }, new ChangeAllSchoolFeaturesRequest { Action = "NOPE" } })
                Assert.Equal(400, (await Features(db).ChangeAllAsync(school, bad, SuperAdmin(db), default)).StatusCode);
        }

        [Fact]
        public async Task With_Fee_Setup_locked_the_setup_checklist_drops_the_fee_steps()
        {
            var store = new OnbStore();
            async Task<OnboardingStatusDto> Status(bool feeSetupOpen)
            {
                var features = Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = (Func<object?[], object?>)(_ => feeSetupOpen) });
                return (await new OnboardingService(new FakeOnbRepo(store), NullLogger<OnboardingService>.Instance, features).GetStatusAsync(OnbStore.A, 1, default)).Data!;
            }
            Assert.Contains((await Status(true)).Steps, s => s.Code == OnboardingSteps.FeeStructure);
            var locked = await Status(false);
            Assert.DoesNotContain(locked.Steps, s => s.Code is OnboardingSteps.FeeTypes or OnboardingSteps.FeeStructure);
            Assert.Equal(4, locked.Steps.Count);
        }

        // ---------------------------------------------------------------- salary outside api/SchoolFinance
        private static EmployeeService Employees(TaxDb db)
        {
            var c = db.Ctx();
            return new(new EmployeeRepository(c), Fake.Of<IFileStorageService>(), new FakeNotifier(), NullLogger<EmployeeService>.Instance,
                new FeatureAccessService(new SchoolFeatureRepository(c), NullLogger<FeatureAccessService>.Instance));
        }

        private static int _mobiles;
        /// <summary>A number of its own for every form: one school can't have two employees with the same mobile.</summary>
        private static string NewMobile() => "61" + Interlocked.Increment(ref _mobiles).ToString("D8");

        private static EmployeeRequest Form(TaxDb db, decimal? salary, string firstName = "Fin") => new()
        {
            DesignationId = db.Scalar<long>($"select designation_id from tb_employees where employee_id='GHS001EM001'"),
            DepartmentId = db.Scalar<long>($"select department_id from tb_employees where employee_id='GHS001EM001'"),
            EmployeeType = "Teaching", FirstName = firstName, LastName = "Test", DateOfBirth = new DateOnly(1990, 1, 1), MobileNumber = NewMobile(), Address = "Road 1",
            DateOfJoining = new DateOnly(2024, 6, 15), MonthlySalary = salary
        };

        [DbFact]
        public async Task With_Finance_locked_updating_an_employee_keeps_the_saved_salary()
        {
            using var db = new TaxDb();
            var created = await Employees(db).CreateAsync(School, Form(db, 41000), default, Admin);
            Assert.True(created.Status, created.Message);
            var id = created.Data!.EmployeeId;
            string Salaries() => db.Scalar<string>($"select string_agg(salary_id || '|' || monthly_amount || '|' || effective_from || '|' || status || '|' || updated_at, ';' order by salary_id) from tb_employee_salaries where employee_id='{id}'");
            var saved = Salaries();

            await Change(db, School, FeatureCodes.Finance, false);
            // the form leaves the salary out when Finance is locked: the edit saves, the salary stays
            var edit = await Employees(db).UpdateAsync(School, id, Form(db, null, "Renamed"), default, Admin);
            Assert.True(edit.Status, edit.Message);
            Assert.Equal("Renamed", db.Scalar<string>($"select first_name from tb_employees where employee_id='{id}'"));
            Assert.Equal(saved, Salaries());

            // a salary that is sent anyway is refused, and nothing of that request is saved
            foreach (var amount in new[] { 45000m, 41000m })
            {
                var refused = await Employees(db).UpdateAsync(School, id, Form(db, amount, "Sneaky"), default, Admin);
                Assert.Equal((403, "FEATURE_LOCKED"), (refused.StatusCode, refused.Code));
            }
            var people = db.Scalar<long>("select count(*) from tb_employees");
            Assert.Equal("FEATURE_LOCKED", (await Employees(db).CreateAsync(School, Form(db, 30000), default, Admin)).Code);
            Assert.Equal(people, db.Scalar<long>("select count(*) from tb_employees"));
            Assert.Equal("Renamed", db.Scalar<string>($"select first_name from tb_employees where employee_id='{id}'"));
            Assert.Equal(saved, Salaries());
            Assert.True((await Employees(db).CreateAsync(School, Form(db, null), default, Admin)).Status);   // without a salary an employee is still added

            await Change(db, School, FeatureCodes.Finance, true);
            Assert.Equal(saved, Salaries());
        }

        [DbFact]
        public async Task With_Finance_locked_a_new_driver_cannot_be_given_a_salary()
        {
            using var db = new TaxDb();
            await Change(db, School, FeatureCodes.Finance, false);
            var c = db.Ctx();
            var drivers = new DriverService(new DriverRepository(c), new EmployeeRepository(c), Fake.Of<IFileStorageService>(), new FakeNotifier(), NullLogger<DriverService>.Instance,
                new FeatureAccessService(new SchoolFeatureRepository(c), NullLogger<FeatureAccessService>.Instance));
            var request = new DriverRequest
            {
                FirstName = "Ramesh", LastName = "Yadav", DateOfBirth = new DateOnly(1985, 4, 12), DateOfJoining = new DateOnly(2022, 6, 1),
                MobileNumber = "9000000011", Address = "12 Main Road", DlNumber = "DL-0420110149646", DlValidUpto = new DateOnly(2035, 5, 1), MonthlySalary = 12000
            };
            Assert.Equal("FEATURE_LOCKED", (await drivers.CreateAsync(School, request, default)).Code);
            request.MonthlySalary = null;
            var added = await drivers.CreateAsync(School, request, default);
            Assert.True(added.Status, added.Message);
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_employee_salaries where employee_id='{added.Data!.DriverId}'"));
        }

        [DbFact]
        public async Task With_Finance_locked_the_school_admin_dashboard_sends_no_expense_or_salary_figure()
        {
            using var db = new TaxDb();
            async Task<SchoolAdminDashboardDto> Dashboard()
            {
                var c = db.Ctx();
                var r = await new SchoolAdminDashboardService(new SchoolAdminDashboardRepository(c), new SchoolDashboardRepository(c), NullLogger<SchoolAdminDashboardService>.Instance,
                    ledger: new SchoolLedgerRepository(c), features: new FeatureAccessService(new SchoolFeatureRepository(c), NullLogger<FeatureAccessService>.Instance)).GetAsync(School, default);
                Assert.True(r.Status, r.Message);
                return r.Data!;
            }
            var open = await Dashboard();
            Assert.False(open.FinanceLocked);
            Assert.NotNull(open.Money);
            await Change(db, School, FeatureCodes.Finance, false);
            var locked = await Dashboard();
            Assert.True(locked.FinanceLocked);
            Assert.Null(locked.Money);
            Assert.Null(locked.ExpensesThisMonth);
            Assert.Null(locked.ExpensesThisSession);
            Assert.False(locked.ExpensesSetUp);
            Assert.Equal(open.FeeCollectedThisMonth, locked.FeeCollectedThisMonth);   // fees are an open feature
        }
    }
}
