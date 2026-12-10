using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>How the school bills transport (read only).</summary>
    public interface ITransportBillingActionsService
    {
        Task<ApiResponse<TransportBillingSettingDto>> GetBillingSettingAsync(string? schoolId, CancellationToken ct);
    }
}
