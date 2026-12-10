using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Which features a school may use. Read from the database on every request (no cache across requests, no scheduler): a trial ends on the first call after its last day,
    /// and a Super Admin change applies at once. Subscription status plays no part: an unpaid invoice or an ended subscription trial locks nothing.
    /// </summary>
    public class FeatureAccessService : IFeatureAccessService
    {
        private readonly ISchoolFeatureRepository _repo;
        private readonly ILogger<FeatureAccessService> _logger;
        private readonly Func<DateOnly> _today;

        public FeatureAccessService(ISchoolFeatureRepository repo, ILogger<FeatureAccessService> logger) : this(repo, logger, SchoolClock.Today) { }

        public FeatureAccessService(ISchoolFeatureRepository repo, ILogger<FeatureAccessService> logger, Func<DateOnly> today)
        {
            _repo = repo; _logger = logger; _today = today;
        }

        public async Task<bool> IsOpenAsync(string? schoolId, string featureCode, CancellationToken ct)
        {
            // an account with no school has no grants: only a default feature is open to it
            var row = (await _repo.GetAsync(schoolId ?? string.Empty, ct)).FirstOrDefault(r => r.Feature.FeatureCode == featureCode);
            if (row == null)
            {
                _logger.LogError("Feature {FeatureCode} is not in lut_features: treated as locked", featureCode);
                return false;
            }
            return FeatureLock.IsOpen(row.Feature.IsDefault, row.Grant != null, row.Grant?.EnabledUntil, _today());
        }

        public async Task<ApiResponse<List<string>>> GetOpenCodesAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<string>>(400, TenantMessages.NoSchool, null);
            var today = _today();
            var open = (await _repo.GetAsync(schoolId, ct))
                .Where(r => FeatureLock.IsOpen(r.Feature.IsDefault, r.Grant != null, r.Grant?.EnabledUntil, today))
                .Select(r => r.Feature.FeatureCode).ToList();
            return Result(200, "Successfully fetched", open);
        }

        public async Task<ApiResponse<List<SchoolFeatureDto>>> GetForSchoolAsync(string schoolId, CancellationToken ct)
        {
            if (!await _repo.SchoolExistsAsync(schoolId, ct)) return Result<List<SchoolFeatureDto>>(404, "School not found.", null);
            return Result(200, "Successfully fetched", await ListAsync(schoolId, ct));
        }

        public async Task<ApiResponse<List<SchoolFeatureDto>>> ChangeAsync(string schoolId, ChangeSchoolFeatureRequest request, long userId, CancellationToken ct)
        {
            if (!await _repo.SchoolExistsAsync(schoolId, ct)) return Result<List<SchoolFeatureDto>>(404, "School not found.", null);
            var code = request.FeatureCode?.Trim().ToUpperInvariant();
            var row = (await _repo.GetAsync(schoolId, ct)).FirstOrDefault(r => r.Feature.FeatureCode == code);
            if (row == null) return Result<List<SchoolFeatureDto>>(400, "Unknown feature.", null);

            if (request.Unlocked)
            {
                if (request.EnabledUntil is { } until && until < _today()) return Result<List<SchoolFeatureDto>>(400, "A trial cannot end in the past.", null);
                await _repo.UnlockAsync(schoolId, row.Feature.FeatureId, request.EnabledUntil, userId, ct);
            }
            else
            {
                if (row.Feature.IsDefault) return Result<List<SchoolFeatureDto>>(400, $"{row.Feature.FeatureName} is open to every school and cannot be locked for one.", null);
                await _repo.LockAsync(schoolId, row.Feature.FeatureId, userId, ct);
            }
            return Result(200, $"{row.Feature.FeatureName} {(request.Unlocked ? "unlocked" : "locked")}.", await ListAsync(schoolId, ct));
        }

        private async Task<List<SchoolFeatureDto>> ListAsync(string schoolId, CancellationToken ct)
        {
            var today = _today();
            return (await _repo.GetAsync(schoolId, ct)).Select(r =>
            {
                var open = FeatureLock.IsOpen(r.Feature.IsDefault, r.Grant != null, r.Grant?.EnabledUntil, today);
                return new SchoolFeatureDto
                {
                    FeatureCode = r.Feature.FeatureCode, FeatureName = r.Feature.FeatureName, IsDefault = r.Feature.IsDefault, IsOpen = open,
                    State = r.Feature.IsDefault ? "DEFAULT" : !open ? "LOCKED" : r.Grant!.EnabledUntil == null ? "UNLOCKED" : "TRIAL",
                    EnabledUntil = r.Grant?.EnabledUntil
                };
            }).ToList();
        }

        private static ApiResponse<T> Result<T>(int code, string message, T? data) where T : class =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };
    }
}
