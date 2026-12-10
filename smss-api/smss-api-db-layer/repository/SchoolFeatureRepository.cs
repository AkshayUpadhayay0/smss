using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class SchoolFeatureRepository : ISchoolFeatureRepository
    {
        private readonly dbContext _db;
        public SchoolFeatureRepository(dbContext db) => _db = db;

        public async Task<List<SchoolFeatureRow>> GetAsync(string schoolId, CancellationToken ct)
        {
            var rows = await (from f in _db.Features.AsNoTracking()
                              from g in _db.SchoolFeatures.AsNoTracking().Where(g => g.SchoolId == schoolId && g.FeatureId == f.FeatureId).DefaultIfEmpty()
                              orderby f.DisplayOrder
                              select new { f, g }).ToListAsync(ct);
            return rows.Select(r => new SchoolFeatureRow(r.f, r.g)).ToList();
        }

        public async Task<SchoolFeatureRow?> GetOneAsync(string schoolId, string featureCode, CancellationToken ct)
        {
            var row = await (from f in _db.Features.AsNoTracking().Where(f => f.FeatureCode == featureCode)
                             from g in _db.SchoolFeatures.AsNoTracking().Where(g => g.SchoolId == schoolId && g.FeatureId == f.FeatureId).DefaultIfEmpty()
                             select new { f, g }).FirstOrDefaultAsync(ct);
            return row == null ? null : new SchoolFeatureRow(row.f, row.g);
        }

        public Task<bool> SchoolExistsAsync(string schoolId, CancellationToken ct) => _db.Schools.AsNoTracking().AnyAsync(s => s.SchoolId == schoolId, ct);

        public async Task ApplyAsync(string schoolId, IReadOnlyList<FeatureChange> changes, long userId, CancellationToken ct)
        {
            if (changes.Count == 0) return;
            var now = DateTime.UtcNow;
            var rows = await _db.SchoolFeatures.Where(g => g.SchoolId == schoolId).ToDictionaryAsync(g => g.FeatureId, ct);
            foreach (var change in changes)
            {
                rows.TryGetValue(change.FeatureId, out var row);
                if (change.IsEnabled is not { } enabled)
                {
                    if (row != null) _db.SchoolFeatures.Remove(row);
                }
                else
                {
                    if (row == null) _db.SchoolFeatures.Add(row = new TbSchoolFeature { SchoolId = schoolId, FeatureId = change.FeatureId, CreatedAt = now });
                    row.IsEnabled = enabled;
                    row.EnabledUntil = change.EnabledUntil;
                    row.UpdatedBy = userId;
                    row.UpdatedAt = now;
                }
                var action = change.IsEnabled switch { true => "UNLOCK", false => "LOCK", null => "RESET" };
                _db.SchoolFeatureAudit.Add(new TbSchoolFeatureAudit { SchoolId = schoolId, FeatureId = change.FeatureId, Action = action, EnabledUntil = change.EnabledUntil, ChangedBy = userId, ChangedAt = now });
            }
            await _db.SaveChangesAsync(ct);
        }
    }
}
