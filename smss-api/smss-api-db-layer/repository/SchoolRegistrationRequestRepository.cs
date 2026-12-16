using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using S = smss_api_db_layer.entity.RegistrationRequestStatuses;

namespace smss_api_db_layer.repository
{
    // Every change is ONE conditional statement (ExecuteUpdate / ExecuteDelete): two requests can never both win, and nothing is left tracked in the
    // context that the school registration (same request, same context) could save by accident.
    public class SchoolRegistrationRequestRepository : ISchoolRegistrationRequestRepository
    {
        private readonly dbContext _db;
        public SchoolRegistrationRequestRepository(dbContext db) => _db = db;

        private IQueryable<TbSchoolRegistrationRequest> All => _db.SchoolRegistrationRequests;
        private IQueryable<TbSchoolRegistrationRequest> One(long id) => All.Where(r => r.RequestId == id);

        public async Task AddAsync(TbSchoolRegistrationRequest request, CancellationToken ct)
        {
            _db.SchoolRegistrationRequests.Add(request);
            await _db.SaveChangesAsync(ct);
            _db.Entry(request).State = EntityState.Detached;
        }

        public Task DeleteAsync(long requestId, CancellationToken ct) => One(requestId).ExecuteDeleteAsync(ct);

        public Task<int> DeleteUnverifiedBeforeAsync(DateTime cutoffUtc, CancellationToken ct) =>
            All.Where(r => r.Status == S.AwaitingCode && r.CreatedAt < cutoffUtc).ExecuteDeleteAsync(ct);

        public Task<int> DeleteRejectedBeforeAsync(DateTime cutoffUtc, CancellationToken ct) =>
            All.Where(r => r.Status == S.Rejected && r.DecidedAt < cutoffUtc).ExecuteDeleteAsync(ct);

        public Task<int> CodeSendsForEmailSinceAsync(string email, DateTime sinceUtc, CancellationToken ct) =>
            All.Where(r => r.ContactEmail == email && r.LastCodeSentAt >= sinceUtc).SumAsync(r => r.CodeSends, ct);

        public Task<int> CodeSendsSinceAsync(DateTime sinceUtc, CancellationToken ct) =>
            All.Where(r => r.LastCodeSentAt >= sinceUtc).SumAsync(r => r.CodeSends, ct);

        public Task<TbSchoolRegistrationRequest?> FindByTokenHashAsync(string tokenHash, CancellationToken ct) =>
            All.AsNoTracking().FirstOrDefaultAsync(r => r.RequestTokenHash == tokenHash, ct);

        public async Task<bool> TryCountAttemptAsync(long requestId, int maxAttempts, CancellationToken ct) =>
            await One(requestId).Where(r => r.Status == S.AwaitingCode && r.CodeAttempts < maxAttempts)
                .ExecuteUpdateAsync(u => u.SetProperty(r => r.CodeAttempts, r => r.CodeAttempts + 1), ct) == 1;

        public async Task<bool> TryReplaceCodeAsync(long requestId, string codeHash, DateTime expiresUtc, DateTime nowUtc, DateTime lastSendBeforeUtc, int maxSends, CancellationToken ct) =>
            await One(requestId).Where(r => r.Status == S.AwaitingCode && r.CodeSends < maxSends && (r.LastCodeSentAt == null || r.LastCodeSentAt <= lastSendBeforeUtc))
                .ExecuteUpdateAsync(u => u
                    .SetProperty(r => r.CodeHash, codeHash)
                    .SetProperty(r => r.CodeExpiresAt, expiresUtc)
                    .SetProperty(r => r.CodeAttempts, 0)
                    .SetProperty(r => r.CodeSends, r => r.CodeSends + 1)
                    .SetProperty(r => r.LastCodeSentAt, nowUtc)
                    .SetProperty(r => r.UpdatedAt, nowUtc), ct) == 1;

        public async Task<bool> TryMarkVerifiedAsync(long requestId, DateTime nowUtc, CancellationToken ct) =>
            await One(requestId).Where(r => r.Status == S.AwaitingCode)
                .ExecuteUpdateAsync(u => u
                    .SetProperty(r => r.Status, S.Pending)
                    .SetProperty(r => r.EmailVerifiedAt, nowUtc)
                    .SetProperty(r => r.CodeHash, (string?)null)
                    .SetProperty(r => r.CodeExpiresAt, (DateTime?)null)
                    .SetProperty(r => r.UpdatedAt, nowUtc), ct) == 1;

        public Task<bool> SchoolCodeRegisteredAsync(string schoolCode, CancellationToken ct) =>
            _db.Schools.AsNoTracking().AnyAsync(s => s.SchoolCode == schoolCode, ct);

        public Task<bool> EmailHasWaitingRequestAsync(string email, long exceptRequestId, CancellationToken ct) =>
            All.AnyAsync(r => r.ContactEmail == email && r.RequestId != exceptRequestId && (r.Status == S.Pending || r.Status == S.Approving), ct);

