namespace smss_api_service_layer.dto
{
    /// <summary>One row of the student picker. Deliberately small: no guardian data, phone, address or other personal field.</summary>
    public class StudentSearchResultDto
    {
        public string StudentId { get; set; } = null!;
        public string Name { get; set; } = null!;
        public string AdmissionNumber { get; set; } = null!;
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        /// <summary>"Enrolled" for a live student, otherwise the outcome in words (Left, Transferred out, Passed out, Promoted, Repeated).</summary>
        public string Label { get; set; } = null!;
        public string YearName { get; set; } = null!;
    }
}
