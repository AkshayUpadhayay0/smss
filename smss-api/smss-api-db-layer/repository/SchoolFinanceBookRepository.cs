using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class SchoolFinanceBookRepository : ISchoolFinanceBookRepository
    {
        private readonly dbContext _db;
        public SchoolFinanceBookRepository(dbContext db) => _db = db;

        public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct) => _db.Database.BeginTransactionAsync(ct);
        public Task LockFinanceAsync(string schoolId, CancellationToken ct) => _db.LockSchoolFinanceAsync(schoolId, ct);

        public Task<List<TbFinanceCategory>> GetCategoriesAsync(string schoolId, string kind, CancellationToken ct) =>
            _db.FinanceCategories.AsNoTracking().Where(c => c.SchoolId == schoolId && c.Kind == kind).OrderBy(c => c.CategoryName).ToListAsync(ct);

        public Task<TbFinanceCategory?> GetCategoryAsync(string schoolId, long categoryId, CancellationToken ct) =>
            _db.FinanceCategories.FirstOrDefaultAsync(c => c.SchoolId == schoolId && c.CategoryId == categoryId, ct);

        public Task<bool> CategoryNameExistsAsync(string schoolId, string kind, string name, long? exceptId, CancellationToken ct) =>
            _db.FinanceCategories.AnyAsync(c => c.SchoolId == schoolId && c.Kind == kind && c.CategoryName.ToLower() == name.ToLower() && (exceptId == null || c.CategoryId != exceptId), ct);

        public Task AddCategoriesAsync(IEnumerable<TbFinanceCategory> categories, CancellationToken ct) => _db.FinanceCategories.AddRangeAsync(categories, ct);

        public Task<TEntry?> GetEntryAsync<TEntry>(string schoolId, long entryId, CancellationToken ct) where TEntry : TbFinanceEntry =>
            _db.Set<TEntry>().FirstOrDefaultAsync(e => e.SchoolId == schoolId && e.EntryId == entryId, ct);

        public Task<TEntry?> GetEntryByRequestAsync<TEntry>(string schoolId, Guid requestId, CancellationToken ct) where TEntry : TbFinanceEntry =>
            _db.Set<TEntry>().AsNoTracking().FirstOrDefaultAsync(e => e.SchoolId == schoolId && e.RequestId == requestId, ct);

        public async Task<(List<TEntry> Items, int Count, decimal ActiveTotal)> GetEntriesAsync<TEntry>(string schoolId, FinanceEntryFilter f, int skip, int take, CancellationToken ct) where TEntry : TbFinanceEntry
        {
            var q = _db.Set<TEntry>().AsNoTracking().Where(e => e.SchoolId == schoolId);
            if (f.From is { } from) q = q.Where(e => e.EntryDate >= from);
            if (f.To is { } to) q = q.Where(e => e.EntryDate <= to);
            if (f.CategoryId is { } category) q = q.Where(e => e.CategoryId == category);
            if (f.PaymentMode is { } mode) q = q.Where(e => e.PaymentMode == mode);
            if (f.Status is { } status) q = q.Where(e => e.Status == status);
            if (f.Search is { } search)
            {
                var like = "%" + search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                q = q.Where(e => EF.Functions.ILike(e.Description, like) || EF.Functions.ILike(e.VoucherNumber, like)
                    || (e.Party != null && EF.Functions.ILike(e.Party, like)) || (e.Reference != null && EF.Functions.ILike(e.Reference, like)));
            }
            var count = await q.CountAsync(ct);
            var total = await q.Where(e => e.Status == "Active").SumAsync(e => (decimal?)e.Amount, ct) ?? 0;
            var items = await q.OrderByDescending(e => e.EntryDate).ThenByDescending(e => e.EntryId).Skip(skip).Take(take).ToListAsync(ct);
            return (items, count, total);
        }

        public async Task<int> GetMaxVoucherSequenceAsync<TEntry>(string schoolId, string prefix, CancellationToken ct) where TEntry : TbFinanceEntry
        {
            var last = await _db.Set<TEntry>().AsNoTracking()
                .Where(e => e.SchoolId == schoolId && e.VoucherNumber.StartsWith(prefix))
                .OrderByDescending(e => e.VoucherNumber.Length).ThenByDescending(e => e.VoucherNumber)
                .Select(e => e.VoucherNumber).FirstOrDefaultAsync(ct);
            return last != null && int.TryParse(last[prefix.Length..], out var n) ? n : 0;
        }

        public async Task AddEntryAsync<TEntry>(TEntry entry, CancellationToken ct) where TEntry : TbFinanceEntry => await _db.Set<TEntry>().AddAsync(entry, ct);

        public Task<List<TbFinanceAttachment>> GetAttachmentsAsync(string schoolId, IReadOnlyCollection<long> expenseIds, CancellationToken ct) =>
            _db.FinanceAttachments.AsNoTracking().Where(a => a.SchoolId == schoolId && expenseIds.Contains(a.ExpenseId) && a.RemovedAt == null)
                .OrderBy(a => a.AttachmentId).ToListAsync(ct);

        public Task<TbFinanceAttachment?> GetAttachmentAsync(string schoolId, long expenseId, long attachmentId, CancellationToken ct) =>
            _db.FinanceAttachments.FirstOrDefaultAsync(a => a.SchoolId == schoolId && a.ExpenseId == expenseId && a.AttachmentId == attachmentId && a.RemovedAt == null, ct);

        public async Task AddAttachmentAsync(TbFinanceAttachment attachment, CancellationToken ct) => await _db.FinanceAttachments.AddAsync(attachment, ct);

        public Task<List<FinanceVehicleRef>> GetVehiclesAsync(string schoolId, CancellationToken ct) =>
            _db.Vehicles.AsNoTracking().Where(v => v.SchoolId == schoolId).OrderBy(v => v.VehicleLabel).ThenBy(v => v.VehicleId)
                .Select(v => new FinanceVehicleRef(v.VehicleId, v.VehicleLabel, v.RegistrationNumber,
                    _db.LutStatus.Any(s => s.Sid == v.StatusId && s.Sname == "Active")))
                .ToListAsync(ct);

        public Task<string?> GetSchoolCodeAsync(string schoolId, CancellationToken ct) =>
            _db.Schools.AsNoTracking().Where(s => s.SchoolId == schoolId).Select(s => (string?)s.SchoolCode).FirstOrDefaultAsync(ct);

        public Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct) =>
            _db.Users.AsNoTracking().Where(u => userIds.Contains(u.UserId))
                .ToDictionaryAsync(u => u.UserId, u => u.DisplayName ?? u.OrgUserId ?? "", ct);

        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
    }
}
