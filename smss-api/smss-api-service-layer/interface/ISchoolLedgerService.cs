using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public record LedgerQuery(DateOnly? From, DateOnly? To, string? Type, string? Direction, string? Mode, long? CategoryId, string? Search, bool IncludeVoided, int Page, int PageSize);

    public interface ISchoolLedgerService
    {
        Task<ApiResponse<LedgerPageDto>> GetTransactionsAsync(string? schoolId, LedgerQuery query, CancellationToken ct);
        Task<ApiResponse<CashBookDto>> GetCashBookAsync(string? schoolId, DateOnly? date, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<FinanceSettingsDto>> GetSettingsAsync(string? schoolId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<FinanceSettingsDto>> SaveSettingsAsync(string? schoolId, FinanceSettingsRequest request, long userId, CancellationToken ct);
        Task<ApiResponse<CashTransferDto>> AddTransferAsync(string? schoolId, CashTransferRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
        Task<ApiResponse<CashTransferDto>> VoidTransferAsync(string? schoolId, long transferId, FinanceVoidRequest request, long userId, bool isSchoolAdmin, CancellationToken ct);
    }
}
