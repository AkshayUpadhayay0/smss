using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>What student ids and notification emails need to know about a school.</summary>
    public record SchoolIdentity(string SchoolName, string? ShortCode);

    /// <summary>The class a section belongs to.</summary>
    public record SectionClassInfo(long ClassId, string ClassName);

    /// <summary>A fee structure picked for automatic assignment.</summary>
    public record FeeStructureRef(long FeeStructureId, string StructureName);
    /// <summary>Another active student of the school who shares a parent with the one being admitted (a sibling), with their latest class and section.</summary>
    public record SiblingRef(string StudentId, string StudentName, string? ClassName, string? SectionName);

    // Every method that reads or changes a school's data takes the school id.
    public interface IAdmissionRepository
    {
        // A closed academic year accepts no configuration, attendance, enrolment, homework or timetable writes.
        Task<bool> IsYearClosedAsync(string schoolId, long academicYearId, CancellationToken ct);

        /// <summary>The school's applications, newest first; each filter is optional.</summary>
        Task<List<TbAdmission>> GetAllAsync(string schoolId, int? statusId, long? classId, long? academicYearId, CancellationToken ct);
        Task<TbAdmission?> GetByIdAsync(string schoolId, long admissionId, bool track, CancellationToken ct);
        Task AddAdmissionAsync(TbAdmission entity, CancellationToken ct);

        // Display names (this school's own rows only)
        Task<Dictionary<long, string>> GetClassNamesAsync(string schoolId, IReadOnlyCollection<long> ids, CancellationToken ct);
        /// <summary>Global admission types: includes deactivated ones, so old applications still show their type.</summary>
        Task<Dictionary<long, string>> GetAdmissionTypeNamesAsync(IReadOnlyCollection<long> ids, CancellationToken ct);
        Task<Dictionary<long, string>> GetAcademicYearNamesAsync(string schoolId, IReadOnlyCollection<long> ids, CancellationToken ct);
        Task<string?> GetGenderNameAsync(long id, CancellationToken ct);
        Task<string?> GetBloodGroupNameAsync(long id, CancellationToken ct);
        Task<string?> GetStudentCategoryNameAsync(long id, CancellationToken ct);

        // Ownership / existence checks used before accepting ids from a request
        Task<bool> AcademicYearBelongsToSchoolAsync(string schoolId, long id, CancellationToken ct);
        Task<bool> ClassBelongsToSchoolAsync(string schoolId, long id, CancellationToken ct);
        /// <summary>True when the (global) admission type exists and, unless <paramref name="allowInactive"/>, is active.</summary>
        Task<bool> AdmissionTypeUsableAsync(long id, bool allowInactive, CancellationToken ct);
        /// <summary>The global admission type with that code (case-insensitive), or null.</summary>
        Task<LutAdmissionType?> GetAdmissionTypeByCodeAsync(string code, CancellationToken ct);
        Task<bool> SectionBelongsToSchoolAsync(string schoolId, long sectionId, CancellationToken ct);
        /// <summary>Can a student be enrolled in this section in this year? Is the section offered (Active offering) there, and is the roll number free (normalised: see RollKey)? Null only from test fakes.</summary>
        Task<EnrollmentTargetCheck?> CheckEnrollmentTargetAsync(string schoolId, long academicYearId, long sectionId, string? rollNumber, CancellationToken ct);
        Task<bool> GenderExistsAsync(long id, CancellationToken ct);
        Task<bool> BloodGroupExistsAsync(long id, CancellationToken ct);
        Task<bool> StudentCategoryExistsAsync(long id, CancellationToken ct);

        // Statuses
        Task<Dictionary<int, string>> GetAdmissionStatusNamesAsync(CancellationToken ct);       // sid -> name
        Task<int?> GetAdmissionStatusIdAsync(string name, CancellationToken ct);
        Task<int?> GetGeneralStatusIdAsync(string name, CancellationToken ct);                   // "Active" etc.

        // Running numbers (largest existing suffix + 1, per school and year)
        Task<int> GetMaxApplicationSequenceAsync(string schoolId, string prefix, CancellationToken ct);
        Task<int> GetMaxAdmissionNumberSequenceAsync(string schoolId, string prefix, CancellationToken ct);

        Task<SchoolIdentity?> GetSchoolIdentityAsync(string schoolId, CancellationToken ct);
        /// <summary>The class of one of this school's sections (null when the section is not this school's).</summary>
        Task<SectionClassInfo?> GetSectionClassAsync(string schoolId, long sectionId, CancellationToken ct);
        /// <summary>This school's ACTIVE fee structure for the class + academic year, or null when there is none.</summary>
        Task<FeeStructureRef?> FindActiveFeeStructureAsync(string schoolId, long classId, long academicYearId, CancellationToken ct);
        Task AddStudentFeeStructureAsync(TbStudentFeeStructure entity, CancellationToken ct);
        /// <summary>Of these ids, the ones that are ACTIVE concessions of this school (anything else is dropped).</summary>
        Task<List<long>> FindActiveConcessionIdsAsync(string schoolId, IReadOnlyCollection<long> ids, CancellationToken ct);
        Task AddStudentFeeConcessionAsync(TbStudentFeeConcession entity, CancellationToken ct);
        /// <summary>Active students of the school linked to the same parent: the guardian with this id, else any active guardian of the school with this mobile number. The student itself is left out.</summary>
        Task<List<SiblingRef>> FindSiblingsAsync(string schoolId, long? guardianId, string? mobileNumber, string? exceptStudentId, int activeStatusId, CancellationToken ct);
        /// <summary>How many students the school has (any status): the next student id is this + 1.</summary>
        Task<int> CountStudentsAsync(string schoolId, CancellationToken ct);

        // Confirm-admission writes
        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        Task AddStudentAsync(TbStudent entity, CancellationToken ct);
        Task AddEnrollmentAsync(TbStudentEnrollment entity, CancellationToken ct);
        Task AddGuardianAsync(TbGuardian entity, CancellationToken ct);
        Task AddStudentGuardianAsync(TbStudentGuardian entity, CancellationToken ct);

        /// <summary>Transaction-scoped lock for handing out application numbers, so two submissions for one school never pick the same number (the receipt-number pattern).</summary>
        Task LockApplicationNumberAsync(string schoolId, CancellationToken ct);
        /// <summary>Transaction-scoped lock for one application, so a decision, a conversion or a second conversion of it queue up.</summary>
        Task LockApplicationAsync(string schoolId, long admissionId, CancellationToken ct);
        /// <summary>Does this school have a student with that id?</summary>
        Task<bool> StudentExistsAsync(string schoolId, string studentId, CancellationToken ct);
        /// <summary>Is the student already linked to an application other than the given one?</summary>
        Task<bool> StudentLinkedToAnotherApplicationAsync(string studentId, long exceptAdmissionId, CancellationToken ct);
        /// <summary>The student's enrollment for the academic year (any status), or null.</summary>
        Task<long?> GetEnrollmentIdAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct);

        // ---- reusing existing guardians (a sibling's parents): see GuardianReuse
        /// <summary>For each id: the guardian it ends up as after following merged_into_guardian_id (itself when not merged), or null when it is not this school's guardian.</summary>
        Task<Dictionary<long, long?>> ResolveGuardianSurvivorsAsync(string schoolId, IReadOnlyCollection<long> guardianIds, CancellationToken ct);
        Task<List<TbGuardian>> GetGuardiansReadOnlyAsync(string schoolId, IReadOnlyCollection<long> guardianIds, CancellationToken ct);
        /// <summary>The guardians (this school's only) as TRACKED rows locked FOR UPDATE, in id order: two confirmations that share a guardian queue up and the second one reads the first one's result.</summary>
        Task<List<TbGuardian>> LockGuardiansAsync(string schoolId, IReadOnlyCollection<long> guardianIds, CancellationToken ct);
        Task AddGuardianChangesAsync(IEnumerable<TbGuardianChange> changes, CancellationToken ct);
        Task<List<TbAdmissionGuardian>> GetAdmissionGuardiansAsync(string schoolId, long admissionId, bool tracked, CancellationToken ct);
        /// <summary>The primary guardian of a student of this school (the confirmed application's parent), or null.</summary>
        Task<long?> GetPrimaryGuardianIdOfStudentAsync(string schoolId, string studentId, CancellationToken ct);
        Task AddAdmissionGuardianAsync(TbAdmissionGuardian entity, CancellationToken ct);
        void RemoveAdmissionGuardian(TbAdmissionGuardian entity);

        Task<int> SaveChangesAsync(CancellationToken ct);
        /// <summary>Forgets every pending / failed entity so a retry after a failed save starts from a clean context.</summary>
        void ClearTracking();
    }

    /// <summary>The answer of <see cref="IAdmissionRepository.CheckEnrollmentTargetAsync"/>. RollTakenByStudentId is set when another enrolment of that section and year has the same normalised roll number.</summary>
    public record EnrollmentTargetCheck(bool Offered, string SectionLabel, string YearName, string? RollTakenByStudentId);
}
