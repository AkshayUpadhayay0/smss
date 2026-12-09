using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface IFeeRefundService
    {
        /// <summary>Refunds part or all of one payment's total. The school comes from the token; the amount can never exceed the payment total minus its Active refunds.</summary>
        Task<ApiResponse<FeeRefundDto>> CreateAsync(string? schoolId, long paymentId, FeeRefundRequest req, long userId, CancellationToken ct);
        Task<ApiResponse<FeeRefundDto>> VoidAsync(string? schoolId, long refundId, FinanceVoidRequest req, long userId, CancellationToken ct);
        Task<ApiResponse<FeeRefundPageDto>> ListAsync(string? schoolId, DateOnly? from, DateOnly? to, string? studentId, long? paymentId, string? status, string? search, int page, int pageSize, CancellationToken ct);
        Task<ApiResponse<FeeRefundDto>> GetAsync(string? schoolId, long refundId, CancellationToken ct);
    }
}
