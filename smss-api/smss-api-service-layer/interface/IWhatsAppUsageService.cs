using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IWhatsAppUsageService
    {
        /// <summary>One school's WhatsApp message counts. The caller decides WHOSE school: the School Admin action passes the token's, the Super Admin action the route's. 400 without one, 404 when there is no such school.</summary>
        Task<ApiResponse<WhatsAppUsageDto>> GetAsync(string? schoolId, CancellationToken ct);
    }
}
