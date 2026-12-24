namespace smss_api_db_layer.@interface
{
    public record DashboardYearRow(long AcademicYearId, string YearName, DateOnly StartDate, DateOnly EndDate, bool IsCurrent = false, bool IsClosed = false);
    public record DashboardFeeMonthRow(int StudentsWithDues, int StudentsNotPaid, decimal Outstanding);
    /// <summary>Students with at least one overdue installment of the year, and the unpaid amount of those installments.</summary>
    public record DashboardOverdueRow(int Students, decimal Amount);
    /// <summary>One row of Recent Admissions: the applicant's name parts, the application number, the applied class, the application date and the ADMISSION_STATUS code. Nothing else of the application leaves the database.</summary>
    public record DashboardAdmissionRow(long AdmissionId, string ApplicationNumber, string FirstName, string? MiddleName, string? LastName, string ClassName, DateOnly ApplicationDate, string StatusCode);
    public record DashboardEmployeeRow(int Total, int Teachers, int Accountants, int AdmissionStaff, int Drivers);

    /// <summary>
    /// The School Admin dashboard's figures, all aggregated in the database (nothing is loaded to be counted) and all scoped to ONE school.
    /// Read-only; no personal data leaves it. Called one query after another on the request's DbContext.
    /// </summary>
    public interface ISchoolAdminDashboardRepository
    {
        Task<int?> ActiveStatusIdAsync(CancellationToken ct);
        /// <summary>The school's current (is_current and Active) academic year, or null.</summary>
        Task<DashboardYearRow?> CurrentYearAsync(string schoolId, int activeStatusId, CancellationToken ct);
        /// <summary>The school's own academic year by id (any year, closed or not), or null when it is not this school's.</summary>
        Task<DashboardYearRow?> YearAsync(string schoolId, long academicYearId, CancellationToken ct);
        /// <summary>Active students with an Active enrolment in the given year (enrolled in the year, not merely "Active in the school").</summary>
        Task<int> EnrolledStudentsAsync(string schoolId, int activeStatusId, long academicYearId, CancellationToken ct);
        /// <summary>Does the year have any fee items at all? False = no fee structure was ever assigned in it, so the fee tiles show an empty state, not zeros.</summary>
        Task<bool> HasFeeItemsAsync(string schoolId, long academicYearId, CancellationToken ct);
        /// <summary>
        /// Dues OF THE GIVEN YEAR (through tb_student_fee_items.academic_year_id) of Active students falling due in monthStart..monthEnd (both included): how many students have at least one,
        /// how many of those still owe on at least one (paid &lt; due; a discounted due counts as paid because the discount is part of amount_paid), and the unpaid balance.
        /// </summary>
        Task<DashboardFeeMonthRow> FeeMonthAsync(string schoolId, int activeStatusId, long academicYearId, DateOnly monthStart, DateOnly monthEnd, CancellationToken ct);
        /// <summary>
        /// Fees received against the given year's installments: allocations of Active (not voided) payments, minus the discounted part, by payment time in [fromUtc, toUtcExclusive)
        /// (both null = the whole session, whenever it was paid).
        /// </summary>
        Task<decimal> CollectedAsync(string schoolId, long academicYearId, DateTime? fromUtc, DateTime? toUtcExclusive, CancellationToken ct);
        /// <summary>
        /// Overdue installments OF THE GIVEN YEAR (through tb_student_fee_items.academic_year_id): still owed (paid &lt; due) and due BEFORE <paramref name="today"/>, the Fee dashboard's own rule and scope, so the amount equals its OverdueAmount.
        /// Students = distinct students holding at least one of them.
        /// </summary>
        Task<DashboardOverdueRow> OverdueFeesAsync(string schoolId, long academicYearId, DateOnly today, CancellationToken ct);
        /// <summary>The start time of the school's first period: the earliest Active PERIOD slot of the school's default Active bell schedule. Null when the school has no timetable slots.</summary>
        Task<TimeOnly?> FirstPeriodStartAsync(string schoolId, int activeStatusId, CancellationToken ct);
        /// <summary>The newest applications of the school (any status, any year), newest application date first, at most <paramref name="take"/>.</summary>
        Task<List<DashboardAdmissionRow>> RecentAdmissionsAsync(string schoolId, int take, CancellationToken ct);
        /// <summary>Active students whose admission type is NEW_ADMISSION and whose admission date is in from..to (both included).</summary>
        Task<int> NewAdmissionsAsync(string schoolId, int activeStatusId, DateOnly from, DateOnly to, CancellationToken ct);
        Task<DashboardEmployeeRow> EmployeesAsync(string schoolId, int activeStatusId, CancellationToken ct);
        Task<int> ActiveVehiclesAsync(string schoolId, int activeStatusId, CancellationToken ct);
        /// <summary>Applications still open in the pipeline: status SUBMITTED, UNDER_REVIEW or APPROVED (ADMISSION_STATUS names, resolved by name). Admitted, rejected and cancelled are done. Not year-bound.</summary>
        Task<int> PendingAdmissionsAsync(string schoolId, CancellationToken ct);
        /// <summary>True when the school has no WhatsApp number on record yet (a school registered before it was collected). The dashboard only PROMPTS for it.</summary>
        Task<bool> WhatsAppMissingAsync(string schoolId, CancellationToken ct);
    }
}
