using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    /// <summary>
    /// Fee money paid back: its own money-out entry (RFD- voucher) linked to one fee payment. It never changes the payment, its allocations or the student's dues.
    /// Amount, date and mode are never updated: a mistake is voided with a reason.
    /// </summary>
    [Table("tb_fee_refunds", Schema = "public")]
    public class TbFeeRefund
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("refund_id")] public long RefundId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("payment_id")] public long PaymentId { get; set; }
        [Column("student_id")][StringLength(20)] public string StudentId { get; set; } = null!;
        [Column("amount", TypeName = "numeric(12,2)")] public decimal Amount { get; set; }
        [Column("refund_date", TypeName = "date")] public DateOnly RefundDate { get; set; }
        [Column("payment_mode")][StringLength(30)] public string PaymentMode { get; set; } = null!;
        [Column("reference")][StringLength(100)] public string? Reference { get; set; }
        [Column("reason")][StringLength(500)] public string Reason { get; set; } = null!;
        [Column("voucher_number")][StringLength(30)] public string VoucherNumber { get; set; } = null!;
        [Column("request_id")] public Guid RequestId { get; set; }
        [Column("status")][StringLength(20)] public string Status { get; set; } = "Active";
        [Column("voided_by")] public long? VoidedBy { get; set; }
        [Column("voided_at")] public DateTime? VoidedAt { get; set; }
        [Column("void_reason")][StringLength(500)] public string? VoidReason { get; set; }
        [Column("recorded_by")] public long RecordedBy { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }
}
