using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    public record LedgerFilter(DateOnly From, DateOnly To, string? Type, string? Direction, string? PaymentMode, long? CategoryId, string? Search, bool IncludeVoided);

    /// <summary>One line of money in or out, read from its source table.</summary>
    public class LedgerRow
    {
        public string SourceType { get; set; } = null!;
        public long SourceId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public DateOnly TxnDate { get; set; }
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
        public long? RecordedBy { get; set; }
    }

    /// <summary>Active money of one kind and mode.</summary>
    public class LedgerTotal
    {
        public string SourceType { get; set; } = null!;
        public string Direction { get; set; } = null!;
        public string PaymentMode { get; set; } = null!;
        public decimal Amount { get; set; }
        public int Count { get; set; }
    }

    /// <summary>Active money of one calendar month, kind and category.</summary>
    public class LedgerMonthTotal
    {
        public DateOnly Month { get; set; }
        public string SourceType { get; set; } = null!;
        public string CategoryName { get; set; } = null!;
        public decimal Amount { get; set; }
        public int Count { get; set; }
    }

    public interface ISchoolLedgerRepository
    {
        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        Task LockFinanceAsync(string schoolId, CancellationToken ct);

        Task<List<LedgerRow>> GetRowsAsync(string schoolId, LedgerFilter filter, int skip, int take, CancellationToken ct);
        Task<int> CountRowsAsync(string schoolId, LedgerFilter filter, CancellationToken ct);
        /// <summary>Totals of the whole filter; voided money is never in them.</summary>
        Task<List<LedgerTotal>> GetTotalsAsync(string schoolId, LedgerFilter filter, CancellationToken ct);
        /// <summary>Lines of the filter that were voided after the period ended (its totals have changed since).</summary>
        Task<int> CountVoidedAfterAsync(string schoolId, LedgerFilter filter, CancellationToken ct);

        /// <summary>The filter's Active money by month, kind and category (the finance reports).</summary>
        Task<List<LedgerMonthTotal>> GetMonthlyTotalsAsync(string schoolId, LedgerFilter filter, CancellationToken ct);
        /// <summary>One value per entry of the filter that was voided in a later month than its date (a receipt counts once): the month it is dated in.</summary>
        Task<List<DateOnly>> GetVoidedInLaterMonthAsync(string schoolId, LedgerFilter filter, CancellationToken ct);
        /// <summary>The school's academic year with this id, or its current one when no id is given.</summary>
        Task<TbAcademicYears?> GetAcademicYearAsync(string schoolId, long? academicYearId, CancellationToken ct);

        Task<TbSchoolFinanceSettings?> GetSettingsAsync(string schoolId, CancellationToken ct);
        Task AddSettingsAsync(TbSchoolFinanceSettings settings, CancellationToken ct);

        Task<TbCashTransfer?> GetTransferAsync(string schoolId, long transferId, CancellationToken ct);
        Task<TbCashTransfer?> GetTransferByRequestAsync(string schoolId, Guid requestId, CancellationToken ct);
        Task<List<TbCashTransfer>> GetTransfersAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct);
        Task<int> GetMaxTransferSequenceAsync(string schoolId, string prefix, CancellationToken ct);
        Task AddTransferAsync(TbCashTransfer transfer, CancellationToken ct);

        Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct);
        Task<int> SaveChangesAsync(CancellationToken ct);
    }
}
