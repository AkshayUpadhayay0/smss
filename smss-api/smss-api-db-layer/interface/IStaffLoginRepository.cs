namespace smss_api_db_layer.@interface
{
    public record StaffLoginRow(string LoginId, string DisplayName, List<string> Roles, bool IsFirstLogin, bool HasStoredPassword, bool IsActive);
    public record StaffLoginSecret(bool IsFirstLogin, string? Stored);

    public interface IStaffLoginRepository
    {
        /// <summary>Employee logins of ONE school (never another's), optionally by name / login id text and by role.</summary>
        Task<List<StaffLoginRow>> ListAsync(string schoolId, string? search, long? roleId, int? activeStatusId, CancellationToken ct);
        /// <summary>The stored (encrypted) temporary password of one employee login of this school, or null when there is no such login.</summary>
        Task<StaffLoginSecret?> GetSecretAsync(string schoolId, string loginId, CancellationToken ct);
        Task<int?> GetActiveStatusIdAsync(CancellationToken ct);
        /// <summary>The names of the roles one login of this school holds (empty when there is no such login).</summary>
        Task<List<string>> GetRoleNamesAsync(string schoolId, string loginId, CancellationToken ct);
    }
}
