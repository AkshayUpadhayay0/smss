namespace smss_api_service_layer.dto
{
    /// <summary>Names of the Admission dashboard parts that could not be loaded: the client shows "Unavailable" for them, never a wrong 0.</summary>
    public static class AdmissionDashboardParts
    {
        /// <summary>The application list: the status counts, "new this week" and the latest applications.</summary>
        public const string Applications = "applications";
        /// <summary>Enrolled students missing a required document.</summary>
        public const string Documents = "documents";
        /// <summary>Open applications missing a required document.</summary>
        public const string ApplicationDocuments = "applicationDocuments";
    }

    public class AdmissionStatusCountDto
    {
        /// <summary>APPLICATION_SUBMITTED (shown as Application added) / ADMITTED (Confirmed) / REJECTED / CANCELLED</summary>
        public string StatusName { get; set; } = null!;
        public int Count { get; set; }
    }

    public class AdmissionMissingDocumentsDto
    {
        public long AdmissionId { get; set; }
        public string ApplicationNumber { get; set; } = null!;
        public string ApplicantFullName { get; set; } = null!;
        public string StatusName { get; set; } = null!;
        public DateTime ApplicationDate { get; set; }
        public List<string> MissingDocuments { get; set; } = new();
    }

    public class AdmissionDashboardDto
    {
        public DateOnly Today { get; set; }
        /// <summary>Every status, in pipeline order, zero-filled. Empty when the applications part is unavailable.</summary>
        public List<AdmissionStatusCountDto> ByStatus { get; set; } = new();
        public int? TotalApplications { get; set; }
        /// <summary>Applications dated in the last 7 days (today and the 6 days before).</summary>
        public int? NewThisWeek { get; set; }
        /// <summary>ENROLLED students missing at least one required document: the same figure as the Pending documents page (the same service call).</summary>
        public int? MissingDocumentsCount { get; set; }
        /// <summary>The first 10 of them, in the page's order (by name).</summary>
        public List<PendingStudentDocumentsRowDto> MissingDocuments { get; set; } = new();
        /// <summary>Open applications (added, not yet confirmed) missing at least one required document.</summary>
        public int? ApplicationsMissingDocumentsCount { get; set; }
        /// <summary>The newest of those, at most 10.</summary>
        public List<AdmissionMissingDocumentsDto> ApplicationsMissingDocuments { get; set; } = new();
        /// <summary>The latest 10 applications, newest first.</summary>
        public List<DashboardAdmissionDto> RecentApplications { get; set; } = new();
        public List<string> PartsUnavailable { get; set; } = new();
    }
}
