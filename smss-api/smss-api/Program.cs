using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Microsoft.Extensions.FileProviders;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using smss_api_service_layer.helper;
using System.Text;


var builder = WebApplication.CreateBuilder(args);

// Fail fast, naming the missing SETTING (never a value): secrets are not in the committed files (user-secrets in development, environment variables in production).
smss_api.Helpers.StartupConfigGuard.Validate(builder.Configuration, builder.Environment);
smss_api_service_layer.helper.reportcard.ReportCardBulk.MaxConcurrent = Math.Max(1, builder.Configuration.GetValue<int?>("ReportCards:BulkMaxConcurrent") ?? smss_api_service_layer.helper.reportcard.ReportCardBulk.DefaultMaxConcurrent);
smss_api_service_layer.helper.reportcard.ReportCardBulk.MaxStudentsPerRequest = Math.Max(1, builder.Configuration.GetValue<int?>("ReportCards:BulkMaxStudents") ?? smss_api_service_layer.helper.reportcard.ReportCardBulk.DefaultMaxStudentsPerRequest);

// Add DbContext with PostgreSQL
builder.Services.AddDbContext<dbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));


// Add services to the container.
builder.Services.AddScoped<IMasterDataRepository, MasterDataRepository>();
builder.Services.AddScoped<IMasterDataService, MasterDataService>();

builder.Services.AddScoped<IAuthRepository, AuthRepository>();
builder.Services.AddSingleton<smss_api_service_layer.@interface.ILoginThrottle>(sp =>
    new smss_api_service_layer.helper.LoginThrottle(smss_api_service_layer.helper.LoginThrottleOptions.From(sp.GetRequiredService<IConfiguration>())));
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddSingleton<JwtTokenGenerator>();

builder.Services.AddScoped<ISchoolRegistrationRepository, SchoolRegistrationRepository>();
builder.Services.AddScoped<ISchoolRegistrationService, SchoolRegistrationService>();

