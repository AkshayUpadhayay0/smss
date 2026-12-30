using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    // School finance stage 3 (script 34): the school's own expenses and other income. Fees are not here: they stay in tb_fee_payments.

    [Table("tb_finance_categories", Schema = "public")]
    public class TbFinanceCategory
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("category_id")] public long CategoryId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        /// <summary>EXPENSE or INCOME.</summary>
        [Column("kind")][StringLength(10)] public string Kind { get; set; } = null!;
        [Column("category_name")][StringLength(100)] public string CategoryName { get; set; } = null!;
        [Column("isactive")] public bool IsActive { get; set; } = true;
        /// <summary>Expense categories only: the school's transport costs (vehicle earnings; script 46).</summary>
        [Column("is_transport")] public bool IsTransport { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }

    /// <summary>
    /// What an expense and an other income have in common. Not a table of its own: each subclass maps all of it to its own table.
    /// Amount, date, mode and category are never updated; a mistake is voided with a reason and entered again.
    /// </summary>
    public abstract class TbFinanceEntry
    {
        public abstract long EntryId { get; set; }
        public abstract DateOnly EntryDate { get; set; }
        /// <summary>Paid to (expense) / received from (income).</summary>
        public abstract string? Party { get; set; }

        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("category_id")] public long CategoryId { get; set; }
        [Column("category_kind")][StringLength(10)] public string CategoryKind { get; set; } = null!;
        [Column("amount", TypeName = "numeric(12,2)")] public decimal Amount { get; set; }
        [Column("description")][StringLength(1000)] public string Description { get; set; } = null!;
        [Column("payment_mode")][StringLength(30)] public string PaymentMode { get; set; } = null!;
        [Column("reference")][StringLength(100)] public string? Reference { get; set; }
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

    [Table("tb_school_expenses", Schema = "public")]
    public class TbSchoolExpense : TbFinanceEntry
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("expense_id")] public override long EntryId { get; set; }
        [Column("expense_date", TypeName = "date")] public override DateOnly EntryDate { get; set; }
        [Column("paid_to")][StringLength(200)] public override string? Party { get; set; }
        /// <summary>The bus the money was spent on, if it was for one. Unlike the money fields it can be corrected later.</summary>
        [Column("vehicle_id")] public long? VehicleId { get; set; }
    }

    [Table("tb_school_incomes", Schema = "public")]
    public class TbSchoolIncome : TbFinanceEntry
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("income_id")] public override long EntryId { get; set; }
        [Column("income_date", TypeName = "date")] public override DateOnly EntryDate { get; set; }
        [Column("received_from")][StringLength(200)] public override string? Party { get; set; }
    }

    /// <summary>A bill of an expense. The file is in the private store; removing flags the row and keeps the file.</summary>
    [Table("tb_finance_attachments", Schema = "public")]
    public class TbFinanceAttachment
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("attachment_id")] public long AttachmentId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("expense_id")] public long ExpenseId { get; set; }
        [Column("storage_key")][StringLength(500)] public string StorageKey { get; set; } = null!;
        [Column("file_name")][StringLength(255)] public string FileName { get; set; } = null!;
        [Column("content_type")][StringLength(100)] public string ContentType { get; set; } = null!;
        [Column("file_size")] public long FileSize { get; set; }
        [Column("uploaded_by")] public long UploadedBy { get; set; }
        [Column("uploaded_at")] public DateTime UploadedAt { get; set; }
        [Column("removed_by")] public long? RemovedBy { get; set; }
        [Column("removed_at")] public DateTime? RemovedAt { get; set; }
    }
}
