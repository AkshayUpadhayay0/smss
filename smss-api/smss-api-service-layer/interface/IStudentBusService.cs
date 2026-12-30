using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IStudentBusService
    {
        Task<ApiResponse<StudentBusListDto>> ListAsync(string? schoolId, CancellationToken ct);
        Task<ApiResponse<SetStudentBusResultDto>> SetAsync(string? schoolId, SetStudentBusRequest? request, long userId, CancellationToken ct);
    }
}
