using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>A transport installment and what payment-time concessions have taken off it.</summary>
    public record EarningDueRow(string StudentId, long AcademicYearId, DateOnly DueDate, decimal AmountDue, decimal Concession);

    /// <summary>The part of one fee payment that went to one transport installment (cash only: the discounted part is taken off).</summary>
    public record EarningAllocationRow(long PaymentId, string StudentId, long AcademicYearId, DateOnly DueDate, DateTime PaidAtUtc, decimal Cash);

    public record EarningRefundRow(long PaymentId, DateOnly Date, decimal Amount, decimal PaymentTotal);

    public record EarningAssignmentRow(long StudentTransportId, string StudentId, long AcademicYearId, DateOnly StartDate, DateOnly? EndDate, bool Active, DateOnly YearStart, DateOnly YearEnd);

    public record EarningBusRow(long StudentTransportId, DateOnly FromDate, long? VehicleId);

    public record EarningExpenseRow(long? VehicleId, DateOnly Date, string VoucherNumber, string CategoryName, string Description, decimal Amount);

    public record EarningSalaryRow(long? VehicleId, string EmployeeId, string Name, int Month, int Year, decimal Amount);

    /// <summary>
    /// The rows behind the vehicle earnings report (Docs/vehicle-earnings-design.md). Read only; every method filters by the school.
    /// Voided payments, refunds, expenses and salary payments are never returned.
    /// </summary>
    public interface IVehicleEarningsRepository
    {
        Task<TbAcademicYears?> GetAcademicYearAsync(string schoolId, long? academicYearId, CancellationToken ct);
        Task<List<EarningDueRow>> GetTransportDuesAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct);
        /// <summary>Payments taken in the range, plus every payment in <paramref name="alsoPayments"/> (the ones refunded in the range).</summary>
        Task<List<EarningAllocationRow>> GetTransportAllocationsAsync(string schoolId, DateTime fromUtc, DateTime toUtc, IReadOnlyCollection<long> alsoPayments, CancellationToken ct);
        Task<List<EarningRefundRow>> GetRefundsAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct);
        Task<(List<EarningAssignmentRow> Assignments, List<EarningBusRow> Buses)> GetAssignmentsAsync(string schoolId, CancellationToken ct);
        /// <summary>Expenses marked for a vehicle, and those of a transport category marked for none.</summary>
        Task<List<EarningExpenseRow>> GetExpensesAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct);
        /// <summary>Salary payments FOR a month in the range that have a vehicle, or are a driver's.</summary>
        Task<List<EarningSalaryRow>> GetDriverSalariesAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct);
        Task<Dictionary<string, string>> GetStudentNamesAsync(string schoolId, IReadOnlyCollection<string> studentIds, CancellationToken ct);
    }
}
