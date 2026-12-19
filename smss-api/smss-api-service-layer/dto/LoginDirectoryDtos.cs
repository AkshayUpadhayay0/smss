namespace smss_api_service_layer.dto
{
    /// <summary>One row of the Student Login screen. A student login has NO stored password: the parent sets it through a one-time link, so there is nothing to show beyond the state.</summary>
    public class StudentLoginRowDto
    {
        public string StudentId { get; set; } = "";
        public string StudentName { get; set; } = "";
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        public bool HasLogin { get; set; }
        /// <summary>The login id (equals the student id) once a login exists.</summary>
        public string? LoginId { get; set; }
        /// <summary>True once the password was chosen (the link was used).</summary>
        public bool PasswordSet { get; set; }
        public bool IsActive { get; set; }
    }

    /// <summary>One row of the Guardian Login screen (a guardian is listed once, with every child of this school).</summary>
    public class GuardianLoginRowDto
    {
        public long GuardianId { get; set; }
        public string GuardianName { get; set; } = "";
        public string? Relationship { get; set; }
        public string? MobileNumber { get; set; }
        public List<string> Children { get; set; } = new();
        public bool HasLogin { get; set; }
        public string? LoginId { get; set; }
        public bool PasswordSet { get; set; }
        public bool IsActive { get; set; }
    }
}
