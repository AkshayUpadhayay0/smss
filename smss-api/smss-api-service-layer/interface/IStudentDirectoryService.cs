using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IStudentDirectoryService
    {
        Task<ApiResponse<StudentDirectoryPageDto>> ListAsync(string? schoolId, long? classId, long? sectionId, string? search, int page, int pageSize, CancellationToken ct);
        Task<ApiResponse<StudentDirectoryProfileDto>> GetAsync(string? schoolId, string studentId, CancellationToken ct);
    }
}
