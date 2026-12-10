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
            return Open(row, _today());
        }

        public async Task<ApiResponse<List<string>>> GetOpenCodesAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<string>>(400, TenantMessages.NoSchool, null);
            var today = _today();
            var open = (await _repo.GetAsync(schoolId, ct))
                .Where(r => Open(r, today))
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
            var row = await FindAsync(schoolId, request.FeatureCode, ct);
            if (row == null) return Result<List<SchoolFeatureDto>>(400, "Unknown feature.", null);
            if (request.Unlocked && request.EnabledUntil is { } until && until < _today()) return Result<List<SchoolFeatureDto>>(400, "A trial cannot end in the past.", null);

            var change = new FeatureChange(row.Feature.FeatureId, request.Unlocked, request.Unlocked ? request.EnabledUntil : null);
            // asking for what is already set writes nothing, so the audit shows real changes only
            if (row.Override == null || row.Override.IsEnabled != change.IsEnabled || row.Override.EnabledUntil != change.EnabledUntil)
                await _repo.ApplyAsync(schoolId, new[] { change }, userId, ct);
            return Result(200, $"{row.Feature.FeatureName} {(request.Unlocked ? "unlocked" : "locked")}.", await ListAsync(schoolId, ct));
        }

        public async Task<ApiResponse<List<SchoolFeatureDto>>> ResetAsync(string schoolId, ResetSchoolFeatureRequest request, long userId, CancellationToken ct)
        {
            if (!await _repo.SchoolExistsAsync(schoolId, ct)) return Result<List<SchoolFeatureDto>>(404, "School not found.", null);
            var row = await FindAsync(schoolId, request.FeatureCode, ct);
            if (row == null) return Result<List<SchoolFeatureDto>>(400, "Unknown feature.", null);
            if (row.Override != null) await _repo.ApplyAsync(schoolId, new[] { new FeatureChange(row.Feature.FeatureId, null, null) }, userId, ct);
            return Result(200, $"{row.Feature.FeatureName} now follows the default.", await ListAsync(schoolId, ct));
        }

        public async Task<ApiResponse<List<SchoolFeatureDto>>> ChangeAllAsync(string schoolId, ChangeAllSchoolFeaturesRequest request, long userId, CancellationToken ct)
        {
            if (!await _repo.SchoolExistsAsync(schoolId, ct)) return Result<List<SchoolFeatureDto>>(404, "School not found.", null);
            var today = _today();
            var rows = await _repo.GetAsync(schoolId, ct);
            IEnumerable<FeatureChange> changes;
            string done;
            switch (request.Action?.Trim().ToUpperInvariant())
            {
                case "UNLOCK_ALL":   // everything not already open without an end date
                    changes = rows.Where(r => !Open(r, today) || r.Override?.EnabledUntil != null).Select(r => new FeatureChange(r.Feature.FeatureId, true, null));
                    done = "All features unlocked.";
                    break;
                case "LOCK_ALL":     // every feature gets its own "locked", so a later change of a default cannot reopen it
                    changes = rows.Where(r => r.Override?.IsEnabled != false).Select(r => new FeatureChange(r.Feature.FeatureId, false, null));
                    done = "All features locked.";
                    break;
                case "TRIAL_ALL":    // only what is locked now: a trial must never take away, on its end date, something the school already has
                    if (request.EnabledUntil is not { } until) return Result<List<SchoolFeatureDto>>(400, "Give the last day of the trial.", null);
                    if (until < today) return Result<List<SchoolFeatureDto>>(400, "A trial cannot end in the past.", null);
                    changes = rows.Where(r => !Open(r, today)).Select(r => new FeatureChange(r.Feature.FeatureId, true, until));
                    done = "Trial started for the locked features.";
                    break;
                default:
                    return Result<List<SchoolFeatureDto>>(400, "Unknown action.", null);
            }
            await _repo.ApplyAsync(schoolId, changes.ToList(), userId, ct);
            return Result(200, done, await ListAsync(schoolId, ct));
        }

        private static bool Open(SchoolFeatureRow r, DateOnly today) => FeatureLock.IsOpen(r.Feature.IsDefault, r.Override?.IsEnabled, r.Override?.EnabledUntil, today);

        private async Task<SchoolFeatureRow?> FindAsync(string schoolId, string? code, CancellationToken ct)
        {
            var wanted = code?.Trim().ToUpperInvariant();
            return (await _repo.GetAsync(schoolId, ct)).FirstOrDefault(r => r.Feature.FeatureCode == wanted);
        }

        private async Task<List<SchoolFeatureDto>> ListAsync(string schoolId, CancellationToken ct)
        {
            var today = _today();
            return (await _repo.GetAsync(schoolId, ct)).Select(r =>
            {
                var open = Open(r, today);
                return new SchoolFeatureDto
                {
                    FeatureCode = r.Feature.FeatureCode, FeatureName = r.Feature.FeatureName, Area = r.Feature.FeatureArea, IsDefault = r.Feature.IsDefault, IsOpen = open,
                    HasOverride = r.Override != null, State = !open ? "LOCKED" : r.Override?.EnabledUntil == null ? "UNLOCKED" : "TRIAL", EnabledUntil = r.Override?.EnabledUntil
                };
            }).ToList();
        }

        private static ApiResponse<T> Result<T>(int code, string message, T? data) where T : class =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };
    }
}
