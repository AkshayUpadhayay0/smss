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

        public Task<bool> SchoolExistsAsync(string schoolId, CancellationToken ct) => _db.Schools.AsNoTracking().AnyAsync(s => s.SchoolId == schoolId, ct);

        public async Task UnlockAsync(string schoolId, long featureId, DateOnly? enabledUntil, long userId, CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            var row = await _db.SchoolFeatures.FirstOrDefaultAsync(g => g.SchoolId == schoolId && g.FeatureId == featureId, ct);
            if (row == null) _db.SchoolFeatures.Add(row = new TbSchoolFeature { SchoolId = schoolId, FeatureId = featureId, CreatedAt = now });
            row.EnabledUntil = enabledUntil;
            row.UpdatedBy = userId;
            row.UpdatedAt = now;
            _db.SchoolFeatureAudit.Add(new TbSchoolFeatureAudit { SchoolId = schoolId, FeatureId = featureId, Action = "UNLOCK", EnabledUntil = enabledUntil, ChangedBy = userId, ChangedAt = now });
            await _db.SaveChangesAsync(ct);
        }

        public async Task<bool> LockAsync(string schoolId, long featureId, long userId, CancellationToken ct)
        {
            var row = await _db.SchoolFeatures.FirstOrDefaultAsync(g => g.SchoolId == schoolId && g.FeatureId == featureId, ct);
            if (row == null) return false;
            _db.SchoolFeatures.Remove(row);
            _db.SchoolFeatureAudit.Add(new TbSchoolFeatureAudit { SchoolId = schoolId, FeatureId = featureId, Action = "LOCK", ChangedBy = userId, ChangedAt = DateTime.UtcNow });
            await _db.SaveChangesAsync(ct);
            return true;
        }
    }
}
