using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IStaffLoginService
    {
        Task<ApiResponse<List<StaffLoginDto>>> ListAsync(string? schoolId, string? search, long? roleId, CancellationToken ct);
        Task<ApiResponse<StaffLoginPasswordDto>> GetPasswordAsync(string? schoolId, string loginId, CancellationToken ct);
    }
}
