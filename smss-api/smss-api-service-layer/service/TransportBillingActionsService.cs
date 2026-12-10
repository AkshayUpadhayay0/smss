using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>How the school bills transport (read only); the school comes from the token.</summary>
    public class TransportBillingActionsService : TransportServiceBase, ITransportBillingActionsService
    {
        private readonly IStudentTransportRepository _repo;
        private readonly IStudentFeeBillingService _billing;
        private readonly TimeProvider _clock;

        public TransportBillingActionsService(IStudentTransportRepository repo, IStudentFeeBillingService billing, TimeProvider clock, ILogger<TransportBillingActionsService> logger) : base(logger)
        {
            _repo = repo; _billing = billing; _clock = clock;
        }

        private DateTime Now => _clock.GetUtcNow().UtcDateTime;

        public async Task<ApiResponse<TransportBillingSettingDto>> GetBillingSettingAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<TransportBillingSettingDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var s = await _repo.GetBillingSettingAsync(schoolId, ct);
                return Result(200, "Successfully fetched", new TransportBillingSettingDto { Frequency = s.FrequencyName, DueDay = s.DueDay, IsDefault = s.IsDefault });
            }
            catch (Exception ex) { return Error<TransportBillingSettingDto>(ex, "fetching the transport billing setting"); }
        }
    }
}
