namespace smss_api_service_layer.dto
{
    /// <summary>One line of Recent Admissions. The applicant's name and the application number are all that identifies the person: no phone, Aadhaar, e-mail, address, guardian or date of birth.</summary>
    public class SchoolAdminRecentAdmissionDto
    {
        public long AdmissionId { get; set; }
        public string ApplicationNumber { get; set; } = null!;
        public string ApplicantName { get; set; } = null!;
        public string AppliedClass { get; set; } = null!;
        public DateOnly ApplicationDate { get; set; }
        /// <summary>The ADMISSION_STATUS code (APPLICATION_SUBMITTED, ADMITTED, REJECTED, CANCELLED, ...): the client owns the label and the colour.</summary>
        public string Status { get; set; } = null!;
    }
}
