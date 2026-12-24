namespace smss_api_service_layer.dto
{
    /// <summary>
    /// GET api/Student/directory (Admission Staff). Deliberately its OWN type, not a trimmed StudentListItemDto / StudentProfileDto: a property that is not declared here can never be sent.
    /// No photo, phone, email, Aadhaar, address, fee, login or portal data. Adding a property is a decision: the test that lists the exact JSON names fails until it is made.
    /// </summary>
    public class StudentDirectoryRowDto
    {
        public string StudentId { get; set; } = null!;
        public string AdmissionNumber { get; set; } = null!;
        public string FullName { get; set; } = null!;
        public DateOnly DateOfBirth { get; set; }
        /// <summary>The name only; null when no primary guardian is on record.</summary>
        public string? PrimaryGuardianName { get; set; }
        public string? RollNumber { get; set; }
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        public string AcademicYearName { get; set; } = null!;
    }

    /// <summary>GET api/Student/directory/{studentId}: the row plus the admission date and status.</summary>
    public class StudentDirectoryProfileDto : StudentDirectoryRowDto
    {
        public DateOnly AdmissionDate { get; set; }
        /// <summary>Always "Active": only actively enrolled students are in the directory.</summary>
        public string StatusName { get; set; } = null!;
    }

    public class StudentDirectoryPageDto
    {
        /// <summary>All students that match the filters (before paging).</summary>
        public int Total { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        public List<StudentDirectoryRowDto> Students { get; set; } = new();
    }
}
