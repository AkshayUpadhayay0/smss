namespace smss_api_db_layer.@interface
{
    /// <summary>One student of the read-only directory. It holds ONLY what the directory may show: no contact details, Aadhaar, photo, fee or login data is ever read.</summary>
    public record StudentDirectoryRow(string StudentId, string AdmissionNumber, string FirstName, string? MiddleName, string? LastName, DateTime DateOfBirth, DateTime AdmissionDate,
        string? RollNumber, string? ClassName, string? SectionName, string? PrimaryGuardianFirstName, string? PrimaryGuardianLastName);

    /// <summary>
    /// The students of the school's CURRENT academic year who are enrolled now: an Active student with an Active enrolment that has not ended (no left, transferred or passed-out outcome).
    /// </summary>
    public interface IStudentDirectoryRepository
    {
        Task<int?> GetActiveStatusIdAsync(CancellationToken ct);
        /// <summary>The name of the school's current academic year; null when it has none.</summary>
        Task<string?> GetCurrentYearNameAsync(string schoolId, CancellationToken ct);
        Task<(int Total, List<StudentDirectoryRow> Rows)> ListAsync(string schoolId, int activeStatusId, long? classId, long? sectionId, string? search, int skip, int take, CancellationToken ct);
        Task<StudentDirectoryRow?> GetAsync(string schoolId, int activeStatusId, string studentId, CancellationToken ct);
    }
}