builder.Services.AddScoped<IAcademicYearRepository, AcademicYearRepository>();
builder.Services.AddScoped<IAcademicYearService, AcademicYearService>();
builder.Services.AddScoped<IAcademicSetupRepository, AcademicSetupRepository>();
builder.Services.AddScoped<IAcademicSetupService, AcademicSetupService>();
builder.Services.AddScoped<ISubjectSetupService, SubjectSetupService>();
builder.Services.AddScoped<IPeriodScheduleService, PeriodScheduleService>();
builder.Services.AddScoped<IYearCopyRepository, YearCopyRepository>();
builder.Services.AddScoped<IYearCopyService, YearCopyService>();
builder.Services.AddScoped<IClassRepository, ClassRepository>();
builder.Services.AddScoped<IClassService, ClassService>();
builder.Services.AddScoped<ISectionRepository, SectionRepository>();
builder.Services.AddScoped<ISectionService, SectionService>();
builder.Services.AddScoped<IClassSubjectRepository, ClassSubjectRepository>();
builder.Services.AddScoped<IClassSubjectService, ClassSubjectService>();
builder.Services.AddScoped<IDocumentTypeRepository, DocumentTypeRepository>();
builder.Services.AddScoped<IDocumentTypeService, DocumentTypeService>();
builder.Services.AddScoped<IAdmissionRepository, AdmissionRepository>();
builder.Services.AddScoped<IAdmissionService, AdmissionService>();
builder.Services.AddScoped<IStudentOnboardingService, StudentOnboardingService>();
builder.Services.AddScoped<IStudentImportRepository, StudentImportRepository>();
builder.Services.AddScoped<IStudentImportService, StudentImportService>();
builder.Services.AddScoped<IStudentRepository, StudentRepository>();
builder.Services.AddScoped<IStudentService, StudentService>();
builder.Services.AddScoped<IStudentMyFeesService, StudentMyFeesService>();
builder.Services.AddScoped<IReportSetupRepository, ReportSetupRepository>();
builder.Services.AddScoped<IReportEntryGuard, ReportEntryGuard>();   // Stage 2: the real "has anything been entered" check (marks, submitted grids, locks, class-teacher inputs)
builder.Services.AddScoped<IReportMarksRepository, ReportMarksRepository>();
builder.Services.AddScoped<IReportMarksService, ReportMarksService>();
builder.Services.AddScoped<IReportClassService, ReportClassService>();
builder.Services.AddScoped<ReportAccess>();
builder.Services.AddScoped<IReportResultRepository, ReportResultRepository>();      // Stage 3: results and publishing
builder.Services.AddScoped<smss_api_service_layer.helper.reportcard.ReportResultBuilder>();
builder.Services.AddScoped<IReportResultService, ReportResultService>();
builder.Services.AddScoped<IReportCardSettingsRepository, ReportCardSettingsRepository>();   // Stage 5a: report card settings, designs and the preview
builder.Services.AddScoped<smss_api_service_layer.helper.reportcard.ReportCardImageReader>();
builder.Services.AddScoped<IReportCardSettingsService, ReportCardSettingsService>();
builder.Services.AddScoped<IGradeScaleService, GradeScaleService>();
builder.Services.AddScoped<IReportSchemeService, ReportSchemeService>();
builder.Services.AddScoped<IReportActivityAreaService, ReportActivityAreaService>();
builder.Services.AddScoped<IReportScheduleService, ReportScheduleService>();
builder.Services.AddScoped<IFeeSectionStatusService, FeeSectionStatusService>();
builder.Services.AddScoped<ILateFeeRepository, LateFeeRepository>();
builder.Services.AddScoped<ILateFeeReportRepository, LateFeeReportRepository>();
builder.Services.AddScoped<ILateFeeReportService, LateFeeReportService>();
builder.Services.AddScoped<ILateFeeService, LateFeeService>();
builder.Services.AddScoped<IPromotionRepository, PromotionRepository>();
builder.Services.AddScoped<IPromotionService, PromotionService>();
builder.Services.AddScoped<ILeavingRepository, LeavingRepository>();
builder.Services.AddScoped<ILeavingService, LeavingService>();
builder.Services.AddScoped<IStudentSearchRepository, StudentSearchRepository>();
builder.Services.AddScoped<IStudentSearchService, StudentSearchService>();
builder.Services.AddScoped<IStudentDirectoryRepository, StudentDirectoryRepository>();
builder.Services.AddScoped<IStudentDirectoryService, StudentDirectoryService>();
builder.Services.AddScoped<ITransferCertificateRepository, TransferCertificateRepository>();
builder.Services.AddScoped<ITransferCertificateService, TransferCertificateService>();
builder.Services.AddScoped<ISectionChangeRepository, SectionChangeRepository>();
builder.Services.AddScoped<ISectionChangeService, SectionChangeService>();
builder.Services.AddScoped<IFeeRepairRepository, FeeRepairRepository>();
builder.Services.AddScoped<IEarlierYearDuesRepository, EarlierYearDuesRepository>();
builder.Services.AddScoped<IFeeRepairService, FeeRepairService>();
builder.Services.AddScoped<IStudentIdCardRepository, StudentIdCardRepository>();
builder.Services.AddScoped<IStudentIdCardService, StudentIdCardService>();
builder.Services.AddScoped<IIdCardSettingsRepository, IdCardSettingsRepository>();
builder.Services.AddScoped<IIdCardSettingsService, IdCardSettingsService>();
builder.Services.AddScoped<IMyStudentsService, MyStudentsService>();
builder.Services.AddScoped<IStudentPhotoService, StudentPhotoService>();
builder.Services.AddScoped<IEmployeePhotoService, EmployeePhotoService>();
builder.Services.AddScoped<ITransportAreaRepository, TransportAreaRepository>();
builder.Services.AddScoped<ITransportAreaService, TransportAreaService>();
builder.Services.AddScoped<IVehicleRepository, VehicleRepository>();
builder.Services.AddScoped<IVehicleService, VehicleService>();
builder.Services.AddScoped<IDriverRepository, DriverRepository>();
builder.Services.AddScoped<IDriverService, DriverService>();
builder.Services.AddScoped<IDriverPhotoService, DriverPhotoService>();
builder.Services.Configure<smss_api_service_layer.helper.TransportLiveOptions>(builder.Configuration.GetSection(smss_api_service_layer.helper.TransportLiveOptions.Section));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<IDriverDutyRepository, DriverDutyRepository>();
builder.Services.AddScoped<IDriverDutyService, DriverDutyService>();
builder.Services.AddScoped<IStudentTransportRepository, StudentTransportRepository>();
builder.Services.AddScoped<IStudentTransportService, StudentTransportService>();
builder.Services.AddScoped<ITransportBillingActionsService, TransportBillingActionsService>();
builder.Services.AddScoped<IStudentLoginRepository, StudentLoginRepository>();
builder.Services.AddScoped<IStudentLoginService, StudentLoginService>();
builder.Services.AddScoped<ISubjectRepository, SubjectRepository>();
builder.Services.AddScoped<ISubjectService, SubjectService>();
builder.Services.AddScoped<IEmployeeDesignationRepository, EmployeeDesignationRepository>();
builder.Services.AddScoped<IEmployeeDesignationService, EmployeeDesignationService>();
builder.Services.AddScoped<IEmployeeDepartmentRepository, EmployeeDepartmentRepository>();
builder.Services.AddScoped<IEmployeeDepartmentService, EmployeeDepartmentService>();
builder.Services.AddScoped<IFeeTypeRepository, FeeTypeRepository>();
builder.Services.AddScoped<IFeeTypeService, FeeTypeService>();
builder.Services.AddScoped<IFeeStructureRepository, FeeStructureRepository>();
builder.Services.AddScoped<IFeeStructureService, FeeStructureService>();
builder.Services.AddScoped<ISchoolAdminDashboardRepository, SchoolAdminDashboardRepository>();
builder.Services.AddScoped<ISchoolAdminDashboardService, SchoolAdminDashboardService>();
builder.Services.AddScoped<ISchoolAdminTrendsService, SchoolAdminTrendsService>();
builder.Services.AddScoped<ISchoolAdminAlertsService, SchoolAdminAlertsService>();
builder.Services.AddScoped<ISchoolAdminListsService, SchoolAdminListsService>();
builder.Services.AddScoped<IOnboardingRepository, OnboardingRepository>();
builder.Services.AddScoped<IOnboardingService, OnboardingService>();
builder.Services.AddScoped<IFeeConcessionRepository, FeeConcessionRepository>();
builder.Services.AddScoped<IFeeConcessionService, FeeConcessionService>();
builder.Services.AddScoped<ITaxTypeRepository, TaxTypeRepository>();
builder.Services.AddScoped<ITaxTypeService, TaxTypeService>();
builder.Services.AddScoped<IStudentFeeRepository, StudentFeeRepository>();
builder.Services.AddScoped<IStudentFeeService, StudentFeeService>();
builder.Services.AddScoped<IStudentFeeBillingRepository, StudentFeeBillingRepository>();
builder.Services.AddScoped<IStudentFeeBillingService, StudentFeeBillingService>();
builder.Services.AddScoped<IFeeBackdatingService, FeeBackdatingService>();
builder.Services.AddScoped<IFeePaymentRepository, FeePaymentRepository>();
builder.Services.AddScoped<IFeePaymentService, FeePaymentService>();
builder.Services.AddScoped<IPeriodRepository, PeriodRepository>();
builder.Services.AddScoped<IPeriodService, PeriodService>();
builder.Services.AddScoped<ITimetableRepository, TimetableRepository>();
builder.Services.AddScoped<TimetableVersionService>();
builder.Services.AddScoped<ITimetableVersionService>(sp => sp.GetRequiredService<TimetableVersionService>());
builder.Services.AddScoped<ITimetableService, TimetableService>();
builder.Services.AddScoped<ISchoolEventRepository, SchoolEventRepository>();
builder.Services.AddScoped<ISchoolEventService, SchoolEventService>();
builder.Services.AddScoped<IAdmissionDocumentRepository, AdmissionDocumentRepository>();
builder.Services.AddScoped<IAdmissionDocumentService, AdmissionDocumentService>();
builder.Services.AddScoped<IStudentDocumentRepository, StudentDocumentRepository>();
builder.Services.AddScoped<IStudentDocumentService, StudentDocumentService>();
builder.Services.AddScoped<IGuardianRepository, GuardianRepository>();
builder.Services.AddScoped<IGuardianService, GuardianService>();
builder.Services.AddScoped<IGuardianMergeService, GuardianMergeService>();
builder.Services.AddScoped<ISchoolWhatsAppSenderRepository, SchoolWhatsAppSenderRepository>();
builder.Services.AddScoped<IWhatsAppSenderService, WhatsAppSenderService>();
builder.Services.AddScoped<INoticeRepository, NoticeRepository>();
builder.Services.AddScoped<INoticeService, NoticeService>();
builder.Services.AddScoped<IAssessmentRepository, AssessmentRepository>();
builder.Services.AddScoped<IAssessmentService, AssessmentService>();
builder.Services.AddScoped<IHomeworkRepository, HomeworkRepository>();
builder.Services.AddScoped<IHomeworkService, HomeworkService>();
builder.Services.AddScoped<ILeaveRepository, LeaveRepository>();
builder.Services.AddScoped<ILeaveTypeService, LeaveTypeService>();
builder.Services.AddScoped<IEmployeeLeaveService, EmployeeLeaveService>();
builder.Services.AddScoped<IStudentLeaveService, StudentLeaveService>();
builder.Services.AddScoped<IStudentDashboardService, StudentDashboardService>();
builder.Services.AddScoped<ITeacherDashboardRepository, TeacherDashboardRepository>();
builder.Services.AddScoped<ITeacherDashboardService, TeacherDashboardService>();
builder.Services.AddScoped<ISchoolDashboardRepository, SchoolDashboardRepository>();
builder.Services.AddScoped<IPrincipalDashboardService, PrincipalDashboardService>();
builder.Services.AddScoped<IAccountantDashboardRepository, AccountantDashboardRepository>();
builder.Services.AddScoped<IAccountantDashboardService, AccountantDashboardService>();
builder.Services.AddScoped<IAdmissionDashboardRepository, AdmissionDashboardRepository>();
builder.Services.AddScoped<IAdmissionDashboardService, AdmissionDashboardService>();
builder.Services.AddScoped<IAttendanceRepository, AttendanceRepository>();
builder.Services.AddScoped<IAttendanceService, AttendanceService>();
builder.Services.AddScoped<IClassTeacherRepository, ClassTeacherRepository>();
builder.Services.AddScoped<IClassTeacherService, ClassTeacherService>();
builder.Services.AddScoped<IEmployeeRepository, EmployeeRepository>();
builder.Services.AddScoped<IPasswordResetRepository, PasswordResetRepository>();
builder.Services.AddScoped<IPasswordResetService, PasswordResetService>();
builder.Services.AddScoped<ISchoolWelcomeResendRepository, SchoolWelcomeResendRepository>();   // "Resend welcome" (Super Admin): reads the school, counts the resends in the audit rows
builder.Services.AddScoped<ISchoolWelcomeResendService, SchoolWelcomeResendService>();
builder.Services.AddScoped<IEmployeeService, EmployeeService>();
builder.Services.AddScoped<IStaffLoginRepository, StaffLoginRepository>();   // Staff Login screen: temporary passwords, encrypted, until the person sets their own
builder.Services.AddScoped<IStaffLoginService, StaffLoginService>();
builder.Services.AddScoped<ILoginDirectoryRepository, LoginDirectoryRepository>();   // Student Login / Guardian Login screens (read-only)
builder.Services.AddScoped<ILoginDirectoryService, LoginDirectoryService>();
builder.Services.AddScoped<ISchoolPayrollRepository, SchoolPayrollRepository>();
builder.Services.AddScoped<IEmployeeSalaryService, EmployeeSalaryService>();
builder.Services.AddScoped<IPayrollService, PayrollService>();
builder.Services.AddScoped<ISchoolFeatureRepository, SchoolFeatureRepository>();
builder.Services.AddScoped<IFeatureAccessService, FeatureAccessService>(sp => new FeatureAccessService(
    sp.GetRequiredService<ISchoolFeatureRepository>(), sp.GetRequiredService<ILogger<FeatureAccessService>>()));
