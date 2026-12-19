using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>Student Login and Guardian Login screens (School Admin): who has a login and whether the password was chosen. Never returns a password, token or link.</summary>
    public class LoginDirectoryService : ILoginDirectoryService
    {
        private readonly ILoginDirectoryRepository _repo;
        private readonly ILogger<LoginDirectoryService> _logger;
        public LoginDirectoryService(ILoginDirectoryRepository repo, ILogger<LoginDirectoryService> logger) { _repo = repo; _logger = logger; }

        private static ApiResponse<T> R<T>(int code, string message, T? data = default) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };

        public async Task<ApiResponse<List<StudentLoginRowDto>>> ListStudentsAsync(string? schoolId, string? search, long? classId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return R<List<StudentLoginRowDto>>(400, "No school is linked to this account.");
            try
            {
                var rows = await _repo.ListStudentsAsync(schoolId, search, classId, ct);
                return R(200, "Successfully fetched", rows.Select(r => new StudentLoginRowDto
                {
                    StudentId = r.StudentId, StudentName = r.Name, ClassName = r.ClassName, SectionName = r.SectionName,
                    HasLogin = r.LoginId != null, LoginId = r.LoginId, PasswordSet = r.PasswordSet, IsActive = r.LoginActive
                }).ToList());
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { _logger.LogError(ex, "Error while listing student logins"); return R<List<StudentLoginRowDto>>(500, "Something went wrong. Please try again later."); }
        }

        public async Task<ApiResponse<List<GuardianLoginRowDto>>> ListGuardiansAsync(string? schoolId, string? search, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return R<List<GuardianLoginRowDto>>(400, "No school is linked to this account.");
            try
            {
                var rows = await _repo.ListGuardiansAsync(schoolId, search, ct);
                return R(200, "Successfully fetched", rows.Select(r => new GuardianLoginRowDto
                {
                    GuardianId = r.GuardianId, GuardianName = r.Name, Relationship = r.Relationship, MobileNumber = r.Mobile, Children = r.Children,
                    HasLogin = r.LoginId != null, LoginId = r.LoginId, PasswordSet = r.PasswordSet, IsActive = r.LoginActive
                }).ToList());
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { _logger.LogError(ex, "Error while listing guardian logins"); return R<List<GuardianLoginRowDto>>(500, "Something went wrong. Please try again later."); }
        }
    }
}
