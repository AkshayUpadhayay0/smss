using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    public class SchoolDeletionPreviewDto
    {
        public string SchoolId { get; set; } = null!;
        public string? SchoolCode { get; set; }
        public string? SchoolName { get; set; }
        public bool CanDelete { get; set; }
        /// <summary>Why the school cannot be deleted, as sentences for the screen. Empty when it can.</summary>
        public List<string> Blockers { get; set; } = new();
        public long Students { get; set; }
        public long Employees { get; set; }
        public long Logins { get; set; }
        public long FeePayments { get; set; }
        /// <summary>Every database row that would go, these included.</summary>
        public long TotalRows { get; set; }
    }

    public class DeleteSchoolRequest
    {
        [Required, StringLength(100)] public string SchoolCode { get; set; } = null!;
        [Required, StringLength(200)] public string Password { get; set; } = null!;
        [Required, StringLength(500, MinimumLength = 5)] public string Reason { get; set; } = null!;
    }

    public class SchoolDeletionResultDto
    {
        public string SchoolId { get; set; } = null!;
        public string? SchoolName { get; set; }
        public long RowsDeleted { get; set; }
        /// <summary>False = the data is gone but the school's upload folders are still on the server.</summary>
        public bool FilesRemoved { get; set; }
    }
}
