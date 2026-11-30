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

    /// <summary>The typed text in the three forms the ranking needs: the text itself (exact admission-number match), an escaped contains pattern and an escaped starts-with pattern (ILIKE, backslash is the escape character).</summary>
    public record StudentSearchQuery(string Term, string ContainsPattern, string PrefixPattern);

    /// <summary>Read-only student search for the student picker. Every statement is filtered by the school id and every value is a parameter. Results are ranked: an exact admission-number match first, then names that start with the text, then every other contains-match, then by name.</summary>
    public interface IStudentSearchRepository
    {
        /// <summary>Students with a live enrolment in the school's CURRENT year (the shared live-enrolment rule), by name or admission number.</summary>
        Task<List<StudentSearchRow>> SearchLiveAsync(string schoolId, StudentSearchQuery query, int limit, CancellationToken ct);
        /// <summary>Students whose latest leaving-type enrolment ended LEFT, TRANSFERRED_OUT or PASSED_OUT.</summary>
        Task<List<StudentSearchRow>> SearchLeftAsync(string schoolId, StudentSearchQuery query, int limit, CancellationToken ct);
        /// <summary>Enrolments of the given year that carry a recorded outcome.</summary>
        Task<List<StudentSearchRow>> SearchPromotionOutcomeAsync(string schoolId, long yearId, StudentSearchQuery query, int limit, CancellationToken ct);
        /// <summary>True when the year belongs to this school.</summary>
        Task<bool> YearBelongsToSchoolAsync(string schoolId, long yearId, CancellationToken ct);
    }
}
