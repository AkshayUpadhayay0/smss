using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    // schoolId is the caller's own school from the token; null / empty answers 400. Another school's ids answer 404. The student of my-bus comes from the token (userId).
    public interface IStudentTransportService
    {
        /// <summary>The student's assignment for the given (default: current) academic year. Assignment is null when there is none.</summary>
        /// <param name="includeFees">The amounts (start date, locked fee, what is charged) are shown to the School Admin and the Principal.</param>
        /// <param name="includeOverride">The per-student override and its reason are the School Admin's alone.</param>
        Task<ApiResponse<StudentTransportDto>> GetAsync(string? schoolId, string studentId, long? academicYearId, CancellationToken ct, bool includeFees = false, bool includeOverride = false);
        /// <summary>Assign or change the area (reactivating the same row when it was removed). 201 for a first assignment, 200 otherwise.</summary>
        Task<ApiResponse<StudentTransportDto>> AssignAsync(string? schoolId, string studentId, StudentTransportRequest? request, long userId, CancellationToken ct);
        /// <summary>Soft delete (status Inactive). Removing what is not there is a 200 with a null assignment.</summary>
        Task<ApiResponse<StudentTransportDto>> RemoveAsync(string? schoolId, string studentId, long? academicYearId, long userId, CancellationToken ct);
        /// <summary>What an assign / change / override would do (fee, installments created / removed / kept). Nothing is saved.</summary>
        Task<ApiResponse<TransportChangePreviewDto>> PreviewAssignAsync(string? schoolId, string studentId, StudentTransportRequest? request, long userId, CancellationToken ct);
        /// <summary>What stopping would do. Nothing is saved.</summary>
        Task<ApiResponse<TransportChangePreviewDto>> PreviewRemoveAsync(string? schoolId, string studentId, long? academicYearId, long userId, CancellationToken ct);
        /// <summary>GET api/Transport/my-bus for a Student login.</summary>
        Task<ApiResponse<MyBusDto>> GetMyBusAsync(string? schoolId, long userId, CancellationToken ct);
    }
}