builder.Services.AddScoped<ISchoolFinanceBookRepository, SchoolFinanceBookRepository>();
builder.Services.AddScoped<IFinanceCategoryService, FinanceCategoryService>();
builder.Services.AddScoped<IFinanceEntryService, FinanceEntryService>();
builder.Services.AddScoped<ISchoolLedgerRepository, SchoolLedgerRepository>();
builder.Services.AddScoped<ISchoolLedgerService, SchoolLedgerService>();
builder.Services.AddScoped<IFeeRefundRepository, FeeRefundRepository>();
builder.Services.AddScoped<IFeeRefundService, FeeRefundService>();
builder.Services.AddScoped<ISchoolFinanceReportService, SchoolFinanceReportService>();
builder.Services.AddScoped<ISubscriptionRepository, SubscriptionRepository>();
builder.Services.AddScoped<ISubscriptionPricingService, SubscriptionPricingService>();
builder.Services.AddScoped<ISubscriptionBillingService, SubscriptionBillingService>();
builder.Services.AddScoped<ISuperAdminDashboardService, SuperAdminDashboardService>();
builder.Services.AddScoped<ICompanyFinanceRepository, CompanyFinanceRepository>();
builder.Services.AddScoped<ICompanyEmployeeService, CompanyEmployeeService>();
builder.Services.AddScoped<ICompanyExpenseService, CompanyExpenseService>();
builder.Services.AddScoped<ICompanySalaryService, CompanySalaryService>();
builder.Services.AddScoped<ICompanyFinanceService, CompanyFinanceService>();
builder.Services.AddScoped<IFeeReportRepository, FeeReportRepository>();
builder.Services.AddScoped<IFeeReportService, FeeReportService>();

