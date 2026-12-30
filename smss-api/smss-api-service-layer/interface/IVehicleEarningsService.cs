using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IVehicleEarningsService
    {
        Task<ApiResponse<VehicleEarningsDto>> GetAsync(string? schoolId, VehicleEarningsQuery query, CancellationToken ct);
        /// <summary><paramref name="vehicleId"/> null = the "Not assigned to a vehicle" line.</summary>
        Task<ApiResponse<VehicleEarningDetailsDto>> GetDetailsAsync(string? schoolId, VehicleEarningsQuery query, long? vehicleId, CancellationToken ct);
    }
}
