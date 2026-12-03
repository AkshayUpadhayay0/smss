namespace smss_api_db_layer.@interface
{
    /// <summary>One version of the school's late fee rule. An installment uses the version in force on its DUE date.</summary>
    public class LateFeeVersionRow
    {
        public long VersionId { get; set; }
        public DateOnly EffectiveFrom { get; set; }
        public bool IsEnabled { get; set; }
        public string? RuleType { get; set; }
        public decimal? Amount { get; set; }
        public decimal? Percent { get; set; }
        public int GraceDays { get; set; }
        public decimal? CapPerDue { get; set; }
        public bool TaxApplies { get; set; }
        public DateTime? CreatedAt { get; set; }
        public string? CreatedByName { get; set; }
        /// <summary>The fee types that attract a late fee under this version.</summary>
        [System.ComponentModel.DataAnnotations.Schema.NotMapped] public HashSet<long> FeeTypeIds { get; set; } = new();
    }

    public class LateFeeVersionTypeRow
    {
        public long VersionId { get; set; }
        public long FeeTypeId { get; set; }
    }

    public enum LateFeeVersionDelete { Deleted, NotFound, AlreadyEffective }

    public class LateFeeYearLimits
    {
        /// <summary>Start of the oldest Active year that is not closed (null: the school has none).</summary>
        public DateOnly? OldestOpenStart { get; set; }
        /// <summary>The closed year the asked date falls in, if any.</summary>
        public string? ClosedYearName { get; set; }
    }

    /// <summary>An unpaid, overdue installment (for the "what would become chargeable" preview).</summary>
    public class LateFeeOverdueRow
    {
        public long FeeDueId { get; set; }
        public string StudentId { get; set; } = null!;
        public DateOnly DueDate { get; set; }
        public decimal Outstanding { get; set; }
        public long FeeTypeId { get; set; }
    }

    public class LateFeeTypeRow
    {
        public long FeeTypeId { get; set; }
        public string Name { get; set; } = null!;
        public bool IsActive { get; set; }
    }

    /// <summary>A student's due with what the late fee needs to know about its fee type.</summary>
    public class LateFeeDueRow
    {
        public long FeeDueId { get; set; }
        public DateOnly DueDate { get; set; }
        public decimal AmountDue { get; set; }
        public decimal AmountPaid { get; set; }
        public string FeeTypeName { get; set; } = null!;
        public long FeeTypeId { get; set; }
    }

    public class LateFeeCollectedRow
    {
        public long FeeDueId { get; set; }
        public decimal Amount { get; set; }
    }

    public class LateFeeTaxRow
    {
        public string Name { get; set; } = null!;
        public decimal RatePercent { get; set; }
        public bool IsActive { get; set; }
    }

    /// <summary>One due's late fee as charged by one payment (what is saved in tb_fee_payment_late_fees).</summary>
    public class LateFeeRowWrite
    {
        public long FeeDueId { get; set; }
        public decimal Amount { get; set; }
        public int DaysLate { get; set; }
        public int DaysCharged { get; set; }
        public decimal BaseAmount { get; set; }
        public decimal ComputedTotal { get; set; }
        public decimal AlreadyCollected { get; set; }
        /// <summary>The rule version this due was charged under, with its figures.</summary>
        public long RuleVersionId { get; set; }
        public string RuleType { get; set; } = null!;
        public decimal? RuleAmount { get; set; }
        public decimal? RulePercent { get; set; }
        public int GraceDays { get; set; }
        public decimal? CapPerDue { get; set; }
    }

    /// <summary>A saved late fee row with what a receipt line needs.</summary>
    public class PaymentLateFeeLineRow
    {
        public long PaymentId { get; set; }
        public long FeeDueId { get; set; }
        public string FeeTypeName { get; set; } = null!;
        public DateOnly DueDate { get; set; }
        public int DaysLate { get; set; }
        public int DaysCharged { get; set; }
        public decimal BaseAmount { get; set; }
        public decimal Amount { get; set; }
    }

    /// <summary>The late fee rule versions, what the late fee preview reads and what a payment writes. Every method takes the school id.</summary>
    public interface ILateFeeRepository
    {
        /// <summary>Every version of the school's rule with its fee types, oldest effective date first.</summary>
        Task<List<LateFeeVersionRow>> GetVersionsAsync(string schoolId, CancellationToken ct);
        /// <summary>Adds a version (and its fee types) in one transaction. Versions are never updated.</summary>
        Task<long> AddVersionAsync(string schoolId, long userId, LateFeeVersionRow version, CancellationToken ct);
        /// <summary>Removes a version only while its effective date is after <paramref name="today"/>, and writes the audit row in the same transaction.</summary>
        Task<LateFeeVersionDelete> DeleteFutureVersionAsync(string schoolId, long userId, long versionId, DateOnly today, CancellationToken ct);
        Task<LateFeeYearLimits> GetYearLimitsAsync(string schoolId, DateOnly date, CancellationToken ct);
        /// <summary>Unpaid installments of the school due from <paramref name="from"/> up to the day before <paramref name="today"/>.</summary>
        Task<List<LateFeeOverdueRow>> ListOverdueAsync(string schoolId, DateOnly from, DateOnly today, CancellationToken ct);
        Task<List<LateFeeTypeRow>> ListFeeTypesAsync(string schoolId, CancellationToken ct);
        Task<bool> StudentExistsAsync(string schoolId, string studentId, CancellationToken ct);
        /// <summary>The student's dues that still have something to pay, oldest first (no lock: the preview only reads).</summary>
        Task<List<LateFeeDueRow>> ListOutstandingDuesAsync(string schoolId, string studentId, CancellationToken ct);
        Task<List<LateFeeDueRow>> GetDuesAsync(string schoolId, string studentId, IReadOnlyCollection<long> dueIds, CancellationToken ct);
        /// <summary>Late fee already collected per due by NON-VOIDED payments (a voided payment frees its amounts again).</summary>
        Task<List<LateFeeCollectedRow>> GetCollectedAsync(string schoolId, IReadOnlyCollection<long> dueIds, CancellationToken ct);
        Task<LateFeeTaxRow?> GetTaxTypeAsync(string schoolId, long taxTypeId, CancellationToken ct);
        /// <summary>Writes one row per late due for a payment (inside the payment's transaction, after the payment row exists), with the rule version of that due.</summary>
        Task InsertPaymentLateFeesAsync(string schoolId, long paymentId, IReadOnlyList<LateFeeRowWrite> rows, CancellationToken ct);
        /// <summary>The late fee rows of these payments, for receipts and the history.</summary>
        Task<List<PaymentLateFeeLineRow>> GetPaymentLateFeeLinesAsync(string schoolId, IReadOnlyCollection<long> paymentIds, CancellationToken ct);
    }
}
