using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>Staff Login screen (School Admin): who has a login, and the TEMPORARY password while the person has not set their own. Real passwords stay hashed and unreadable.</summary>
    public class StaffLoginService : IStaffLoginService
    {
        private readonly IStaffLoginRepository _repo;
        private readonly ILogger<StaffLoginService> _logger;
        public StaffLoginService(IStaffLoginRepository repo, ILogger<StaffLoginService> logger) { _repo = repo; _logger = logger; }

        private static ApiResponse<T> R<T>(int code, string message, T? data = default) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };

        public async Task<ApiResponse<List<StaffLoginDto>>> ListAsync(string? schoolId, string? search, long? roleId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return R<List<StaffLoginDto>>(400, "No school is linked to this account.");
            try
            {
                var active = await _repo.GetActiveStatusIdAsync(ct);
                var rows = await _repo.ListAsync(schoolId, search, roleId, active, ct);
                var data = rows.Select(r => new StaffLoginDto
                {
                    LoginId = r.LoginId, DisplayName = r.DisplayName, Roles = r.Roles, IsActive = r.IsActive,
                    OnTemporaryPassword = r.IsFirstLogin, CanViewPassword = r.IsFirstLogin && r.HasStoredPassword && TempPasswordVault.Enabled
                }).ToList();
                return R(200, "Successfully fetched", data);
            }
            catch (Exception ex) { _logger.LogError(ex, "Error while listing staff logins"); return R<List<StaffLoginDto>>(500, "Something went wrong. Please try again later."); }
        }

        public async Task<ApiResponse<StaffLoginPasswordDto>> GetPasswordAsync(string? schoolId, string loginId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return R<StaffLoginPasswordDto>(400, "No school is linked to this account.");
            try
            {
                var secret = await _repo.GetSecretAsync(schoolId, loginId, ct);
                if (secret == null) return R<StaffLoginPasswordDto>(404, "Login not found");
                if (!secret.IsFirstLogin) return R<StaffLoginPasswordDto>(409, "This person has set their own password, so it can't be shown. Use Reset Password to give them a new one.");
                var plain = TempPasswordVault.Reveal(secret.Stored);
                if (plain == null) return R<StaffLoginPasswordDto>(409, "The temporary password isn't stored for this login. Use Reset Password to give them a new one.");
                _logger.LogInformation("Staff login password viewed: login {LoginId}", loginId);   // who looked is in the request log; never the password
                return R(200, "Successfully fetched", new StaffLoginPasswordDto { LoginId = loginId, Password = plain });
            }
            catch (Exception ex) { _logger.LogError(ex, "Error while reading a staff login password"); return R<StaffLoginPasswordDto>(500, "Something went wrong. Please try again later."); }
        }
    }
}
