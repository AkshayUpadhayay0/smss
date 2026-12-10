using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>The two previewed School Admin actions of transport billing. A preview does the work for real inside a transaction and rolls it back; an apply does the same and commits. Both queue behind one per-school lock.</summary>
    public interface ITransportBillingActionsService
    {
        Task<ApiResponse<TransportBillingSettingDto>> GetBillingSettingAsync(string? schoolId, CancellationToken ct);
        Task<ApiResponse<AreaFeeChangePreviewDto>> PreviewAreaFeeChangeAsync(string? schoolId, long areaId, AreaFeeChangeRequest? request, long userId, CancellationToken ct);
        Task<ApiResponse<AreaFeeChangeResultDto>> ApplyAreaFeeChangeAsync(string? schoolId, long areaId, AreaFeeChangeRequest? request, long userId, CancellationToken ct);
        Task<ApiResponse<BillExistingPreviewDto>> PreviewBillExistingAsync(string? schoolId, long userId, CancellationToken ct);
        Task<ApiResponse<BillExistingResultDto>> ApplyBillExistingAsync(string? schoolId, BillExistingRequest? request, long userId, CancellationToken ct);
    }
}
