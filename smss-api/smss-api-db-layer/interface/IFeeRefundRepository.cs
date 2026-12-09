using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    public record RefundFilter(DateOnly? From, DateOnly? To, string? StudentId, long? PaymentId, string? Status, string? Search);

    /// <summary>A refund with what its list needs: the payment's receipt and amount, and the student's name.</summary>
    public record RefundRow(TbFeeRefund Refund, string ReceiptNumber, decimal PaymentAmount, string? StudentName, string? AdmissionNumber);

    /// <summary>What one payment has had refunded so far (Active refunds only).</summary>
    public record PaymentRefundTotal(long PaymentId, decimal Refunded);

    public interface IFeeRefundRepository
    {
        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);

        /// <summary>The payment (NOT tracked), locked FOR UPDATE until the transaction ends: two refunds of one payment queue here, and a void of the payment cannot run between the check and the write.</summary>
        Task<TbFeePayment?> LockPaymentAsync(string schoolId, long paymentId, CancellationToken ct);

        /// <summary>The school's finance lock (voucher numbers). Taken AFTER the payment lock, always in that order.</summary>
        Task LockFinanceAsync(string schoolId, CancellationToken ct);

        Task<decimal> GetActiveRefundedAsync(string schoolId, long paymentId, CancellationToken ct);
        Task<TbFeeRefund?> GetByRequestAsync(string schoolId, Guid requestId, CancellationToken ct);
        /// <summary>One refund of this school (TRACKED).</summary>
        Task<TbFeeRefund?> GetAsync(string schoolId, long refundId, CancellationToken ct);
        Task<int> GetMaxVoucherSequenceAsync(string schoolId, string prefix, CancellationToken ct);
        Task AddAsync(TbFeeRefund refund, CancellationToken ct);

        Task<(List<RefundRow> Items, int Count, decimal ActiveTotal)> ListAsync(string schoolId, RefundFilter filter, int skip, int take, CancellationToken ct);
        Task<RefundRow?> GetRowAsync(string schoolId, long refundId, CancellationToken ct);
        Task<List<PaymentRefundTotal>> GetActiveTotalsAsync(string schoolId, IReadOnlyCollection<long> paymentIds, CancellationToken ct);

        Task<bool> StudentExistsAsync(string schoolId, string studentId, CancellationToken ct);
        Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct);
        Task<int> SaveChangesAsync(CancellationToken ct);
    }
}