// Push notifications (Docs/push-notification-design.md): devices, settings, log, the FCM sender and the daily fee-reminder job.
// Firebase:CredentialsPath comes ONLY from configuration (env Firebase__CredentialsPath); Firebase:DryRun defaults to true. Missing credentials never stop the API.
builder.Services.Configure<FirebaseOptions>(builder.Configuration.GetSection(FirebaseOptions.Section));
builder.Services.AddScoped<INotificationRepository, NotificationRepository>();
builder.Services.AddScoped<IDeviceService, DeviceService>();
builder.Services.AddScoped<INotificationSettingsService, NotificationSettingsService>();
builder.Services.AddScoped<INotificationLogService, NotificationLogService>();
builder.Services.AddSingleton<IFcmSender, FcmSender>();
builder.Services.AddScoped<IFeeReminderService, FeeReminderService>();
builder.Services.AddHostedService<smss_api.Helpers.FeeReminderHostedService>();

// Parent notices: automatic WhatsApp messages to a student's PRIMARY guardian (absence today; more kinds follow). OFF by default twice: ParentNotices:Enabled is false, and each school switches each notice on itself.
// Nothing leaves the server unless WhatsApp:Enabled and WhatsApp:Sender=Cloud are also set. Docs/configuration.md, "Parent notices".
builder.Services.Configure<ParentNoticesOptions>(builder.Configuration.GetSection(ParentNoticesOptions.Section));
builder.Services.AddScoped<IParentAlertRepository, ParentAlertRepository>();
builder.Services.AddScoped<IParentAlertService, ParentAlertService>();
builder.Services.AddHostedService<smss_api.Helpers.ParentAlertsHostedService>();

