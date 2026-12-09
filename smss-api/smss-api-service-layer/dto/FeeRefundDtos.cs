using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    // Fee refunds (Docs/school-finance-design.md 5.7). School Admin only. No school id, student id or voucher number in a request: they come from the token and the payment.

    public class FeeRefundRequest
    {
        [Required(ErrorMessage = "Amount is required.")] public decimal? Amount { get; set; }
        [Required(ErrorMessage = "The date is required.")] public DateOnly? Date { get; set; }
        [Required(ErrorMessage = "Payment mode is required."), MaxLength(30)] public string? PaymentMode { get; set; }
        [MaxLength(100)] public string? Reference { get; set; }
        [Required(ErrorMessage = "A reason is required."), MaxLength(500)] public string? Reason { get; set; }
        /// <summary>Made by the screen: sending the same one again returns the refund already saved.</summary>
        [Required(ErrorMessage = "Request id is required.")] public Guid? RequestId { get; set; }
    }

    public class FeeRefundDto
    {
        public long RefundId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public long PaymentId { get; set; }
        public string ReceiptNumber { get; set; } = null!;
        public decimal PaymentAmount { get; set; }
        public string StudentId { get; set; } = null!;
        public string? StudentName { get; set; }
        public string? AdmissionNumber { get; set; }
        public decimal Amount { get; set; }
        public DateOnly Date { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? Reference { get; set; }
        public string Reason { get; set; } = null!;
        /// <summary>Active or Voided.</summary>
        public string Status { get; set; } = null!;
        public string? RecordedByName { get; set; }
        public DateTime CreatedAt { get; set; }
        public string? VoidedByName { get; set; }
        public DateTime? VoidedAt { get; set; }
        public string? VoidReason { get; set; }
        /// <summary>What can still be refunded on the payment after this refund (payment total minus its Active refunds).</summary>
        public decimal PaymentRefundable { get; set; }
    }

    public class FeeRefundPageDto
    {
        public List<FeeRefundDto> Items { get; set; } = new();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        /// <summary>Active refunds of the whole filter, not the page.</summary>
        public decimal ActiveTotal { get; set; }
    }
}