        private IQueryable<RegistrationRequestRow> Rows(IQueryable<TbSchoolRegistrationRequest> source) =>
            source.AsNoTracking().Select(r => new RegistrationRequestRow(
                r,
                _db.Schools.Any(s => s.SchoolCode == r.SchoolCode),
                All.Any(o => o.RequestId != r.RequestId && o.SchoolCode == r.SchoolCode && (o.Status == S.Pending || o.Status == S.Approving)),
                _db.Schools.Any(s => s.Email != null && s.Email.ToLower() == r.ContactEmail) || _db.SchoolContacts.Any(c => c.Email != null && c.Email.ToLower() == r.ContactEmail),
                _db.Schools.Any(s => s.MobileNumber == r.ContactMobile) || _db.SchoolContacts.Any(c => c.MobileNumber == r.ContactMobile),
                _db.Users.Where(u => u.UserId == r.DecidedByUserId).Select(u => u.DisplayName ?? u.OrgUserId).FirstOrDefault()));

        public async Task<(List<RegistrationRequestRow> Rows, int Total)> ListAsync(string? status, string? search, int page, int pageSize, CancellationToken ct)
        {
            var q = All.Where(r => r.Status != S.AwaitingCode);
            if (status == S.Pending) q = q.Where(r => r.Status == S.Pending || r.Status == S.Approving);
            else if (status != null) q = q.Where(r => r.Status == status);
            if (!string.IsNullOrEmpty(search))
            {
                // Case-insensitive contains; LIKE wildcards typed by the user are escaped so they match literally
                var like = "%" + search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                q = q.Where(r => EF.Functions.ILike(r.SchoolName, like, "\\") || EF.Functions.ILike(r.SchoolCode, like, "\\")
                    || EF.Functions.ILike(r.ContactName, like, "\\") || EF.Functions.ILike(r.ContactEmail, like, "\\"));
            }
            var total = await q.CountAsync(ct);
            var rows = await Rows(q.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.RequestId).Skip((page - 1) * pageSize).Take(pageSize)).ToListAsync(ct);
            return (rows.OrderByDescending(x => x.Request.CreatedAt).ThenByDescending(x => x.Request.RequestId).ToList(), total);
        }

        public Task<RegistrationRequestRow?> GetAsync(long requestId, CancellationToken ct) =>
            Rows(One(requestId).Where(r => r.Status != S.AwaitingCode)).FirstOrDefaultAsync(ct);

        public Task<int> CountWaitingAsync(CancellationToken ct) => All.CountAsync(r => r.Status == S.Pending || r.Status == S.Approving, ct);

        public async Task<bool> TryClaimAsync(long requestId, DateTime nowUtc, DateTime staleBeforeUtc, CancellationToken ct) =>
            await One(requestId).Where(r => r.Status == S.Pending || (r.Status == S.Approving && r.UpdatedAt < staleBeforeUtc))
                .ExecuteUpdateAsync(u => u.SetProperty(r => r.Status, S.Approving).SetProperty(r => r.UpdatedAt, nowUtc), ct) == 1;

        public Task ReleaseClaimAsync(long requestId, DateTime nowUtc, CancellationToken ct) =>
            One(requestId).Where(r => r.Status == S.Approving)
                .ExecuteUpdateAsync(u => u.SetProperty(r => r.Status, S.Pending).SetProperty(r => r.UpdatedAt, nowUtc), ct);

        public Task MarkApprovedAsync(long requestId, string schoolId, long? userId, DateTime nowUtc, CancellationToken ct) =>
            One(requestId).Where(r => r.Status == S.Approving)
                .ExecuteUpdateAsync(u => u
                    .SetProperty(r => r.Status, S.Approved)
                    .SetProperty(r => r.CreatedSchoolId, schoolId)
                    .SetProperty(r => r.DecidedByUserId, userId)
                    .SetProperty(r => r.DecidedAt, nowUtc)
                    .SetProperty(r => r.UpdatedAt, nowUtc), ct);

        public async Task<bool> TryRejectAsync(long requestId, string? reason, long userId, DateTime nowUtc, DateTime staleBeforeUtc, CancellationToken ct) =>
            await One(requestId).Where(r => r.Status == S.Pending || (r.Status == S.Approving && r.UpdatedAt < staleBeforeUtc))
                .ExecuteUpdateAsync(u => u
                    .SetProperty(r => r.Status, S.Rejected)
                    .SetProperty(r => r.RejectReason, reason)
                    .SetProperty(r => r.DecidedByUserId, userId)
                    .SetProperty(r => r.DecidedAt, nowUtc)
                    .SetProperty(r => r.UpdatedAt, nowUtc), ct) == 1;

        public Task<string?> FindSchoolByCodeAndContactAsync(string schoolCode, string email, CancellationToken ct) =>
            _db.Schools.AsNoTracking()
                .Where(s => s.SchoolCode == schoolCode && s.Contacts.Any(c => c.Email != null && c.Email.ToLower() == email))
                .Select(s => (string?)s.SchoolId)
                .FirstOrDefaultAsync(ct);
    }
}