builder.Services.AddScoped<IEnquiryRepository, EnquiryRepository>();
builder.Services.AddScoped<IEnquiryService, EnquiryService>();
builder.Services.AddScoped<ISchoolRegistrationRequestRepository, SchoolRegistrationRequestRepository>();
builder.Services.AddScoped<ISchoolRegistrationRequestService, SchoolRegistrationRequestService>();

builder.Services.AddMemoryCache();
builder.Services.AddSingleton<IPartnerSchoolCache, PartnerSchoolCache>();
builder.Services.AddScoped<IPartnerSchoolRepository, PartnerSchoolRepository>();
builder.Services.AddScoped<IPartnerSchoolService, PartnerSchoolService>();

builder.Services.AddScoped<IMasterImportRepository, MasterImportRepository>();
builder.Services.AddScoped<IMasterImportService, MasterImportService>();
builder.Services.AddScoped<ISystemSetupRepository, SystemSetupRepository>();
builder.Services.AddScoped<ISystemSetupService, SystemSetupService>();

builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection("Email"));
builder.Services.AddScoped<IEmailService, SmtpEmailService>();
builder.Services.AddScoped<INotificationService, NotificationService>();

// Parent accounts and messaging (stage 6a). EVERYTHING here is off / empty by default: WhatsApp:Enabled false and Sender "Log" mean nothing is ever sent to Meta (the log-only sender writes a delivery row and nothing else);
// WhatsApp:AccessToken / AppSecret / WebhookVerifyToken come ONLY from user-secrets / environment variables. See Docs/configuration.md.
builder.Services.Configure<WhatsAppOptions>(builder.Configuration.GetSection(WhatsAppOptions.Section));
builder.Services.Configure<ParentAccountsOptions>(builder.Configuration.GetSection(ParentAccountsOptions.Section));
builder.Services.AddScoped<LogOnlyWhatsAppSender>();
builder.Services.AddHttpClient<MetaCloudWhatsAppSender>();
builder.Services.AddScoped<IWhatsAppSender, ConfiguredWhatsAppSender>();
builder.Services.AddScoped<IMessagingRepository, MessagingRepository>();
builder.Services.AddScoped<IUserActionTokenService, UserActionTokenService>();
builder.Services.AddScoped<IGuardianLoginIdService, GuardianLoginIdService>();
builder.Services.AddScoped<IParentMessageDispatcher, ParentMessageDispatcher>();
builder.Services.AddScoped<IWhatsAppWebhookService, WhatsAppWebhookService>();
builder.Services.AddScoped<ISchoolWelcomeNotifier, SchoolWelcomeNotifier>();   // the "school_welcome" WhatsApp message to a newly registered school (platform number; no password in it)
builder.Services.AddScoped<IParentAccountRepository, ParentAccountRepository>();
builder.Services.AddSingleton<IContactThrottle, ContactThrottle>();
builder.Services.AddSingleton<BackgroundTaskQueue>();
builder.Services.AddSingleton<IBackgroundTaskQueue>(sp => sp.GetRequiredService<BackgroundTaskQueue>());
builder.Services.AddHostedService<smss_api.Helpers.QueuedWorkRunner>();
builder.Services.AddScoped<IParentAccountService, ParentAccountService>();
builder.Services.AddScoped<IStudentAccessService, StudentAccessService>();
builder.Services.AddScoped<IFamilyService, FamilyService>();

