using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IStaffLoginService
    {
        /// <param name="hidePrivileged">True for an Admission Staff caller: logins holding School Admin, Principal or Accountant are left out.</param>
        Task<ApiResponse<List<StaffLoginDto>>> ListAsync(string? schoolId, string? search, long? roleId, CancellationToken ct, bool hidePrivileged = false);
        /// <param name="hidePrivileged">True for an Admission Staff caller: the password of a School Admin, Principal or Accountant login is refused (403).</param>
        Task<ApiResponse<StaffLoginPasswordDto>> GetPasswordAsync(string? schoolId, string loginId, CancellationToken ct, bool hidePrivileged = false);
        /// <summary>Does this login (an employee id) hold the School Admin, Principal or Accountant role?</summary>
        Task<bool> HoldsProtectedRoleAsync(string? schoolId, string loginId, CancellationToken ct);
    }
}
