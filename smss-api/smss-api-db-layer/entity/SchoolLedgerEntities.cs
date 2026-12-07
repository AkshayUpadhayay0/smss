using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    // School finance stage 4 (tables from script 34): the cash book. There is no transactions table: that list is a query over the source tables.

    /// <summary>One row per school: the cash in hand at the START of the opening date.</summary>
    [Table("tb_school_finance_settings", Schema = "public")]
    public class TbSchoolFinanceSettings
    {
        [Key][Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("opening_cash", TypeName = "numeric(12,2)")] public decimal OpeningCash { get; set; }
        [Column("opening_date", TypeName = "date")] public DateOnly OpeningDate { get; set; }
        [Column("recorded_by")] public long RecordedBy { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }

    /// <summary>Cash deposited to the bank, or withdrawn from it. Neither income nor expense.</summary>
    [Table("tb_cash_transfers", Schema = "public")]
    public class TbCashTransfer
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("transfer_id")] public long TransferId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("transfer_date", TypeName = "date")] public DateOnly TransferDate { get; set; }
        /// <summary>CASH_TO_BANK or BANK_TO_CASH.</summary>
        [Column("direction")][StringLength(20)] public string Direction { get; set; } = null!;
        [Column("amount", TypeName = "numeric(12,2)")] public decimal Amount { get; set; }
        [Column("reference")][StringLength(100)] public string? Reference { get; set; }
        [Column("note")][StringLength(500)] public string? Note { get; set; }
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