// File storage: relative paths resolve against the project folder
var uploadsRoot = builder.Configuration["FileStorage:RootPath"] ?? "uploads";
if (!Path.IsPathRooted(uploadsRoot))
    uploadsRoot = Path.Combine(builder.Environment.ContentRootPath, uploadsRoot);
Directory.CreateDirectory(uploadsRoot);
const string uploadsRequestPath = "/uploads";

// Private store (employee documents): NOT under the static-files root, so nothing in it is ever reachable by URL
var privateRoot = builder.Configuration["FileStorage:PrivateRootPath"] ?? "uploads-private";
if (!Path.IsPathRooted(privateRoot))
    privateRoot = Path.Combine(builder.Environment.ContentRootPath, privateRoot);
Directory.CreateDirectory(privateRoot);

builder.Services.AddSingleton<IFileStorageService>(sp =>
    new LocalFileStorageService(uploadsRoot, uploadsRequestPath, privateRoot, sp.GetRequiredService<ILogger<LocalFileStorageService>>()));

// Inventory & Stock (Stage 1): own repository, services and private photo store (same private root; never served by URL)
builder.Services.AddScoped<IInventoryRepository, InventoryRepository>();
builder.Services.AddScoped<IStockLedgerService, StockLedgerService>();
builder.Services.AddScoped<IInventoryCatalogService, InventoryCatalogService>();
builder.Services.AddScoped<IInventoryStockService, InventoryStockService>();
builder.Services.AddScoped<IInventoryIssueService, InventoryIssueService>();
builder.Services.AddScoped<IInventoryDashboardService, InventoryDashboardService>();
builder.Services.AddSingleton<IInventoryFileStore>(sp => new InventoryFileStore(privateRoot, sp.GetRequiredService<ILogger<InventoryFileStore>>()));

