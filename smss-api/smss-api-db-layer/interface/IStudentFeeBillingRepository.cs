using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>One line of a fee structure with its fee type and frequency names / code.</summary>
    public class SourceLineRow
    {
        public long FeeTypeId { get; set; }
        public string FeeTypeName { get; set; } = null!;
        public string FeeTypeCode { get; set; } = null!;
        /// <summary>Optional fee heads are opted into per student; non-optional ones always apply.</summary>
        public bool IsOptional { get; set; }
        /// <summary>Per period of <see cref="FrequencyCode"/>: 2,500 for a Monthly line means 2,500 each month.</summary>
        public decimal Amount { get; set; }
        public long FrequencyId { get; set; }
        public string FrequencyName { get; set; } = null!;
        public string FrequencyCode { get; set; } = null!;
        public short? DueDay { get; set; }
        /// <summary>From when this line is charged.</summary>
        public DateOnly EffectiveFrom { get; set; }
        /// <summary>True for the protected Transport fee type (fee_types.system_key = TRANSPORT). A structure line of it is ignored for a student who has a transport assignment.</summary>
        public bool IsSystemTransport { get; set; }
        /// <summary>True for the line built from a student's transport assignment (never a row of a fee structure).</summary>
        public bool IsTransport { get; set; }
        /// <summary>Transport line only: the installment plan of the school's transport billing setting.</summary>
        public string? Plan { get; set; }
        /// <summary>Transport line only: the area's name, for display.</summary>
        public string? AreaName { get; set; }
    }

    /// <summary>
    /// What the generator needs to bill a student's transport: the assignment (any status, TRACKED-free copy), the school's protected Transport fee type and the school's transport billing setting (defaults when none is saved).
    /// </summary>
    public class TransportBillingInfo
    {
        public TbStudentTransport Assignment { get; set; } = null!;
        public bool AssignmentIsActive { get; set; }
        public string AreaName { get; set; } = null!;
        public long FeeTypeId { get; set; }
        public string FeeTypeName { get; set; } = null!;
        public string FeeTypeCode { get; set; } = null!;
        public long FrequencyId { get; set; }
        public string FrequencyName { get; set; } = null!;
        public string FrequencyCode { get; set; } = null!;
        public short DueDay { get; set; }
        public string Plan { get; set; } = "NONE";
    }

    // Every method takes the school id: another school's items and dues can never be reached through this repository.
    public interface IStudentFeeBillingRepository
    {
        Task<List<LutFeeFrequency>> GetFrequenciesAsync(CancellationToken ct);
        Task<TbAcademicYears?> GetAcademicYearAsync(string schoolId, long academicYearId, CancellationToken ct);
        Task<List<SourceLineRow>> GetSourceLinesAsync(long feeStructureId, CancellationToken ct);
        /// <summary>The student's transport assignment for the year (any status) with the school's Transport fee type and billing setting; null when the student has no assignment row for the year or the school has no Transport fee type.</summary>
        Task<TransportBillingInfo?> GetTransportBillingAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct);
        /// <summary>This school's ACTIVE structure for the class + year (the one automatic assignment would pick), or null.</summary>
        Task<TbFeeStructures?> FindActiveStructureAsync(string schoolId, long classId, long academicYearId, CancellationToken ct);

        /// <summary>The student's items for the year, TRACKED, each with its dues.</summary>
        Task<List<TbStudentFeeItem>> GetItemsAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct);
        Task<TbStudentFeeItem?> GetItemAsync(string schoolId, string studentId, long itemId, CancellationToken ct);
        /// <summary>Items (TRACKED, with dues) of every student assigned to the structure, for one fee head.</summary>
        Task<List<TbStudentFeeItem>> GetItemsForStructureLineAsync(string schoolId, long feeStructureId, long feeTypeId, CancellationToken ct);
        /// <summary>(student, academic year) of everyone assigned to the structure.</summary>
        Task<List<(string StudentId, long AcademicYearId)>> GetAssignedStudentsAsync(string schoolId, long feeStructureId, CancellationToken ct);
        Task<Dictionary<long, string>> GetFeeTypeNamesAsync(string schoolId, CancellationToken ct);
        /// <summary>The date the student's enrollment for the academic year starts (their admission date for that year), or null when none.</summary>
        Task<DateOnly?> GetEnrollmentStartAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct);

        Task AddItemAsync(TbStudentFeeItem item, CancellationToken ct);
        void RemoveItem(TbStudentFeeItem item);
        void RemoveDues(IEnumerable<TbStudentFeeDue> dues);
        /// <summary>Enrolment start per student for the year (students without one are absent).</summary>
        Task<Dictionary<string, DateOnly>> GetEnrollmentStartsAsync(string schoolId, long academicYearId, IReadOnlyCollection<string> studentIds, CancellationToken ct);
        /// <summary>Full names of this school's students among the ids.</summary>
        Task<Dictionary<string, string>> GetStudentNamesAsync(string schoolId, IReadOnlyCollection<string> studentIds, CancellationToken ct);
        /// <summary>Every due of every student assigned to the structure for one fee head, as (due id, due date, amount paid), to know what the effective date would affect.</summary>
        Task<List<TbStudentFeeDue>> GetDuesForStructureLineAsync(string schoolId, long feeStructureId, long feeTypeId, CancellationToken ct);
        /// <summary>Takes a transaction-scoped lock for all fee structure saves of this school (released at commit / rollback), so two admins cannot sync at once. Inside a transaction.</summary>
        Task LockStructureSavesAsync(string schoolId, CancellationToken ct);
        Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        Task<int> SaveChangesAsync(CancellationToken ct);
    }
}
