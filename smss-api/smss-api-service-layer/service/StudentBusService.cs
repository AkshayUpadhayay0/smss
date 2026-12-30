using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Which bus each transport student uses (current year). A student who has no bus yet gets it from the day their transport started (so earlier months
    /// count too); a CHANGE of bus applies from today, so earlier months stay with the old bus. No fee, due or assignment is touched.
    /// </summary>
    public class StudentBusService : TransportServiceBase, IStudentBusService
    {
        public const int MaxStudentsPerSave = 500;
        private readonly IStudentBusRepository _repo;

        public StudentBusService(IStudentBusRepository repo, ILogger<StudentBusService> logger) : base(logger) => _repo = repo;

        public async Task<ApiResponse<StudentBusListDto>> ListAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentBusListDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var active = await _repo.GetActiveStatusIdAsync(ct);
                if (active == null) return ConfigError<StudentBusListDto>("Status 'Active' (general status) is missing in lut_status");
                var year = await _repo.GetCurrentYearAsync(schoolId, ct);
                if (year == null) return Result<StudentBusListDto>(409, "No current academic year is set. Set one first (School Setup > Academic Year).", null);

                var vehicles = await _repo.ListActiveVehiclesAsync(schoolId, active.Value, ct);
                var areas = await _repo.GetAreaVehiclesAsync(schoolId, active.Value, ct);
                var labels = vehicles.ToDictionary(v => v.VehicleId, v => v.Label);
                var students = (await _repo.ListAssignmentsAsync(schoolId, year.AcademicYearId, active.Value, ct)).Select(a =>
                {
                    var bus = a.History.LastOrDefault()?.VehicleId;
                    return new StudentBusRowDto
                    {
                        StudentId = a.StudentId, StudentName = a.StudentName, AreaId = a.AreaId, AreaName = a.AreaName, VehicleId = bus,
                        // a bus that has since been switched off is still the student's bus until it is changed
                        VehicleLabel = bus == null ? null : labels.GetValueOrDefault(bus.Value, "Inactive vehicle"),
                        AreaVehicleIds = areas.GetValueOrDefault(a.AreaId) ?? new List<long>(),
                    };
                }).ToList();
                return Result(200, "Successfully fetched", new StudentBusListDto
                {
                    AcademicYearName = year.YearName, IsClosedYear = year.IsClosed, WithoutBus = students.Count(s => s.VehicleId == null), Students = students,
                    Vehicles = vehicles.Select(v => new StudentBusVehicleDto { VehicleId = v.VehicleId, VehicleLabel = v.Label, RegistrationNumber = v.RegistrationNumber }).ToList(),
                });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<StudentBusListDto>(ex, "listing the students' buses"); }
        }

        public async Task<ApiResponse<SetStudentBusResultDto>> SetAsync(string? schoolId, SetStudentBusRequest? request, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SetStudentBusResultDto>(400, TenantMessages.NoSchool, null);
            var ids = (request?.StudentIds ?? new()).Where(i => !string.IsNullOrWhiteSpace(i)).Distinct().ToList();
            if (ids.Count == 0) return Result<SetStudentBusResultDto>(400, "Choose at least one student.", null);
            if (ids.Count > MaxStudentsPerSave) return Result<SetStudentBusResultDto>(400, $"Choose at most {MaxStudentsPerSave} students at a time.", null);
            if (request!.VehicleId == null) return Result<SetStudentBusResultDto>(400, "Choose a bus.", null);
            try
            {
                var active = await _repo.GetActiveStatusIdAsync(ct);
                if (active == null) return ConfigError<SetStudentBusResultDto>("Status 'Active' (general status) is missing in lut_status");
                var year = await _repo.GetCurrentYearAsync(schoolId, ct);
                if (year == null) return Result<SetStudentBusResultDto>(409, "No current academic year is set.", null);
                if (year.IsClosed) return Result<SetStudentBusResultDto>(409, ClosedYear.Message, null);
                var vehicle = (await _repo.ListActiveVehiclesAsync(schoolId, active.Value, ct)).FirstOrDefault(v => v.VehicleId == request.VehicleId);
                if (vehicle == null) return Result<SetStudentBusResultDto>(404, "Vehicle not found, or it is inactive.", null);   // another school's vehicle looks exactly like a missing one

                var assigned = (await _repo.ListAssignmentsAsync(schoolId, year.AcademicYearId, active.Value, ct)).ToDictionary(a => a.StudentId);
                if (ids.Any(i => !assigned.ContainsKey(i))) return Result<SetStudentBusResultDto>(404, "One of these students is not using school transport this year. Reload and try again.", null);

                var today = SchoolClock.Today();
                var changes = new List<(long, DateOnly)>();
                foreach (var a in ids.Select(i => assigned[i]))
                {
                    if (a.History.LastOrDefault()?.VehicleId == vehicle.VehicleId) continue;
                    var from = a.History.All(h => h.VehicleId == null) || today < a.StartDate ? a.StartDate : today;
                    changes.Add((a.StudentTransportId, from));
                }
                if (changes.Count > 0) await _repo.SetBusAsync(schoolId, changes, vehicle.VehicleId, userId, ct);
                return Result(200, changes.Count == 0 ? "Nothing to change" : $"{vehicle.Label} set for {changes.Count} student{(changes.Count == 1 ? "" : "s")}", new SetStudentBusResultDto { Changed = changes.Count });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<SetStudentBusResultDto>(ex, "setting the students' bus"); }
        }
    }
}