// JWT authentication
builder.Services.Configure<JwtSettings>(builder.Configuration.GetSection(JwtSettings.SectionName));
var jwt = builder.Configuration.GetSection(JwtSettings.SectionName).Get<JwtSettings>() ?? new JwtSettings();
if (string.IsNullOrWhiteSpace(jwt.Key) || jwt.Key.Length < 32)
    throw new InvalidOperationException("Jwt:Key must be configured and at least 32 characters long.");

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });
builder.Services.AddAuthorization();

builder.Services.AddControllers()
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var errors = context.ModelState
                .Where(x => x.Value?.Errors.Count > 0)
                .ToDictionary(
                    x => x.Key,
                    x => x.Value!.Errors.Select(e => e.ErrorMessage).ToArray());

            return new BadRequestObjectResult(new ApiResponse<object>
            {
                Status = false,
                StatusCode = 400,
                Message = "Validation failed",
                Data = errors
            });
        };
    });

// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

// Add services
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Public enquiry form: a fixed window per client IP (appsettings RateLimiting:PublicEnquiries). Over the limit -> 429 in the project's response shape.
var enquiryLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:PublicEnquiries:PermitLimit") ?? 5);
var enquiryWindow = TimeSpan.FromMinutes(Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:PublicEnquiries:WindowMinutes") ?? 10));
var publicSiteLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:PublicPartnerSchools:PermitLimit") ?? 60);
var publicSiteWindow = TimeSpan.FromMinutes(Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:PublicPartnerSchools:WindowMinutes") ?? 1));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(smss_api.Controllers.PublicEnquiriesController.RateLimitPolicy, httpContext =>
        System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
            smss_api_service_layer.helper.ClientAddress.PartitionKey(httpContext.Connection.RemoteIpAddress),
            _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = enquiryLimit, Window = enquiryWindow, QueueLimit = 0, AutoReplenishment = true }));
    // Public school map and site settings: read-only and cached, so a more generous per-IP window than the enquiry form (appsettings RateLimiting:PublicPartnerSchools)
    options.AddPolicy(smss_api.Controllers.PublicSiteController.RateLimitPolicy, httpContext =>
        System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
            smss_api_service_layer.helper.ClientAddress.PartitionKey(httpContext.Connection.RemoteIpAddress),
            _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = publicSiteLimit, Window = publicSiteWindow, QueueLimit = 0, AutoReplenishment = true }));
    // The public registration form: sending a code (which costs an email) is tighter than typing it in (appsettings RateLimiting:PublicRegistration, PublicRegistrationVerify)
    foreach (var (policy, key, defaultPermits) in new[]
    {
        (smss_api.Controllers.PublicSchoolRegistrationsController.SendRateLimitPolicy, "RateLimiting:PublicRegistration", 5),
        (smss_api.Controllers.PublicSchoolRegistrationsController.VerifyRateLimitPolicy, "RateLimiting:PublicRegistrationVerify", 20),
    })
    {
        var permits = Math.Max(1, builder.Configuration.GetValue<int?>(key + ":PermitLimit") ?? defaultPermits);
        var window = TimeSpan.FromMinutes(Math.Max(1, builder.Configuration.GetValue<int?>(key + ":WindowMinutes") ?? 10));
        options.AddPolicy(policy, httpContext =>
            System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
                smss_api_service_layer.helper.ClientAddress.PartitionKey(httpContext.Connection.RemoteIpAddress),
                _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = permits, Window = window, QueueLimit = 0, AutoReplenishment = true }));
    }
    // Public parent / student account endpoints (set-password, check-link, forgot): per client address (appsettings RateLimiting:ParentAuth). The per-contact and per-guardian limits are in ParentAccountService.
    var parentAuthLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:ParentAuth:PermitLimit") ?? 10);
    var parentAuthWindow = TimeSpan.FromMinutes(Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:ParentAuth:WindowMinutes") ?? 10));
    options.AddPolicy(smss_api.Controllers.ParentAuthController.RateLimitPolicy, httpContext =>
        System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
            smss_api_service_layer.helper.ClientAddress.PartitionKey(httpContext.Connection.RemoteIpAddress),
            _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = parentAuthLimit, Window = parentAuthWindow, QueueLimit = 0, AutoReplenishment = true }));
    // Driver location pings: a coarse shield per tracking token (hashed: the raw token is never used as a key), per client address when there is none.
    // The authoritative minimum interval is enforced in DriverDutyService; this only stops a flood.
    var driverPermit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:DriverLocation:PermitLimit") ?? 12);
    var driverWindow = TimeSpan.FromSeconds(Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:DriverLocation:WindowSeconds") ?? 60));
    options.AddPolicy(smss_api.Controllers.DriverDutyController.RateLimitPolicy, httpContext =>
    {
        var header = httpContext.Request.Headers[smss_api.Controllers.DriverDutyController.TokenHeader].ToString();
        var key = string.IsNullOrEmpty(header)
            ? "ip:" + smss_api_service_layer.helper.ClientAddress.PartitionKey(httpContext.Connection.RemoteIpAddress)
            : "tok:" + smss_api_service_layer.helper.DutyRules.Hash(header);
        return System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(key,
            _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = driverPermit, Window = driverWindow, QueueLimit = 0, AutoReplenishment = true });
    });
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        if (context.Lease.TryGetMetadata(System.Threading.RateLimiting.MetadataName.RetryAfter, out var retryAfter))
            context.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString();
        await context.HttpContext.Response.WriteAsJsonAsync(
            new ApiResponse<object> { Status = false, StatusCode = 429, Message = "Too many requests. Please wait a few minutes and try again.", Data = null },
            new System.Text.Json.JsonSerializerOptions { PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase }, cancellationToken: token);
    };
});

