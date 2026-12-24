using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class SchoolAdminListsService : ISchoolAdminListsService
    {
        private readonly ISchoolAdminDashboardRepository _repo;
        private readonly ILogger<SchoolAdminListsService> _logger;
        public SchoolAdminListsService(ISchoolAdminDashboardRepository repo, ILogger<SchoolAdminListsService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<List<SchoolAdminRecentAdmissionDto>>> GetRecentAdmissionsAsync(string? schoolId, int take, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            if (take < 1) return Result(400, "take must be at least 1.", null);
            try
            {
                var rows = await _repo.RecentAdmissionsAsync(schoolId, Math.Min(take, ISchoolAdminListsService.MaxTake), ct);
                return Result(200, "Successfully fetched", rows.Select(r => new SchoolAdminRecentAdmissionDto
                {
                    AdmissionId = r.AdmissionId, ApplicationNumber = r.ApplicationNumber,
                    ApplicantName = string.Join(' ', new[] { r.FirstName, r.MiddleName, r.LastName }.Where(p => !string.IsNullOrWhiteSpace(p)).Select(p => p!.Trim())),
                    AppliedClass = r.ClassName, ApplicationDate = r.ApplicationDate, Status = r.StatusCode,
                }).ToList());
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error while listing the recent admissions");
                return Result(500, "Something went wrong. Please try again later.", null);
            }
        }

        private static ApiResponse<List<SchoolAdminRecentAdmissionDto>> Result(int code, string message, List<SchoolAdminRecentAdmissionDto>? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };
    }
}
