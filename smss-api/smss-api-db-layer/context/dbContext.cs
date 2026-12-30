using System;
using System.Collections.Generic;
using System.Text;
using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.entity;


namespace smss_api_db_layer.context
{
    public class dbContext : DbContext
    {
        public dbContext() { }

        public dbContext(DbContextOptions<dbContext> options) : base(options)
        {
        }

        // ========================================================= // LUT TABLES // =========================================================
        public DbSet<LutCountry> LutCountries { get; set; } = null!; 
        public DbSet<LutState> LutStates { get; set; } = null!; 
        public DbSet<LutDistrict> LutDistricts { get; set; } = null!; 
        public DbSet<LutCity> LutCities { get; set; } = null!; 
        public DbSet<LutStatus> LutStatus { get; set; } = null!;

        public DbSet<LutBoardType> LutBoardTypes { get; set; } = null!;

        public DbSet<LutSchoolType> LutSchoolTypes { get; set; } = null!;

        public DbSet<LutSchoolLevel> LutSchoolLevels { get; set; } = null!;
        public DbSet<LutStudentCategory> LutStudentCategories { get; set; } = null!;
        public DbSet<LutReligionCategory> LutReligionCategories { get; set; } = null!;
        public DbSet<LutBloodGroup> LutBloodGroups { get; set; } = null!;
        public DbSet<LutGender> LutGenders { get; set; } = null!;
        public DbSet<LutRole> LutRoles { get; set; } = null!;
        public DbSet<TbSchools> Schools { get; set; } = null!;
        public DbSet<TbUsers> Users { get; set; } = null!; 
        public DbSet<TbUserRoles> UserRoles { get; set; } = null!;
        public DbSet<TbRefreshTokens> RefreshTokens { get; set; } = null!;
        public DbSet<TbPasswordResetAudit> PasswordResetAudit { get; set; } = null!;
        public DbSet<TbSchoolContacts> SchoolContacts { get; set; } = null!;
        public DbSet<TbAcademicYears> AcademicYears { get; set; } = null!;
        public DbSet<TbAcademicYearClass> AcademicYearClasses { get; set; } = null!;
        public DbSet<TbAcademicYearSection> AcademicYearSections { get; set; } = null!;
        public DbSet<TbSectionSubjectOverride> SectionSubjectOverrides { get; set; } = null!;
        /// <summary>Read-only view: the subjects each section is taught in each year (class mapping - REMOVE + ADD).</summary>
        public DbSet<SectionEffectiveSubject> SectionEffectiveSubjects { get; set; } = null!;
        public DbSet<TbClasses> Classes { get; set; } = null!;
        public DbSet<TbSections> Sections { get; set; } = null!;
        public DbSet<TbClassSubjects> ClassSubjects { get; set; } = null!;
        public DbSet<TbDocumentType> DocumentTypes { get; set; } = null!;
        public DbSet<TbAdmission> Admissions { get; set; } = null!;
        public DbSet<TbStudent> Students { get; set; } = null!;
        public DbSet<TbStudentEnrollment> StudentEnrollments { get; set; } = null!;
        public DbSet<TbGuardian> Guardians { get; set; } = null!;
        public DbSet<TbStudentGuardian> StudentGuardians { get; set; } = null!;
        public DbSet<TbAdmissionGuardian> AdmissionGuardians { get; set; } = null!;
        public DbSet<TbGuardianChange> GuardianChanges { get; set; } = null!;
        public DbSet<TbGuardianMerge> GuardianMerges { get; set; } = null!;
        public DbSet<TbSchoolWhatsAppSender> SchoolWhatsAppSenders { get; set; } = null!;
        public DbSet<TbMessageDelivery> MessageDeliveries { get; set; } = null!;
        public DbSet<TbSubjects> Subjects { get; set; } = null!;
        public DbSet<TbEmployeeDesignations> EmployeeDesignations { get; set; } = null!;
        public DbSet<TbEmployeeDepartments> EmployeeDepartments { get; set; } = null!;
        public DbSet<LutAdmissionType> LutAdmissionTypes { get; set; } = null!;
        public DbSet<TbFeeTypes> FeeTypes { get; set; } = null!;
        public DbSet<LutFeeFrequency> FeeFrequencies { get; set; } = null!;
        public DbSet<TbFeeStructures> FeeStructures { get; set; } = null!;
        public DbSet<TbFeeStructureDetails> FeeStructureDetails { get; set; } = null!;
        public DbSet<TbFeeConcessions> FeeConcessions { get; set; } = null!;
        public DbSet<TbTaxType> TaxTypes { get; set; } = null!;
        public DbSet<TbStudentFeeStructure> StudentFeeStructures { get; set; } = null!;
        public DbSet<TbStudentFeeItem> StudentFeeItems { get; set; } = null!;
        public DbSet<TbFeeBackdatingLog> FeeBackdatingLogs { get; set; } = null!;
        public DbSet<TbFeeLineRemovalLog> FeeLineRemovalLogs { get; set; } = null!;
        public DbSet<TbStudentFeeDue> StudentFeeDues { get; set; } = null!;
        public DbSet<TbFeePayment> FeePayments { get; set; } = null!;
        public DbSet<TbFeePaymentAllocation> FeePaymentAllocations { get; set; } = null!;
        public DbSet<TbStudentFeeConcession> StudentFeeConcessions { get; set; } = null!;
        public DbSet<LutEmploymentStatus> LutEmploymentStatuses { get; set; } = null!;
        public DbSet<TbEmployee> Employees { get; set; } = null!;
        public DbSet<TbEmployeeDocument> EmployeeDocuments { get; set; } = null!;
        // School finance (salary storage and payroll)
        public DbSet<TbEmployeeSalary> EmployeeSalaries { get; set; } = null!;
        public DbSet<TbSalaryPayment> SalaryPayments { get; set; } = null!;
        public DbSet<TbFinanceCategory> FinanceCategories { get; set; } = null!;
        public DbSet<TbSchoolExpense> SchoolExpenses { get; set; } = null!;
        public DbSet<TbSchoolIncome> SchoolIncomes { get; set; } = null!;
        public DbSet<TbFinanceAttachment> FinanceAttachments { get; set; } = null!;
        public DbSet<TbSchoolFinanceSettings> SchoolFinanceSettings { get; set; } = null!;
        public DbSet<TbCashTransfer> CashTransfers { get; set; } = null!;
        public DbSet<TbFeeRefund> FeeRefunds { get; set; } = null!;
        // Transport (stage 1)
        public DbSet<LutVehicleType> LutVehicleTypes { get; set; } = null!;
        public DbSet<LutVehicleOwnership> LutVehicleOwnerships { get; set; } = null!;
        public DbSet<TbTransportArea> TransportAreas { get; set; } = null!;
        public DbSet<TbVehicle> Vehicles { get; set; } = null!;
        public DbSet<TbDriver> Drivers { get; set; } = null!;
        public DbSet<TbDriverArea> DriverAreas { get; set; } = null!;
        public DbSet<TbDriverDutySession> DriverDutySessions { get; set; } = null!;
        public DbSet<TbDriverLiveLocation> DriverLiveLocations { get; set; } = null!;
        public DbSet<TbStudentTransport> StudentTransports { get; set; } = null!;
        public DbSet<TbTransportBillingSetting> TransportBillingSettings { get; set; } = null!;
        public DbSet<TbStudentTransportHistory> StudentTransportHistory { get; set; } = null!;
        public DbSet<TbStudentTransportVehicle> StudentTransportVehicles { get; set; } = null!;
        public DbSet<TbTransportAreaFeeChange> TransportAreaFeeChanges { get; set; } = null!;
        public DbSet<TbClassTeacherAssignment> ClassTeacherAssignments { get; set; } = null!;
        public DbSet<LutAttendanceStatus> LutAttendanceStatuses { get; set; } = null!;
        public DbSet<TbStudentAttendance> StudentAttendance { get; set; } = null!;
        public DbSet<LutEventCategory> LutEventCategories { get; set; } = null!;
        public DbSet<TbSchoolEvent> SchoolEvents { get; set; } = null!;
        public DbSet<TbSchoolIdCardSettings> SchoolIdCardSettings { get; set; } = null!;
        // Push notifications (Docs/smss-push-notifications.sql)
        public DbSet<TbUserDevice> UserDevices { get; set; } = null!;
        public DbSet<TbSchoolNotificationSettings> SchoolNotificationSettings { get; set; } = null!;
        public DbSet<TbPushNotificationLog> PushNotificationLog { get; set; } = null!;
        // Parent notices (Docs/smss-parent-alerts-b-RUN-ME.sql)
        public DbSet<TbParentAlertLog> ParentAlertLog { get; set; } = null!;
        public DbSet<TbSchoolReportCardSettings> SchoolReportCardSettings { get; set; } = null!;
        public DbSet<TbPeriod> Periods { get; set; } = null!;
        public DbSet<TbPeriodSchedule> PeriodSchedules { get; set; } = null!;
        public DbSet<TbAcademicYearSchedule> AcademicYearSchedules { get; set; } = null!;
        public DbSet<TbTimetableEntry> TimetableEntries { get; set; } = null!;
        public DbSet<TbTimetable> Timetables { get; set; } = null!;
        public DbSet<TbYearCopyLog> YearCopyLogs { get; set; } = null!;
        public DbSet<TbAdmissionApplicationDocument> AdmissionApplicationDocuments { get; set; } = null!;
        public DbSet<TbStudentDocument> StudentDocuments { get; set; } = null!;
        public DbSet<TbHomework> Homework { get; set; } = null!;
        // Inventory & Stock (Stage 1)
        public DbSet<LutInvUnit> InvUnits { get; set; } = null!;
        public DbSet<TbInvCategory> InvCategories { get; set; } = null!;
        public DbSet<TbInvSupplier> InvSuppliers { get; set; } = null!;
        public DbSet<TbInvItem> InvItems { get; set; } = null!;
        public DbSet<TbInvStockMovement> InvStockMovements { get; set; } = null!;
        public DbSet<TbInvStockIn> InvStockIns { get; set; } = null!;
        public DbSet<TbInvIssue> InvIssues { get; set; } = null!;
        public DbSet<TbInvIssueLine> InvIssueLines { get; set; } = null!;
        public DbSet<TbInvIssueReturn> InvIssueReturns { get; set; } = null!;
        public DbSet<TbNotice> Notices { get; set; } = null!;
        public DbSet<TbNoticeRead> NoticeReads { get; set; } = null!;
        public DbSet<LutAssessmentType> AssessmentTypes { get; set; } = null!;
        // Examination / Report Card, stage 1 (setup)
        public DbSet<TbGradeScale> GradeScales { get; set; } = null!;
        public DbSet<TbGradeScaleBand> GradeScaleBands { get; set; } = null!;
        public DbSet<TbReportScheme> ReportSchemes { get; set; } = null!;
        public DbSet<TbReportSchemeClass> ReportSchemeClasses { get; set; } = null!;
        public DbSet<TbReportTerm> ReportTerms { get; set; } = null!;
        public DbSet<TbReportExam> ReportExams { get; set; } = null!;
        public DbSet<TbReportExamClassDate> ReportExamClassDates { get; set; } = null!;
        public DbSet<TbReportSchemeSubject> ReportSchemeSubjects { get; set; } = null!;
        public DbSet<TbReportExamSubject> ReportExamSubjects { get; set; } = null!;
        public DbSet<TbReportSubjectSkill> ReportSubjectSkills { get; set; } = null!;
        public DbSet<TbReportActivityArea> ReportActivityAreas { get; set; } = null!;
        public DbSet<TbReportEntryStatus> ReportEntryStatuses { get; set; } = null!;
        public DbSet<TbReportMark> ReportMarks { get; set; } = null!;
        public DbSet<TbReportTermSection> ReportTermSections { get; set; } = null!;
        public DbSet<TbReportStudentActivityGrade> ReportActivityGrades { get; set; } = null!;
        public DbSet<TbReportTermStudent> ReportTermStudents { get; set; } = null!;
        public DbSet<TbReportSubjectRemark> ReportSubjectRemarks { get; set; } = null!;
        public DbSet<TbReportYearStudent> ReportYearStudents { get; set; } = null!;
        public DbSet<TbReportAudit> ReportAudit { get; set; } = null!;
        public DbSet<TbReportPublication> ReportPublications { get; set; } = null!;
        public DbSet<TbReportPublicationStudent> ReportPublicationStudents { get; set; } = null!;
        public DbSet<TbClassAssessment> ClassAssessments { get; set; } = null!;
        public DbSet<TbStudentAssessmentMark> StudentAssessmentMarks { get; set; } = null!;
        public DbSet<LutLeaveType> LeaveTypes { get; set; } = null!;
        public DbSet<TbEmployeeLeaveRequest> EmployeeLeaveRequests { get; set; } = null!;
        public DbSet<TbStudentLeaveRequest> StudentLeaveRequests { get; set; } = null!;
        public DbSet<TbSubscriptionPricing> SubscriptionPricing { get; set; } = null!;
        public DbSet<TbSchoolSubscription> SchoolSubscriptions { get; set; } = null!;
        public DbSet<TbSubscriptionInvoice> SubscriptionInvoices { get; set; } = null!;
        public DbSet<TbSubscriptionPayment> SubscriptionPayments { get; set; } = null!;
        public DbSet<TbSubscriptionPaymentAllocation> SubscriptionPaymentAllocations { get; set; } = null!;
        public DbSet<TbCompanyEmployee> CompanyEmployees { get; set; } = null!;
        public DbSet<LutExpenseCategory> ExpenseCategories { get; set; } = null!;
        public DbSet<TbCompanyExpense> CompanyExpenses { get; set; } = null!;
        public DbSet<TbCompanySalaryPayment> CompanySalaryPayments { get; set; } = null!;
        public DbSet<TbEnquiry> Enquiries { get; set; } = null!;
        public DbSet<TbSchoolRegistrationRequest> SchoolRegistrationRequests { get; set; } = null!;
        public DbSet<LutFeature> Features { get; set; } = null!;
        public DbSet<TbSchoolFeature> SchoolFeatures { get; set; } = null!;
        public DbSet<TbSchoolFeatureAudit> SchoolFeatureAudit { get; set; } = null!;

