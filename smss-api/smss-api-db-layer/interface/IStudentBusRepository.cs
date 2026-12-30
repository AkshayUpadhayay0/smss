using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    public record BusVehicleRef(long VehicleId, string Label, string RegistrationNumber);
    /// <summary>A student using transport this year. History is every bus row of the assignment, oldest first.</summary>
    public record BusAssignmentRow(long StudentTransportId, string StudentId, string StudentName, long AreaId, string AreaName, DateOnly StartDate, IReadOnlyList<TbStudentTransportVehicle> History);

    public interface IStudentBusRepository
    {
        Task<int?> GetActiveStatusIdAsync(CancellationToken ct);
        Task<TransportYearRef?> GetCurrentYearAsync(string schoolId, CancellationToken ct);
        Task<List<BusVehicleRef>> ListActiveVehiclesAsync(string schoolId, int activeStatusId, CancellationToken ct);
        /// <summary>area id -> the Active vehicles of the Active drivers who cover it.</summary>
        Task<Dictionary<long, List<long>>> GetAreaVehiclesAsync(string schoolId, int activeStatusId, CancellationToken ct);
        Task<List<BusAssignmentRow>> ListAssignmentsAsync(string schoolId, long academicYearId, int activeStatusId, CancellationToken ct);
        /// <summary>Sets each assignment's bus from its date on (rows from that date are replaced), in one transaction.</summary>
        Task SetBusAsync(string schoolId, IReadOnlyList<(long StudentTransportId, DateOnly From)> changes, long vehicleId, long userId, CancellationToken ct);
    }
}
