using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    public record TransportStudentRef(string StudentId, string FullName);
    public record TransportYearRef(long AcademicYearId, string YearName, bool IsCurrent, bool IsClosed = false, DateOnly StartDate = default, DateOnly EndDate = default);
    /// <summary>An assignment row with the area it points at (the area's status is shown, never used to hide the row).</summary>
    public record StudentAssignmentRow(TbStudentTransport Row, string AreaName, int AreaStatusId);

    // Every method takes the school id: there is no way to read or write another school's data through this repository.
    public interface IStudentTransportRepository
    {
        Task<int?> GetStatusIdByNameAsync(string statusName, string statusType, CancellationToken ct);

        Task<TransportStudentRef?> GetStudentAsync(string schoolId, string studentId, CancellationToken ct);
        /// <summary>The student id of the Student LOGIN <paramref name="userId"/> of this school (the login id IS the student id), or null.</summary>
        Task<string?> GetStudentIdForLoginAsync(string schoolId, long userId, CancellationToken ct);

        Task<TransportYearRef?> GetCurrentYearAsync(string schoolId, CancellationToken ct);
        Task<TransportYearRef?> GetYearAsync(string schoolId, long academicYearId, CancellationToken ct);
        Task<AreaRef?> GetAreaAsync(string schoolId, long areaId, CancellationToken ct);
        /// <summary>The area's current fee per billing cycle (the amount that is copied onto an assignment), or null when the area is not this school's.</summary>
        Task<decimal?> GetAreaFeeAsync(string schoolId, long areaId, CancellationToken ct);

        Task<StudentAssignmentRow?> GetAssignmentAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct);
        /// <summary>The tracked row (any status) for a write.</summary>
        Task<TbStudentTransport?> GetForUpdateAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct);
        Task AddAsync(TbStudentTransport row, CancellationToken ct);
        Task AddHistoryAsync(TbStudentTransportHistory row, CancellationToken ct);
        /// <summary>The school's protected Transport fee type: found by system_key; else the school's own type with code TRANSPORT is adopted; else "Transport Fee" is created. Saved before it returns.</summary>
        Task<TbFeeTypes> EnsureTransportFeeTypeAsync(string schoolId, CancellationToken ct);
        /// <summary>True when the student already has an item of the Transport fee type that came from a class fee structure and has at least one due (the old way of billing transport).</summary>
        Task<bool> HasStructureTransportItemWithDuesAsync(string schoolId, string studentId, long academicYearId, long feeTypeId, CancellationToken ct);
        /// <summary>One transaction around the assignment and the fee sync that follows it (the billing repository shares the same context).</summary>
        Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        Task<int> SaveChangesAsync(CancellationToken ct);
    }
}