        // ========================================================= // MODEL CONFIGURATION // =========================================================
        protected override void OnModelCreating(ModelBuilder modelBuilder) 
        { 
            base.OnModelCreating(modelBuilder);
            modelBuilder.Entity<SectionEffectiveSubject>().HasNoKey().ToView("vw_section_effective_subjects", "public");
            // Report card setup: composite keys
            modelBuilder.Entity<TbReportSchemeClass>().HasKey(x => new { x.SchemeId, x.ClassId });
            modelBuilder.Entity<TbReportExamClassDate>().HasKey(x => new { x.ExamId, x.ClassId }); 
            modelBuilder.Entity<TbReportEntryStatus>().HasKey(x => new { x.ExamSubjectId, x.SectionId });
            modelBuilder.Entity<TbReportTermSection>().HasKey(x => new { x.TermId, x.SectionId });
            modelBuilder.Entity<TbReportStudentActivityGrade>().HasKey(x => new { x.TermId, x.StudentId, x.AreaId });
            modelBuilder.Entity<TbReportTermStudent>().HasKey(x => new { x.TermId, x.StudentId });
            modelBuilder.Entity<TbReportSubjectRemark>().HasKey(x => new { x.TermId, x.SchemeSubjectId, x.StudentId });
            modelBuilder.Entity<TbReportYearStudent>().HasKey(x => new { x.SchemeId, x.StudentId });
        
            // ===================================================== // LUT COUNTRY // =====================================================
            modelBuilder.Entity<LutCountry>() .HasKey(x => x.Cid); 
            
            // ===================================================== // LUT STATE // Composite Primary Key: // (cid, sid) // =====================================================
            modelBuilder.Entity<LutState>() .HasKey(x => new { x.Cid, x.Sid }); 
            
            // ===================================================== // LUT DISTRICT // Composite Primary Key: // (cid, sid, did) // =====================================================
            modelBuilder.Entity<LutDistrict>() .HasKey(x => new { x.Cid, x.Sid, x.Did }); 
            
            // ===================================================== // LUT CITY // Composite Primary Key: // (cid, sid, did, city_id) // =====================================================
            modelBuilder.Entity<LutCity>() .HasKey(x => new { x.Cid, x.Sid, x.Did, x.CityId });

            // ===================================================== // LUT Status // =====================================================
            modelBuilder.Entity<LutStatus>().HasKey(x => x.Sid);

            // =====================================================
            // LUT BOARD TYPE
            // =====================================================

            modelBuilder.Entity<LutBoardType>()
                .HasKey(x => x.BoardTypeId);


            // =====================================================
            // LUT SCHOOL TYPE
            // =====================================================

            modelBuilder.Entity<LutSchoolType>()
                .HasKey(x => x.SchoolTypeId);


            // =====================================================
            // LUT SCHOOL LEVEL
            // =====================================================

            modelBuilder.Entity<LutSchoolLevel>()
                .HasKey(x => x.SchoolLevelId);

            // =====================================================
            // LUT ROLES
            // =====================================================

            modelBuilder.Entity<LutRole>()
                .HasKey(x => x.RoleId);

            // TB SCHOOLS
            modelBuilder.Entity<TbSchools>(e =>
            {
                e.ToTable("tb_schools");
                e.HasKey(x => x.SchoolId);

                e.HasIndex(x => x.SchoolCode).IsUnique();
                e.HasIndex(x => x.SchoolGstin).IsUnique();
                e.HasIndex(x => x.SchoolPan).IsUnique();
                e.HasIndex(x => x.SchoolShortCode).IsUnique();
                e.HasMany(x => x.Contacts)
                 .WithOne()
                 .HasForeignKey(c => c.SchoolId)
                 .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<TbUsers>(e =>
            {
                e.ToTable("tb_users");
                e.HasKey(x => x.UserId);
                e.Property(x => x.UserId).UseIdentityAlwaysColumn();
                // display_name is deliberately NOT unique; the login id (org_user_id) is guarded by the partial unique
                // indexes uq_tb_users_school_org_user / uq_tb_users_superadmin_org_user and uq_tb_users_student


                e.HasOne<TbSchools>().WithMany().HasForeignKey(x => x.SchoolId);
            });

            modelBuilder.Entity<TbRefreshTokens>(e =>
            {
                e.ToTable("tb_refresh_tokens");
                e.HasKey(x => x.RefreshTokenId);
                e.Property(x => x.RefreshTokenId).UseIdentityAlwaysColumn();
                e.HasIndex(x => x.TokenHash).IsUnique();
                e.HasIndex(x => x.UserId);

                e.HasOne<TbUsers>()
                 .WithMany()
                 .HasForeignKey(x => x.UserId)
                 .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<TbUserRoles>(e =>
            {
                e.ToTable("tb_user_roles");
                e.HasKey(x => x.UserRoleId);
                e.Property(x => x.UserRoleId).UseIdentityAlwaysColumn();
                e.HasIndex(x => new { x.UserId, x.RoleId }).IsUnique();

                e.HasOne(x => x.User)
                 .WithMany(u => u.UserRoles)
                 .HasForeignKey(x => x.UserId)
                 .OnDelete(DeleteBehavior.Cascade);

                e.HasOne<LutRole>()
                 .WithMany()
                 .HasForeignKey(x => x.RoleId)
                 .OnDelete(DeleteBehavior.Cascade);
            });

            // inside the existing modelBuilder.Entity<TbSchools>(e => { ... }) block, add:
            

            // new block
            modelBuilder.Entity<TbSchoolContacts>(e =>
            {
                e.ToTable("tb_school_contacts");
                e.HasKey(x => x.ContactId);
                e.Property(x => x.ContactId).UseIdentityAlwaysColumn();
            });
        }

    }
}
