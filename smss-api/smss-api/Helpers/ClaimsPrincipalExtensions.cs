using smss_api_service_layer.helper;
using System.Security.Claims;

namespace smss_api.Helpers
{
    public static class ClaimsPrincipalExtensions
    {
        /// <summary>
        /// The school the authenticated user belongs to, from the JWT "school_id" claim. This is the ONLY way
        /// tenant-scoped endpoints learn their school: never accept a school id from the client.
        /// Null when the account is not linked to a school (services answer that with a 400).
        /// </summary>
        public static string? GetSchoolId(this ClaimsPrincipal user) => user.FindFirst("school_id")?.Value;

        /// <summary>
        /// Whether the caller may manage fees (void a payment): a School Admin or an Accountant. The token carries role NAMES (the project has
        /// no permission system yet, so this stands in for a "Fees:Manage" permission). Keep this the ONE place that decides it.
        /// </summary>
        public static bool CanManageFees(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Accountant);

        /// <summary>
        /// Whether the caller may SEE fee figures (the dashboard and reports): everyone who can manage fees, plus the Principal, who is
        /// view-only. This is the first view-vs-manage split in the project, deliberately just this pair: CanViewFees (read) and CanManageFees (change).
        /// </summary>
        /// <summary>
        /// Whether the caller may CONFIGURE fees (fee types, structures, concessions, and how one student is billed: assigning a structure,
        /// concessions, per-item frequency / opt-out): School Admin only. The Accountant collects and voids payments (CanManageFees) but
        /// does not change what is charged, matching the frontend route rules where all of Fee Setup is School Admin only.
        /// </summary>
        /// <summary>School Admin only (the employee module, ...). Keep role-name matching in this one file.</summary>
        /// <summary>Academic Setup (what a school offers in each year): the School Admin configures it, the Principal can view it.</summary>
        public static bool CanViewAcademicSetup(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>Promotion of students to the next year (preview and run): School Admin and Principal only. Teachers only record a decision on the report card; they never promote.</summary>
        public static bool CanPromoteStudents(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>Recording / correcting a student leaving and seeing who left: School Admin, Principal and Admission Staff (decision of 22 Dec 2026). Recording a leaving over unpaid dues stays with CanPromoteStudents (School Admin, Principal).</summary>
        public static bool CanRecordLeaving(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.AdmissionStaff);

        /// <summary>The Employees screens, Staff Login, and the Student / Guardian Login screens: School Admin and Admission Staff (22-23 Dec 2026). Admission Staff are held back on salaries and on the School Admin, Principal and Accountant roles (see EmployeeController, StaffLoginService).</summary>
        public static bool CanManageEmployees(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.AdmissionStaff);

        /// <summary>Promotion, Change Section, Transfer Certificates and the student picker behind them: School Admin, Principal and Admission Staff (22-23 Dec 2026). Recording a leaving over unpaid dues stays with CanPromoteStudents.</summary>
        public static bool CanHandleStudentRecords(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.AdmissionStaff);

        public static bool IsSchoolAdmin(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin);

        /// <summary>The Accountant role (the Accountant dashboard).</summary>
        public static bool IsAccountant(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Accountant);

        /// <summary>The Admission Staff role (the Admission dashboard).</summary>
        public static bool IsAdmissionStaff(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.AdmissionStaff);

        /// <summary>
        /// Whether the caller may create / change / delete calendar events: a School Admin or a Principal. Reading the calendar needs no role
        /// (every role of the school sees every event). Kept separate from IsSchoolAdmin / CanManageFees so each permission says what it is for.
        /// </summary>
        public static bool CanManageEvents(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>
        /// Whether the caller may approve / reject EMPLOYEE leave and see every employee's requests: a School Admin or a Principal. Student leave is decided
        /// by the student's class teacher or a School Admin instead (checked against the Class-Teacher module in the service), so it does not use this.
        /// </summary>
        public static bool CanApproveLeave(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>
        /// Whether the caller may publish homework: a School Admin or a Teacher. Whether a TEACHER may do it for a given section + subject is a per-request
        /// check against the Timetable (ITimetableService.IsTeachingSectionSubjectAsync) in the service; a School Admin bypasses it.
        /// </summary>
        public static bool CanManageHomework(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Teacher);

        /// <summary>
        /// Whether the caller may publish, edit and delete notices and see the admin list: a School Admin or a Principal (the same pair as CanManageEvents, kept as its own
        /// named permission). Editing and deleting is narrowed further to a School Admin or the creating Principal in the service.
        /// </summary>
        public static bool CanManageNotices(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>Whether the caller may record internal tests (class tests): a School Admin or a Teacher, exactly like homework. Whether a TEACHER may do it for a given section + subject is the same per-request Timetable check.</summary>
        public static bool CanManageAssessments(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Teacher);

        /// <summary>A teacher's login (the Teacher dashboard). A School Admin is deliberately not included.</summary>
        public static bool IsTeacher(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Teacher);

        /// <summary>A student's login (reads their own section's homework).</summary>
        public static bool IsStudent(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Student);

        /// <summary>
        /// Admission applications, in two steps (added, then confirmed into a student): who may add, edit, confirm, reject and withdraw one, upload its documents and read
        /// them all: School Admin, Principal or Admission Staff. Every other role is refused.
        /// </summary>
        public static bool CanManageApplications(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.AdmissionStaff);

        /// <summary>
        /// Bringing students in WITHOUT an application: "Add Existing Student" (direct entry) and the Excel student import. School Admin or Admission Staff (decision of 20 Dec 2026;
        /// before it, School Admin only). Deliberately NOT the Principal. Photo upload / remove, student logins and everything else about a student stay School Admin only.
        /// </summary>
        public static bool CanOnboardStudents(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.AdmissionStaff);

        /// <summary>
        /// A Student or Guardian login. These accounts must never read another student's record or change anything about students, so the student endpoints
        /// refuse them outright (the staff roles, including a custom role, keep the read access they had).
        /// </summary>
        public static bool IsPrincipal(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Principal);

        public static bool IsGuardianLogin(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Guardian);

        public static bool IsStudentOrGuardianLogin(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Student, RoleNames.Guardian);

        /// <summary>The platform owner login. Only the Super Admin bootstrap creates it. Subscription and billing is exclusive to this role.</summary>
        public static bool IsSuperAdmin(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SuperAdmin);

        public static bool CanConfigureFees(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin);

        /// <summary>
        /// An Accountant who is not also a School Admin: gets the limited student view (header + class/section, no personal details,
        /// guardian contacts or credential actions). Only this role is narrowed: what every other role could already do is unchanged.
        /// </summary>
        public static bool IsAccountantOnly(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Accountant) && !HasAnyRole(user, RoleNames.SchoolAdmin);

        /// <summary>
        /// Whether the caller may ASK for the monthly attendance report at all: School Admin, Principal (read-only, and the first attendance read the Principal has), and a Teacher
        /// (who must additionally be the class teacher of the section: the service checks that). Everyone else is refused.
        /// </summary>
        public static bool CanViewAttendanceReport(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.Teacher);

        /// <summary>The report's "any section" tier: School Admin and Principal (read-only). A Teacher is limited to the section they are class teacher of.</summary>
        public static bool CanViewAllAttendanceReports(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>Examination / Report Card setup (grade scales, schemes, activity areas, the exam schedule): School Admin only.</summary>
        public static bool CanConfigureReportCards(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin);

        /// <summary>Reads the report-card setup: School Admin, and the Principal read-only.</summary>
        public static bool CanViewReportSetup(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>Reads the exam dates: the above plus every Teacher.</summary>
        public static bool CanViewExamSchedule(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.Teacher);

        /// <summary>Marks entry and the class teacher's report-card inputs: School Admin, Principal (read-only) and Teacher. What a Teacher may do in a given section is decided by the service.</summary>
        public static bool CanUseReportInputs(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.Teacher);

        public static smss_api_service_layer.@interface.ReportCaller ToReportCaller(this ClaimsPrincipal user, long userId) =>
            new(userId, HasAnyRole(user, RoleNames.SchoolAdmin), HasAnyRole(user, RoleNames.Principal), HasAnyRole(user, RoleNames.Teacher));

        /// <summary>
        /// Transport (areas, vehicles, drivers): every write, the driver login creation and the photo upload are School Admin only. No other role, a Driver included.
        /// </summary>
        public static bool CanConfigureTransport(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin);

        /// <summary>Reads transport data: School Admin and the Principal (view-only). No other role, a Driver included.</summary>
        public static bool CanViewTransport(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal);

        /// <summary>
        /// A transport driver's login. A Driver is neither staff nor a Student or Guardian, so every check that only refuses Student and Guardian
        /// logins (the student and employee reads) must refuse this role too.
        /// </summary>
        public static bool IsDriver(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.Driver);

        /// <summary>Inventory & Stock: items, categories, suppliers, stock in, adjustments, issue / return: School Admin or Store Keeper.</summary>
        public static bool CanManageInventory(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.StoreKeeper);

        /// <summary>Reads Inventory (dashboard and lists): everyone who can manage it, plus the Principal, who is read-only (responses carry canManage = false).</summary>
        public static bool CanViewInventory(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.StoreKeeper, RoleNames.Principal);

        public static bool CanViewFees(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Accountant, RoleNames.Principal);

        /// <summary>
        /// The school-wide student reads (class list, profile, photo of any student): School Admin, Principal and Accountant (who gets the limited profile). An allow-list: a Teacher reads their
        /// own students through my-class, and Admission Staff, Store Keeper, Driver, Student, Guardian and custom roles have no job reason to read every student.
        /// </summary>
        public static bool CanViewStudentRecords(this ClaimsPrincipal user) => HasAnyRole(user, RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.Accountant);

        /// <summary>What a class is charged, for the admission forms (no student data): the fee viewers plus Admission Staff, who confirm applications.</summary>
        public static bool CanPreviewFees(this ClaimsPrincipal user) => CanViewFees(user) || IsAdmissionStaff(user);

        private static bool HasAnyRole(ClaimsPrincipal user, params string[] roles) =>
            user.FindAll(ClaimTypes.Role).Any(r => roles.Any(want => string.Equals(r.Value?.Trim(), want, StringComparison.OrdinalIgnoreCase)));
    }
}
