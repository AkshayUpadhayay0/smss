using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class FeeRefundRepository : IFeeRefundRepository
    {
        private readonly dbContext _db;
        public FeeRefundRepository(dbContext db) => _db = db;

        public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct) => _db.Database.BeginTransactionAsync(ct);

        public Task<TbFeePayment?> LockPaymentAsync(string schoolId, long paymentId, CancellationToken ct) =>
            _db.FeePayments
                .FromSqlInterpolated($@"SELECT * FROM public.tb_fee_payments WHERE school_id = {schoolId} AND payment_id = {paymentId} FOR UPDATE")
                .AsNoTracking()
                .FirstOrDefaultAsync(ct);

        public Task LockFinanceAsync(string schoolId, CancellationToken ct) => _db.LockSchoolFinanceAsync(schoolId, ct);

        public async Task<decimal> GetActiveRefundedAsync(string schoolId, long paymentId, CancellationToken ct) =>
            await _db.FeeRefunds.AsNoTracking().Where(r => r.SchoolId == schoolId && r.PaymentId == paymentId && r.Status == "Active").SumAsync(r => (decimal?)r.Amount, ct) ?? 0;

        public Task<TbFeeRefund?> GetByRequestAsync(string schoolId, Guid requestId, CancellationToken ct) =>
            _db.FeeRefunds.AsNoTracking().FirstOrDefaultAsync(r => r.SchoolId == schoolId && r.RequestId == requestId, ct);

        public Task<TbFeeRefund?> GetAsync(string schoolId, long refundId, CancellationToken ct) =>
            _db.FeeRefunds.FirstOrDefaultAsync(r => r.SchoolId == schoolId && r.RefundId == refundId, ct);

        public async Task<int> GetMaxVoucherSequenceAsync(string schoolId, string prefix, CancellationToken ct)
        {
            var last = await _db.FeeRefunds.AsNoTracking().Where(r => r.SchoolId == schoolId && r.VoucherNumber.StartsWith(prefix))
                .OrderByDescending(r => r.VoucherNumber.Length).ThenByDescending(r => r.VoucherNumber).Select(r => r.VoucherNumber).FirstOrDefaultAsync(ct);
            return last != null && int.TryParse(last[prefix.Length..], out var n) ? n : 0;
        }

        public async Task AddAsync(TbFeeRefund refund, CancellationToken ct) => await _db.FeeRefunds.AddAsync(refund, ct);

        private sealed class Joined
        {
            public TbFeeRefund Refund { get; set; } = null!;
            public string ReceiptNumber { get; set; } = null!;
            public decimal PaymentAmount { get; set; }
            public string? FirstName { get; set; }
            public string? MiddleName { get; set; }
            public string? LastName { get; set; }
            public string? AdmissionNumber { get; set; }
        }

        private IQueryable<Joined> Rows(string schoolId) =>
            from r in _db.FeeRefunds.AsNoTracking()
            join p in _db.FeePayments.AsNoTracking() on new { r.SchoolId, r.PaymentId } equals new { p.SchoolId, p.PaymentId }
            join s in _db.Students.AsNoTracking() on new { r.SchoolId, r.StudentId } equals new { s.SchoolId, s.StudentId } into students
            from s in students.DefaultIfEmpty()
            where r.SchoolId == schoolId
            select new Joined { Refund = r, ReceiptNumber = p.ReceiptNumber, PaymentAmount = p.Amount, FirstName = s.FirstName, MiddleName = s.MiddleName, LastName = s.LastName, AdmissionNumber = s.AdmissionNumber };

        private static RefundRow ToRow(Joined j) =>
            new(j.Refund, j.ReceiptNumber, j.PaymentAmount, j.FirstName == null ? null : string.Join(' ', new[] { j.FirstName, j.MiddleName, j.LastName }.Where(x => !string.IsNullOrWhiteSpace(x))), j.AdmissionNumber);

        public async Task<(List<RefundRow> Items, int Count, decimal ActiveTotal)> ListAsync(string schoolId, RefundFilter f, int skip, int take, CancellationToken ct)
        {
            var q = Rows(schoolId);
            if (f.From is { } from) q = q.Where(x => x.Refund.RefundDate >= from);
            if (f.To is { } to) q = q.Where(x => x.Refund.RefundDate <= to);
            if (f.StudentId is { } student) q = q.Where(x => x.Refund.StudentId == student);
            if (f.PaymentId is { } payment) q = q.Where(x => x.Refund.PaymentId == payment);
            if (f.Status is { } status) q = q.Where(x => x.Refund.Status == status);
            if (f.Search is { } search)
            {
                var like = "%" + search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                q = q.Where(x => EF.Functions.ILike(x.Refund.VoucherNumber, like) || EF.Functions.ILike(x.ReceiptNumber, like) || EF.Functions.ILike(x.Refund.Reason, like)
                    || (x.FirstName != null && EF.Functions.ILike(x.FirstName, like)) || (x.LastName != null && EF.Functions.ILike(x.LastName, like))
                    || (x.AdmissionNumber != null && EF.Functions.ILike(x.AdmissionNumber, like)));
            }
            var count = await q.CountAsync(ct);
            var total = await q.Where(x => x.Refund.Status == "Active").SumAsync(x => (decimal?)x.Refund.Amount, ct) ?? 0;
            var items = await q.OrderByDescending(x => x.Refund.RefundDate).ThenByDescending(x => x.Refund.RefundId).Skip(skip).Take(take).ToListAsync(ct);
            return (items.Select(ToRow).ToList(), count, total);
        }

        public async Task<RefundRow?> GetRowAsync(string schoolId, long refundId, CancellationToken ct)
        {
            var row = await Rows(schoolId).Where(x => x.Refund.RefundId == refundId).FirstOrDefaultAsync(ct);
            return row == null ? null : ToRow(row);
        }

        public async Task<List<PaymentRefundTotal>> GetActiveTotalsAsync(string schoolId, IReadOnlyCollection<long> paymentIds, CancellationToken ct) =>
            await _db.FeeRefunds.AsNoTracking().Where(r => r.SchoolId == schoolId && r.Status == "Active" && paymentIds.Contains(r.PaymentId))
                .GroupBy(r => r.PaymentId).Select(g => new PaymentRefundTotal(g.Key, g.Sum(r => r.Amount))).ToListAsync(ct);

        public Task<bool> StudentExistsAsync(string schoolId, string studentId, CancellationToken ct) =>
            _db.Students.AsNoTracking().AnyAsync(s => s.SchoolId == schoolId && s.StudentId == studentId, ct);

        public Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct) =>
            _db.Users.AsNoTracking().Where(u => userIds.Contains(u.UserId)).ToDictionaryAsync(u => u.UserId, u => u.DisplayName ?? u.OrgUserId ?? "", ct);

        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
    }
}
