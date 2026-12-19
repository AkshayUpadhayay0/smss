using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface ILoginDirectoryService
    {
        Task<ApiResponse<List<StudentLoginRowDto>>> ListStudentsAsync(string? schoolId, string? search, long? classId, CancellationToken ct);
        Task<ApiResponse<List<GuardianLoginRowDto>>> ListGuardiansAsync(string? schoolId, string? search, CancellationToken ct);
    }
}
