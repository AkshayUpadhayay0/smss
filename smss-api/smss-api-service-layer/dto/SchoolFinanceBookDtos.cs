using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    public class FinanceCategoryDto
    {
        public long CategoryId { get; set; }
        public string Kind { get; set; } = null!;
        public string CategoryName { get; set; } = null!;
        public bool IsActive { get; set; }
        /// <summary>A transport cost (expense categories only).</summary>
        public bool IsTransport { get; set; }
    }

    public class FinanceVehicleDto
    {
        public long VehicleId { get; set; }
        public string VehicleLabel { get; set; } = null!;
        public string RegistrationNumber { get; set; } = null!;
        public bool IsActive { get; set; }
    }

    public class FinanceCategoryRequest
    {
        /// <summary>EXPENSE or INCOME; ignored when renaming.</summary>
        public string? Kind { get; set; }
        [Required(ErrorMessage = "Category name is required."), MaxLength(100)] public string? CategoryName { get; set; }
    }

    public class FinanceAttachmentDto
    {
        public long AttachmentId { get; set; }
        public string FileName { get; set; } = null!;
        public string ContentType { get; set; } = null!;
        public long FileSize { get; set; }
        public DateTime UploadedAt { get; set; }
    }

    /// <summary>An expense or an other income.</summary>
    public class FinanceEntryDto
    {
        public long EntryId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public DateOnly Date { get; set; }
        public long CategoryId { get; set; }
        public string CategoryName { get; set; } = null!;
        public decimal Amount { get; set; }
        /// <summary>Paid to / received from.</summary>
        public string? Party { get; set; }
        /// <summary>Expenses only: the bus it was spent on.</summary>
        public long? VehicleId { get; set; }
        public string? VehicleName { get; set; }
        public string Description { get; set; } = null!;
        public string PaymentMode { get; set; } = null!;
        public string? Reference { get; set; }
        public string Status { get; set; } = null!;
        public string? RecordedByName { get; set; }
        public DateTime CreatedAt { get; set; }
        public string? VoidedByName { get; set; }
        public DateTime? VoidedAt { get; set; }
        public string? VoidReason { get; set; }
        /// <summary>Whether THIS caller may void it.</summary>
        public bool CanVoid { get; set; }
        public List<FinanceAttachmentDto> Attachments { get; set; } = new();
    }

    public class FinanceEntryPageDto
    {
        public List<FinanceEntryDto> Items { get; set; } = new();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        /// <summary>The total of the whole filter, not of the page; voided entries are not counted.</summary>
        public decimal ActiveTotal { get; set; }
    }

    public class FinanceEntryRequest
    {
        [Required(ErrorMessage = "The date is required.")] public DateOnly? Date { get; set; }
        [Required(ErrorMessage = "Category is required.")] public long? CategoryId { get; set; }
        [Required(ErrorMessage = "Amount is required.")] public decimal? Amount { get; set; }
        [MaxLength(200)] public string? Party { get; set; }
        /// <summary>Expenses only, optional.</summary>
        public long? VehicleId { get; set; }
        [Required(ErrorMessage = "Description is required."), MaxLength(1000)] public string? Description { get; set; }
        [Required(ErrorMessage = "Payment mode is required."), MaxLength(30)] public string? PaymentMode { get; set; }
        [MaxLength(100)] public string? Reference { get; set; }
        /// <summary>Made by the screen: sending the same one again returns the entry already saved.</summary>
        [Required(ErrorMessage = "Request id is required.")] public Guid? RequestId { get; set; }
    }

    /// <summary>The only parts of a saved entry that can be changed.</summary>
    public class FinanceEntryUpdateRequest
    {
        [Required(ErrorMessage = "Description is required."), MaxLength(1000)] public string? Description { get; set; }
        [MaxLength(100)] public string? Reference { get; set; }
        /// <summary>Expenses only. Like the reference, what is sent replaces what is saved: null takes the vehicle off.</summary>
        public long? VehicleId { get; set; }
    }

    public record FinanceFile(Stream Content, string ContentType, string FileName);
}
