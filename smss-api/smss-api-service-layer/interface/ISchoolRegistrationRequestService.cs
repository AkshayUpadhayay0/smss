using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>Self-service registration: form, email code, waiting request, then the Super Admin's decision.</summary>
    public interface ISchoolRegistrationRequestService
    {
        // ---- anonymous
        Task<ApiResponse<object>> SubmitAsync(PublicSchoolRegistrationRequest request, string? ipAddress, string? userAgent, CancellationToken ct);
        Task<ApiResponse<object>> VerifyAsync(VerifyRegistrationCodeRequest request, CancellationToken ct);
        Task<ApiResponse<object>> ResendAsync(ResendRegistrationCodeRequest request, CancellationToken ct);
        Task<ApiResponse<PublicSiteSettingsDto>> GetPublicSettingsAsync(CancellationToken ct);

        // ---- Super Admin
        Task<ApiResponse<RegistrationRequestListDto>> ListAsync(string? status, string? search, int page, int pageSize, CancellationToken ct);
        Task<ApiResponse<RegistrationRequestSummaryDto>> GetSummaryAsync(CancellationToken ct);
        Task<ApiResponse<RegistrationRequestDetailDto>> GetAsync(long requestId, CancellationToken ct);
        /// <summary>Creates the school through the one school registration service. The answer is that service's answer (it carries the temporary password).</summary>
        Task<ApiResponse<object>> ApproveAsync(long requestId, long userId, CancellationToken ct);
        Task<ApiResponse<RegistrationRejectedDto>> RejectAsync(long requestId, long userId, RejectRegistrationRequest request, CancellationToken ct);
    }
}
