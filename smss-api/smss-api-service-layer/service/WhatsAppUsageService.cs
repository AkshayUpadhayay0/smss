using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class WhatsAppUsageService : IWhatsAppUsageService
    {
        private readonly IWhatsAppUsageRepository _repo;
        private readonly WhatsAppOptions _options;
        private readonly TimeProvider _clock;
        private readonly ILogger<WhatsAppUsageService> _logger;

        public WhatsAppUsageService(IWhatsAppUsageRepository repo, IOptions<WhatsAppOptions> options, TimeProvider clock, ILogger<WhatsAppUsageService> logger)
        {
            _repo = repo; _options = options.Value; _clock = clock; _logger = logger;
        }

        public async Task<ApiResponse<WhatsAppUsageDto>> GetAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, "No school was given.", null);
            try
            {
                if (!await _repo.SchoolExistsAsync(schoolId, ct)) return Result(404, "School not found.", null);
                var today = SchoolClock.DateOf(_clock.GetUtcNow().UtcDateTime);   // the India date: a month starts at midnight IST
                var thisMonth = new DateOnly(today.Year, today.Month, 1);
                var lastMonth = thisMonth.AddMonths(-1);
                var rows = await _repo.CountAsync(schoolId, SchoolClock.StartOfDayUtc(thisMonth), SchoolClock.StartOfDayUtc(lastMonth), ct);
                return Result(200, "Successfully fetched", new WhatsAppUsageDto
                {
                    SendingEnabled = _options.IsCloudSender,
                    ThisMonthStart = thisMonth, LastMonthStart = lastMonth,
                    ThisMonth = Period(rows.Where(r => r.Bucket == 0)),
                    LastMonth = Period(rows.Where(r => r.Bucket == 1)),
                    AllTime = Period(rows),
                });
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error while counting the WhatsApp messages");
                return Result(500, "Something went wrong. Please try again later.", null);
            }
        }

        private static WhatsAppUsagePeriodDto Period(IEnumerable<WhatsAppUsageRow> rows)
        {
            var byPurpose = rows.GroupBy(r => r.Purpose, StringComparer.Ordinal)
                .Select(g => new WhatsAppUsagePurposeDto { Purpose = g.Key, Sent = g.Sum(r => r.Sent), Delivered = g.Sum(r => r.Delivered), Read = g.Sum(r => r.Read), Failed = g.Sum(r => r.Failed) })
                .Where(p => p.Sent + p.Failed > 0)
                .OrderByDescending(p => p.Sent).ThenBy(p => p.Purpose, StringComparer.Ordinal).ToList();
            return new WhatsAppUsagePeriodDto
            {
                Sent = byPurpose.Sum(p => p.Sent), Delivered = byPurpose.Sum(p => p.Delivered), Read = byPurpose.Sum(p => p.Read), Failed = byPurpose.Sum(p => p.Failed), ByPurpose = byPurpose,
            };
        }

        private static ApiResponse<WhatsAppUsageDto> Result(int code, string message, WhatsAppUsageDto? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };
    }
}
