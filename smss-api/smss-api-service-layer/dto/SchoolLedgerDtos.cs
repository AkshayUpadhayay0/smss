using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    public class LedgerLineDto
    {
        /// <summary>FEE, LATE_FEE, FEE_TAX, SALARY, EXPENSE or INCOME.</summary>
        public string SourceType { get; set; } = null!;
        public long SourceId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public DateOnly Date { get; set; }
        public string Direction { get; set; } = null!;
        public decimal Amount { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? Reference { get; set; }
        public string CategoryName { get; set; } = null!;
        public string? Party { get; set; }
        public string? Description { get; set; }
        public string Status { get; set; } = null!;
        public DateTime? VoidedAt { get; set; }
        public string? VoidReason { get; set; }
        public string? RecordedByName { get; set; }
    }

    public class LedgerTypeTotalDto
    {
        public string SourceType { get; set; } = null!;
        public string Direction { get; set; } = null!;
        public decimal Amount { get; set; }
        public int Count { get; set; }
    }

    public class LedgerPageDto
    {
        public DateOnly From { get; set; }
        public DateOnly To { get; set; }
        public List<LedgerLineDto> Items { get; set; } = new();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        /// <summary>Totals of the whole filter, not of the page; voided money is never counted.</summary>
        public decimal MoneyIn { get; set; }
        public decimal MoneyOut { get; set; }
        public decimal Net { get; set; }
        public List<LedgerTypeTotalDto> ByType { get; set; } = new();
        /// <summary>Lines of this period voided after it ended: figures reported at that time have changed.</summary>
        public int VoidedAfterPeriodCount { get; set; }
    }

    public class CashTransferDto
    {
        public long TransferId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public DateOnly Date { get; set; }
        public string Direction { get; set; } = null!;
        public decimal Amount { get; set; }
        public string? Reference { get; set; }
        public string? Note { get; set; }
        public string Status { get; set; } = null!;
        public string? RecordedByName { get; set; }
        public string? VoidedByName { get; set; }
        public string? VoidReason { get; set; }
        /// <summary>Whether THIS caller may void it.</summary>
        public bool CanVoid { get; set; }
    }

    public class CashTransferRequest
    {
        [Required(ErrorMessage = "The date is required.")] public DateOnly? Date { get; set; }
        /// <summary>CASH_TO_BANK (deposited) or BANK_TO_CASH (withdrawn).</summary>
        [Required(ErrorMessage = "Choose deposited or withdrawn."), MaxLength(20)] public string? Direction { get; set; }
        [Required(ErrorMessage = "Amount is required.")] public decimal? Amount { get; set; }
        [MaxLength(100)] public string? Reference { get; set; }
        [MaxLength(500)] public string? Note { get; set; }
        [Required(ErrorMessage = "Request id is required.")] public Guid? RequestId { get; set; }
    }

    public class ModeTotalDto
    {
        public string PaymentMode { get; set; } = null!;
        public decimal Received { get; set; }
        public decimal Paid { get; set; }
    }

    public class CashBookDto
    {
        public DateOnly Date { get; set; }
        /// <summary>Null until the School Admin sets an opening balance.</summary>
        public DateOnly? OpeningDate { get; set; }
        /// <summary>Null (never 0) when no opening balance is set, or the day is before it.</summary>
        public decimal? OpeningBalance { get; set; }
        public decimal CashReceived { get; set; }
        public decimal CashPaid { get; set; }
        public decimal Deposited { get; set; }
        public decimal Withdrawn { get; set; }
        public decimal? ClosingBalance { get; set; }
        /// <summary>The day's cash lines (voided ones are not part of the book).</summary>
        public List<LedgerLineDto> Entries { get; set; } = new();
        /// <summary>The day's deposits and withdrawals, voided ones shown but not counted.</summary>
        public List<CashTransferDto> Transfers { get; set; } = new();
        /// <summary>The day's money that was not cash.</summary>
        public List<ModeTotalDto> OtherModes { get; set; } = new();
    }

    public class FinanceSettingsDto
    {
        public decimal? OpeningCash { get; set; }
        public DateOnly? OpeningDate { get; set; }
        public bool CanEdit { get; set; }
    }

    public class FinanceSettingsRequest
    {
        [Required(ErrorMessage = "Opening cash is required.")] public decimal? OpeningCash { get; set; }
        [Required(ErrorMessage = "The opening date is required.")] public DateOnly? OpeningDate { get; set; }
    }
}
