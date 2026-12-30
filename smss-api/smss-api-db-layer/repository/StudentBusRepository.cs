using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class StudentBusRepository : IStudentBusRepository
    {
        private readonly dbContext _db;
        public StudentBusRepository(dbContext db) => _db = db;

        public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) =>
            _db.LutStatus.AsNoTracking().Where(s => s.Sname == "Active" && s.Stype == "general status").Select(s => (int?)s.Sid).FirstOrDefaultAsync(ct);

        public Task<TransportYearRef?> GetCurrentYearAsync(string schoolId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().Where(y => y.SchoolId == schoolId && y.IsCurrent).OrderByDescending(y => y.StartDate)
                .Select(y => new TransportYearRef(y.AcademicYearId, y.YearName, y.IsCurrent, y.ClosedAt != null, y.StartDate, y.EndDate)).FirstOrDefaultAsync(ct);

        public Task<List<BusVehicleRef>> ListActiveVehiclesAsync(string schoolId, int activeStatusId, CancellationToken ct) =>
            _db.Vehicles.AsNoTracking().Where(v => v.SchoolId == schoolId && v.StatusId == activeStatusId).OrderBy(v => v.VehicleLabel)
                .Select(v => new BusVehicleRef(v.VehicleId, v.VehicleLabel, v.RegistrationNumber)).ToListAsync(ct);

        public async Task<Dictionary<long, List<long>>> GetAreaVehiclesAsync(string schoolId, int activeStatusId, CancellationToken ct)
        {
            var pairs = await (from l in _db.DriverAreas.AsNoTracking()
                               where l.SchoolId == schoolId
                               join d in _db.Drivers.AsNoTracking() on new { l.SchoolId, l.DriverId } equals new { d.SchoolId, d.DriverId }
                               join v in _db.Vehicles.AsNoTracking() on new { d.SchoolId, Id = d.VehicleId } equals new { v.SchoolId, Id = (long?)v.VehicleId }
                               where d.StatusId == activeStatusId && v.StatusId == activeStatusId
                               select new { l.AreaId, v.VehicleId }).Distinct().ToListAsync(ct);
            return pairs.GroupBy(p => p.AreaId).ToDictionary(g => g.Key, g => g.Select(p => p.VehicleId).OrderBy(x => x).ToList());
        }

        public async Task<List<BusAssignmentRow>> ListAssignmentsAsync(string schoolId, long academicYearId, int activeStatusId, CancellationToken ct)
        {
            var rows = await (from t in _db.StudentTransports.AsNoTracking()
                              where t.SchoolId == schoolId && t.AcademicYearId == academicYearId && t.StatusId == activeStatusId
                              join a in _db.TransportAreas.AsNoTracking() on new { t.SchoolId, t.AreaId } equals new { a.SchoolId, a.AreaId }
                              join s in _db.Students.AsNoTracking() on new { t.SchoolId, t.StudentId } equals new { s.SchoolId, s.StudentId }
                              orderby a.AreaName, s.FirstName, s.LastName, t.StudentId
                              select new { t.StudentTransportId, t.StudentId, s.FirstName, s.MiddleName, s.LastName, t.AreaId, a.AreaName, t.StartDate }).ToListAsync(ct);
            var ids = rows.Select(r => r.StudentTransportId).ToList();
            var history = (await _db.StudentTransportVehicles.AsNoTracking().Where(h => h.SchoolId == schoolId && ids.Contains(h.StudentTransportId)).OrderBy(h => h.FromDate).ToListAsync(ct))
                .ToLookup(h => h.StudentTransportId);
            return rows.Select(r => new BusAssignmentRow(r.StudentTransportId, r.StudentId, string.Join(' ', new[] { r.FirstName, r.MiddleName, r.LastName }.Where(p => !string.IsNullOrWhiteSpace(p))),
                r.AreaId, r.AreaName, r.StartDate, history[r.StudentTransportId].ToList())).ToList();
        }

        public async Task SetBusAsync(string schoolId, IReadOnlyList<(long StudentTransportId, DateOnly From)> changes, long vehicleId, long userId, CancellationToken ct)
        {
            await using var tx = await _db.Database.BeginTransactionAsync(ct);
            var now = DateTime.UtcNow;
            foreach (var (id, from) in changes)
            {
                await _db.StudentTransportVehicles.Where(h => h.SchoolId == schoolId && h.StudentTransportId == id && h.FromDate >= from).ExecuteDeleteAsync(ct);
                _db.StudentTransportVehicles.Add(new TbStudentTransportVehicle { SchoolId = schoolId, StudentTransportId = id, VehicleId = vehicleId, FromDate = from, CreatedBy = userId, CreatedAt = now });
            }
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
    }
}
