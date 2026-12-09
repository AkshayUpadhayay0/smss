using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class StudentFeeBillingRepository : IStudentFeeBillingRepository
    {
        private readonly dbContext _db;
        public StudentFeeBillingRepository(dbContext db) => _db = db;

        public Task<List<LutFeeFrequency>> GetFrequenciesAsync(CancellationToken ct) =>
            _db.FeeFrequencies.AsNoTracking().OrderBy(f => f.FrequencyId).ToListAsync(ct);

        public Task<TbAcademicYears?> GetAcademicYearAsync(string schoolId, long academicYearId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().Where(y => y.SchoolId == schoolId && y.AcademicYearId == academicYearId).FirstOrDefaultAsync(ct);

        public async Task<List<SourceLineRow>> GetSourceLinesAsync(long feeStructureId, CancellationToken ct)
        {
            var rows = await (
                from d in _db.FeeStructureDetails.AsNoTracking()
                join t in _db.FeeTypes.AsNoTracking() on d.FeeTypeId equals t.FeeTypeId
                join f in _db.FeeFrequencies.AsNoTracking() on d.FrequencyId equals f.FrequencyId
                where d.FeeStructureId == feeStructureId
                orderby t.FeeTypeName
                select new { d.FeeTypeId, t.FeeTypeName, t.FeeTypeCode, t.IsOptional, d.Amount, d.FrequencyId, f.FrequencyName, f.FrequencyCode, d.DueDay, d.EffectiveFrom, t.SystemKey }).ToListAsync(ct);

            return rows.Select(r => new SourceLineRow
            {
                FeeTypeId = r.FeeTypeId, FeeTypeName = r.FeeTypeName, FeeTypeCode = r.FeeTypeCode, IsOptional = r.IsOptional, Amount = r.Amount,
                FrequencyId = r.FrequencyId, FrequencyName = r.FrequencyName, FrequencyCode = r.FrequencyCode, DueDay = r.DueDay, EffectiveFrom = r.EffectiveFrom,
                IsSystemTransport = r.SystemKey == FeeTypeSystemKeys.Transport
            }).ToList();
        }

        public async Task<TransportBillingInfo?> GetTransportBillingAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct)
        {
            var row = await (from t in _db.StudentTransports.AsNoTracking()
                             where t.SchoolId == schoolId && t.StudentId == studentId && t.AcademicYearId == academicYearId
                             join a in _db.TransportAreas.AsNoTracking() on new { t.SchoolId, t.AreaId } equals new { a.SchoolId, a.AreaId }
                             select new { Row = t, a.AreaName }).FirstOrDefaultAsync(ct);
            if (row == null) return null;
            var type = await _db.FeeTypes.AsNoTracking().Where(x => x.SchoolId == schoolId && x.SystemKey == FeeTypeSystemKeys.Transport).FirstOrDefaultAsync(ct);
            if (type == null) return null;
            var activeId = await _db.LutStatus.AsNoTracking().Where(s => s.Sname == "Active" && s.Stype == "general status").Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);
            var setting = await _db.TransportBillingSettings.AsNoTracking().FirstOrDefaultAsync(x => x.SchoolId == schoolId, ct);
            var freq = setting != null
                ? await _db.FeeFrequencies.AsNoTracking().FirstAsync(f => f.FrequencyId == setting.FrequencyId, ct)
                : await _db.FeeFrequencies.AsNoTracking().FirstAsync(f => f.FrequencyCode == "MONTHLY", ct);
            return new TransportBillingInfo
            {
                Assignment = row.Row, AssignmentIsActive = activeId != null && row.Row.StatusId == activeId.Value, AreaName = row.AreaName,
                FeeTypeId = type.FeeTypeId, FeeTypeName = type.FeeTypeName, FeeTypeCode = type.FeeTypeCode,
                FrequencyId = freq.FrequencyId, FrequencyName = freq.FrequencyName, FrequencyCode = freq.FrequencyCode,
                DueDay = setting?.DueDay ?? TransportBillingDefaults.DueDay, Plan = setting?.InstallmentPlan ?? TransportBillingDefaults.Plan
            };
        }

        public Task<TbFeeStructures?> FindActiveStructureAsync(string schoolId, long classId, long academicYearId, CancellationToken ct) =>
            _db.FeeStructures.AsNoTracking()
                .Where(f => f.SchoolId == schoolId && f.ClassId == classId && f.AcademicYearId == academicYearId && f.IsActive)
                .FirstOrDefaultAsync(ct);

        public Task<List<TbStudentFeeItem>> GetItemsAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct) =>
            _db.StudentFeeItems.Include(i => i.Dues)
                .Where(i => i.SchoolId == schoolId && i.StudentId == studentId && i.AcademicYearId == academicYearId)
                .OrderBy(i => i.StudentFeeItemId)
                .ToListAsync(ct);

        public Task<TbStudentFeeItem?> GetItemAsync(string schoolId, string studentId, long itemId, CancellationToken ct) =>
            _db.StudentFeeItems.Include(i => i.Dues)
                .Where(i => i.SchoolId == schoolId && i.StudentId == studentId && i.StudentFeeItemId == itemId)
                .FirstOrDefaultAsync(ct);

        public Task<List<TbStudentFeeItem>> GetItemsForStructureLineAsync(string schoolId, long feeStructureId, long feeTypeId, CancellationToken ct) =>
            (from i in _db.StudentFeeItems.Include(x => x.Dues)
             join a in _db.StudentFeeStructures on new { i.StudentId, i.AcademicYearId } equals new { a.StudentId, a.AcademicYearId }
             where i.SchoolId == schoolId && a.SchoolId == schoolId && a.FeeStructureId == feeStructureId && i.FeeTypeId == feeTypeId
             select i).ToListAsync(ct);

        public async Task<List<(string StudentId, long AcademicYearId)>> GetAssignedStudentsAsync(string schoolId, long feeStructureId, CancellationToken ct)
        {
            var rows = await _db.StudentFeeStructures.AsNoTracking()
                .Where(a => a.SchoolId == schoolId && a.FeeStructureId == feeStructureId)
                .Select(a => new { a.StudentId, a.AcademicYearId })
                .ToListAsync(ct);
            return rows.Select(r => (r.StudentId, r.AcademicYearId)).ToList();
        }

        public Task<Dictionary<long, string>> GetFeeTypeNamesAsync(string schoolId, CancellationToken ct) =>
            _db.FeeTypes.AsNoTracking().Where(t => t.SchoolId == schoolId).ToDictionaryAsync(t => t.FeeTypeId, t => t.FeeTypeName, ct);

        public async Task<DateOnly?> GetEnrollmentStartAsync(string schoolId, string studentId, long academicYearId, CancellationToken ct)
        {
            var date = await _db.StudentEnrollments.AsNoTracking()
                .Where(e => e.SchoolId == schoolId && e.StudentId == studentId && e.AcademicYearId == academicYearId)
                .Select(e => (DateTime?)e.EnrollmentDate)
                .FirstOrDefaultAsync(ct);
            return date == null ? null : DateOnly.FromDateTime(date.Value);
        }

        public async Task<Dictionary<string, DateOnly>> GetEnrollmentStartsAsync(string schoolId, long academicYearId, IReadOnlyCollection<string> studentIds, CancellationToken ct)
        {
            var ids = studentIds.ToArray();
            var rows = await _db.StudentEnrollments.AsNoTracking()
                .Where(e => e.SchoolId == schoolId && e.AcademicYearId == academicYearId && ids.Contains(e.StudentId))
                .Select(e => new { e.StudentId, e.EnrollmentDate }).ToListAsync(ct);
            return rows.GroupBy(r => r.StudentId).ToDictionary(g => g.Key, g => DateOnly.FromDateTime(g.Min(r => r.EnrollmentDate)));
        }

        public async Task<Dictionary<string, string>> GetStudentNamesAsync(string schoolId, IReadOnlyCollection<string> studentIds, CancellationToken ct)
        {
            var ids = studentIds.ToArray();
            var rows = await _db.Students.AsNoTracking().Where(s => s.SchoolId == schoolId && ids.Contains(s.StudentId))
                .Select(s => new { s.StudentId, s.FirstName, s.MiddleName, s.LastName }).ToListAsync(ct);
            return rows.ToDictionary(r => r.StudentId, r => string.Join(' ', new[] { r.FirstName, r.MiddleName, r.LastName }.Where(p => !string.IsNullOrWhiteSpace(p))));
        }

        public Task<List<TbStudentFeeDue>> GetDuesForStructureLineAsync(string schoolId, long feeStructureId, long feeTypeId, CancellationToken ct) =>
            (from d in _db.StudentFeeDues
             join i in _db.StudentFeeItems on d.StudentFeeItemId equals i.StudentFeeItemId
             join a in _db.StudentFeeStructures on new { i.StudentId, i.AcademicYearId } equals new { a.StudentId, a.AcademicYearId }
             where d.SchoolId == schoolId && a.SchoolId == schoolId && a.FeeStructureId == feeStructureId && i.FeeTypeId == feeTypeId
             select d).ToListAsync(ct);

        public async Task LockStructureSavesAsync(string schoolId, CancellationToken ct)
        {
            var key = "feestruct:" + schoolId;
            await _db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
        }

        public Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> BeginTransactionAsync(CancellationToken ct) => _db.Database.BeginTransactionAsync(ct);

        public async Task AddItemAsync(TbStudentFeeItem item, CancellationToken ct) => await _db.StudentFeeItems.AddAsync(item, ct);
        public void RemoveItem(TbStudentFeeItem item) => _db.StudentFeeItems.Remove(item);
        public void RemoveDues(IEnumerable<TbStudentFeeDue> dues) => _db.StudentFeeDues.RemoveRange(dues);
        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
    }
}
