namespace smss_api_db_layer.@interface
{
    /// <summary>One student found by the picker: only what a person needs to recognise them (no guardian data, phone, address or any other personal field).</summary>
    public class StudentSearchRow
    {
        public string StudentId { get; set; } = null!;
        public string Name { get; set; } = null!;
        public string AdmissionNumber { get; set; } = null!;
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        /// <summary>The enrolment outcome (LEFT, PROMOTED ...) or null for a live enrolment.</summary>
        public string? Outcome { get; set; }
        public string YearName { get; set; } = null!;
    }

    /// <summary>Read-only student search for the student picker. Every statement is filtered by the school id; <paramref name="pattern"/> is an already ESCAPED ILIKE pattern (backslash is the escape character) and is always a parameter.</summary>
    public interface IStudentSearchRepository
    {
        /// <summary>Students with a live enrolment in the school's CURRENT year (the shared live-enrolment rule), by name or admission number.</summary>
        Task<List<StudentSearchRow>> SearchLiveAsync(string schoolId, string pattern, int limit, CancellationToken ct);
        /// <summary>Students whose latest leaving-type enrolment ended LEFT, TRANSFERRED_OUT or PASSED_OUT.</summary>
        Task<List<StudentSearchRow>> SearchLeftAsync(string schoolId, string pattern, int limit, CancellationToken ct);
        /// <summary>Enrolments of the given year that carry a recorded outcome.</summary>
        Task<List<StudentSearchRow>> SearchPromotionOutcomeAsync(string schoolId, long yearId, string pattern, int limit, CancellationToken ct);
        /// <summary>True when the year belongs to this school.</summary>
        Task<bool> YearBelongsToSchoolAsync(string schoolId, long yearId, CancellationToken ct);
    }
}