// Which proxies may tell us the visitor's real address (Helpers/ForwardedHeaderSetup.cs): the rate limits and the stored IPs depend on it
builder.Services.Configure<Microsoft.AspNetCore.Builder.ForwardedHeadersOptions>(options => smss_api.Helpers.ForwardedHeaderSetup.Apply(options, builder.Configuration));

builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularDev", policy =>
    {
        // Origins come from Cors:AllowedOrigins (StartupConfigGuard has already refused to start outside Development without one)
        policy.WithOrigins(smss_api.Helpers.StartupConfigGuard.CorsOrigins(builder.Configuration, builder.Environment.IsDevelopment()))
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

TempPasswordVault.Configure(builder.Configuration["TempPasswords:EncryptionKey"]);   // no key = the vault is off (nothing stored, nothing shown)
var app = builder.Build();

// A failure on a background thread or an unobserved task is not tied to any request and cannot be turned into a 500,
// so at least leave the real cause in the log (without this, a dead process leaves no trace of why).
app.Lifetime.ApplicationStopping.Register(() => app.Logger.LogWarning("API is stopping"));
AppDomain.CurrentDomain.UnhandledException += (_, e) => app.Logger.LogCritical(e.ExceptionObject as Exception, "Unhandled exception outside a request (terminating: {Terminating})", e.IsTerminating);
TaskScheduler.UnobservedTaskException += (_, e) => app.Logger.LogError(e.Exception, "Unobserved task exception");

// Configure the HTTP request pipeline.
// First, so it sees everything below it (in Development too: a JSON ApiResponse instead of an HTML error page)
app.UseMiddleware<smss_api.Helpers.GlobalExceptionMiddleware>();

// Before anything that reads the client address or scheme (HTTPS redirection, the rate limiter, the enquiry controller)
app.UseForwardedHeaders();

if (app.Environment.IsDevelopment())
{

    app.MapOpenApi();
}

app.UseSwagger();
app.UseSwaggerUI();

app.UseCors("AngularDev");

// The public /uploads space serves ONLY school logos (/uploads/{schoolCode}/logo/{file}.png|jpg|jpeg|webp); everything else under it is a 404 (see UploadsAllowListMiddleware).
// Student / employee photos, documents and the rest live in the private store and are served only by authenticated endpoints.
app.UseMiddleware<smss_api.Helpers.UploadsAllowListMiddleware>();

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(uploadsRoot),
    RequestPath = uploadsRequestPath,
    OnPrepareResponse = ctx => ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff"
});

app.UseHttpsRedirection();

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
// Authoritative forced first-login password change (the Angular route guard only mirrors it)
app.UseMiddleware<smss_api.Helpers.FirstLoginEnforcementMiddleware>();

app.MapControllers();

app.Run();
