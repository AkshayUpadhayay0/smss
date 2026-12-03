using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Late fee, settings and preview (5a). The rule is kept as VERSIONS with an effective-from date (off until the School Admin turns it on); an installment uses the version in force on its due date. The preview works out, with the same arithmetic the payment will use
    /// (<see cref="LateFeeMath"/>), what a payment of this size would be charged today. Nothing here charges anything or changes a due.
    /// </summary>
    public class LateFeeService : ILateFeeService
    {
        private readonly ILateFeeRepository _repo;
        private readonly ILogger<LateFeeService> _logger;
        public LateFeeService(ILateFeeRepository repo, ILogger<LateFeeService> logger) { _repo = repo; _logger = logger; }

        private static ApiResponse<T> Result<T>(int code, string message, T? data) where T : class => new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };

        private async Task<LateFeeRuleDto> BuildAsync(string schoolId, DateOnly today, CancellationToken ct)
        {
            var versions = await _repo.GetVersionsAsync(schoolId, ct);
            var types = await _repo.ListFeeTypesAsync(schoolId, ct);
            var current = LateFeeVersions.For(versions, today);
            var newest = versions.OrderByDescending(v => v.VersionId).FirstOrDefault();
            var oldestOpen = (await _repo.GetYearLimitsAsync(schoolId, today, ct)).OldestOpenStart;
            string State(LateFeeVersionRow v) =>
                versions.Any(o => o.EffectiveFrom == v.EffectiveFrom && o.VersionId > v.VersionId) ? "REPLACED"
                : v.EffectiveFrom > today ? "FUTURE" : v.VersionId == current?.VersionId ? "CURRENT" : "EARLIER";
            return new LateFeeRuleDto
            {
                Enabled = current?.IsEnabled ?? false, RuleType = current?.RuleType, Amount = current?.Amount, Percent = current?.Percent, GraceDays = current?.GraceDays ?? 0, CapPerDue = current?.CapPerDue, TaxApplies = current?.TaxApplies ?? false,
                UpdatedAt = newest?.CreatedAt, UpdatedBy = newest?.CreatedByName,
                FeeTypes = types.Select(f => new LateFeeTypeDto { FeeTypeId = f.FeeTypeId, Name = f.Name, IsActive = f.IsActive, AppliesLateFee = current?.FeeTypeIds.Contains(f.FeeTypeId) ?? false }).ToList(),
                Charging = versions.Any(v => v.IsEnabled && v.FeeTypeIds.Count > 0 && v.EffectiveFrom <= today && State(v) != "REPLACED"),
                Today = today, EarliestEffectiveFrom = oldestOpen is { } start && start < today ? start : null,
                Versions = versions.OrderByDescending(v => v.EffectiveFrom).ThenByDescending(v => v.VersionId).Select(v => new LateFeeVersionDto
                {
                    VersionId = v.VersionId, EffectiveFrom = v.EffectiveFrom, FromBeginning = v.EffectiveFrom <= LateFeeVersions.Beginning, Enabled = v.IsEnabled, RuleType = v.RuleType, Amount = v.Amount, Percent = v.Percent,
                    GraceDays = v.GraceDays, CapPerDue = v.CapPerDue, TaxApplies = v.TaxApplies, FeeTypes = types.Where(f => v.FeeTypeIds.Contains(f.FeeTypeId)).Select(f => f.Name).ToList(),
                    CreatedAt = v.CreatedAt, CreatedBy = v.CreatedByName, State = State(v), CanDelete = v.EffectiveFrom > today,
                }).ToList(),
            };
        }

        public async Task<ApiResponse<LateFeeRuleDto>> GetRuleAsync(string? schoolId, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<LateFeeRuleDto>(400, TenantMessages.NoSchool, null);
            try { return Result(200, "Successfully fetched", await BuildAsync(schoolId, today ?? SchoolClock.Today(), ct)); }
            catch (Exception ex) { _logger.LogError(ex, "Late fee rule could not be read"); return Result<LateFeeRuleDto>(500, "The late fee settings could not be read. Please try again.", null); }
        }

        private sealed record Candidate(LateFeeVersionRow? Version, int Code, string? Error);

        /// <summary>Checks a request the same way for the preview and the save, and turns it into the version it would add.</summary>
        private async Task<Candidate> ReadAsync(string schoolId, SaveLateFeeRuleRequest request, DateOnly today, CancellationToken ct)
        {
            Candidate Bad(string message, int code = 400) => new(null, code, message);
            var type = string.IsNullOrWhiteSpace(request.RuleType) ? null : request.RuleType.Trim().ToUpperInvariant();
            if (type != null && !LateFeeRuleTypes.All.Contains(type)) return Bad("The rule type must be FLAT, PER_DAY or PERCENT.");
            if (request.GraceDays is < 0 or > 365) return Bad("The grace days must be between 0 and 365.");
            if (request.CapPerDue is <= 0) return Bad("The cap per due must be above 0 (leave it empty for no cap).");
            if (request.Amount is <= 0) return Bad("The late fee amount must be above 0.");
            if (request.Percent is <= 0 or > 100) return Bad("The late fee percentage must be above 0 and at most 100.");
            if (request.Enabled)
            {
                if (type == null) return Bad("Choose how the late fee is worked out (a flat amount, an amount per day, or a percentage).");
                if (type is LateFeeRuleTypes.Flat or LateFeeRuleTypes.PerDay && (request.Amount ?? 0) <= 0) return Bad(type == LateFeeRuleTypes.Flat ? "Enter the flat late fee amount." : "Enter the late fee amount per day.");
                if (type == LateFeeRuleTypes.Percent && (request.Percent ?? 0) <= 0) return Bad("Enter the late fee percentage (above 0 and up to 100).");
            }
            var ids = (request.FeeTypeIds ?? new()).ToHashSet();
            var own = (await _repo.ListFeeTypesAsync(schoolId, ct)).Select(f => f.FeeTypeId).ToHashSet();
            if (!ids.IsSubsetOf(own)) return Bad("A fee type was not found.", 404);   // another school's fee type is a 404, never confirmed

            // the date: never inside a closed year; in the past, no earlier than the start of the oldest open year
            var from = request.EffectiveFrom ?? today;
            var limits = await _repo.GetYearLimitsAsync(schoolId, from, ct);
            if (limits.ClosedYearName != null) return Bad($"{from:dd MMM yyyy} is inside {limits.ClosedYearName}, which is closed. Choose a date in an open year.", 409);
            if (from < today && (limits.OldestOpenStart is not { } start || from < start))
                return Bad(limits.OldestOpenStart is { } s2 && s2 < today ? $"The date can't be earlier than {s2:dd MMM yyyy}, the start of the oldest open academic year." : "A past date can't be used: there is no open academic year that started before today.");

            // only the figure that belongs to the chosen type is kept
            return new Candidate(new LateFeeVersionRow
            {
                EffectiveFrom = from, IsEnabled = request.Enabled, RuleType = type, Amount = type is LateFeeRuleTypes.Flat or LateFeeRuleTypes.PerDay ? request.Amount : null,
                Percent = type == LateFeeRuleTypes.Percent ? request.Percent : null, GraceDays = request.GraceDays, CapPerDue = request.CapPerDue, TaxApplies = request.TaxApplies, FeeTypeIds = ids,
            }, 200, null);
        }

        private static bool SameRule(LateFeeVersionRow a, LateFeeVersionRow b) =>
            (a.IsEnabled, a.RuleType, a.Amount, a.Percent, a.GraceDays, a.CapPerDue, a.TaxApplies) == (b.IsEnabled, b.RuleType, b.Amount, b.Percent, b.GraceDays, b.CapPerDue, b.TaxApplies) && a.FeeTypeIds.SetEquals(b.FeeTypeIds);

        public async Task<ApiResponse<LateFeeRuleDto>> SaveRuleAsync(string? schoolId, long userId, SaveLateFeeRuleRequest request, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<LateFeeRuleDto>(400, TenantMessages.NoSchool, null);
            if (request == null) return Result<LateFeeRuleDto>(400, "The request is empty.", null);
            try
            {
                var asOf = today ?? SchoolClock.Today();
                var read = await ReadAsync(schoolId, request, asOf, ct);
                if (read.Version == null) return Result<LateFeeRuleDto>(read.Code, read.Error!, null);
                var there = LateFeeVersions.For(await _repo.GetVersionsAsync(schoolId, ct), read.Version.EffectiveFrom);
                if (there != null && SameRule(there, read.Version)) return Result(200, "Nothing changed: that rule already applies from that date.", await BuildAsync(schoolId, asOf, ct));
                await _repo.AddVersionAsync(schoolId, userId, read.Version, ct);
                return Result(200, $"The late fee rule was saved. It applies to installments due on or after {read.Version.EffectiveFrom:dd MMM yyyy}.", await BuildAsync(schoolId, asOf, ct));
            }
            catch (Exception ex) { _logger.LogError(ex, "Late fee rule could not be saved"); return Result<LateFeeRuleDto>(500, "The late fee settings could not be saved. Please try again.", null); }
        }

        public async Task<ApiResponse<LateFeeImpactDto>> ImpactAsync(string? schoolId, SaveLateFeeRuleRequest request, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<LateFeeImpactDto>(400, TenantMessages.NoSchool, null);
            if (request == null) return Result<LateFeeImpactDto>(400, "The request is empty.", null);
            try
            {
                var asOf = today ?? SchoolClock.Today();
                var read = await ReadAsync(schoolId, request, asOf, ct);
                if (read.Version == null) return Result<LateFeeImpactDto>(read.Code, read.Error!, null);
                var added = read.Version;
                added.VersionId = long.MaxValue;   // it would be the newest entry of its date
                var now = await _repo.GetVersionsAsync(schoolId, ct);
                var then = now.Append(added).ToList();
                var dues = await _repo.ListOverdueAsync(schoolId, added.EffectiveFrom, asOf, ct);
                var collected = (await _repo.GetCollectedAsync(schoolId, dues.Select(d => d.FeeDueId).ToList(), ct)).ToDictionary(c => c.FeeDueId, c => c.Amount);
                var dto = new LateFeeImpactDto { EffectiveFrom = added.EffectiveFrom };
                var students = new HashSet<string>();
                foreach (var d in dues)
                {
                    decimal Charge(List<LateFeeVersionRow> versions) => LateFeeVersions.Charging(versions, d.DueDate, d.FeeTypeId) is { } v
                        ? LateFeeMath.Charge(LateFeeVersions.Values(v), d.DueDate, asOf, d.Outstanding, collected.GetValueOrDefault(d.FeeDueId))?.Amount ?? 0m : 0m;
                    var (before, after) = (Charge(now), Charge(then));
                    if (before == after) continue;
                    if (before == 0) { dto.NewlyChargeableCount++; dto.NewlyChargeableTotal += after; students.Add(d.StudentId); }
                    else if (after == 0) { dto.NoLongerCount++; dto.NoLongerTotal += before; }
                    else { dto.ChangedCount++; dto.ChangedDifference += after - before; }
                }
                dto.NewlyChargeableStudents = students.Count;
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { _logger.LogError(ex, "Late fee preview of a rule change failed"); return Result<LateFeeImpactDto>(500, "The effect of this change could not be worked out. Please try again.", null); }
        }

        public async Task<ApiResponse<LateFeeRuleDto>> DeleteVersionAsync(string? schoolId, long userId, long versionId, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<LateFeeRuleDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var asOf = today ?? SchoolClock.Today();
                return await _repo.DeleteFutureVersionAsync(schoolId, userId, versionId, asOf, ct) switch
                {
                    LateFeeVersionDelete.NotFound => Result<LateFeeRuleDto>(404, "That version was not found.", null),
                    LateFeeVersionDelete.AlreadyEffective => Result<LateFeeRuleDto>(409, "This version has already taken effect, so it can't be removed. Save a new version instead.", null),
                    _ => Result(200, "The future version was deleted.", await BuildAsync(schoolId, asOf, ct)),
                };
            }
            catch (Exception ex) { _logger.LogError(ex, "Late fee rule version {VersionId} could not be deleted", versionId); return Result<LateFeeRuleDto>(500, "The version could not be deleted. Please try again.", null); }
        }

        public async Task<ApiResponse<LateFeePreviewDto>> PreviewAsync(string? schoolId, string studentId, LateFeePreviewRequest request, CancellationToken ct, DateOnly? today = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<LateFeePreviewDto>(400, TenantMessages.NoSchool, null);
            if (request == null) return Result<LateFeePreviewDto>(400, "The request is empty.", null);
            try
            {
                if (!await _repo.StudentExistsAsync(schoolId, studentId, ct)) return Result<LateFeePreviewDto>(404, "Student not found.", null);
                var asOf = today ?? SchoolClock.Today();
                var dto = new LateFeePreviewDto { Today = asOf };
                var versions = await _repo.GetVersionsAsync(schoolId, ct);
                var current = LateFeeVersions.For(versions, asOf);

                // the plan: what this payment applies to which due (explicit allocations, or the oldest dues first)
                var plan = new List<(LateFeeDueRow Due, decimal Applied)>();
                if (request.Allocations is { Count: > 0 })
                {
                    var dues = (await _repo.GetDuesAsync(schoolId, studentId, request.Allocations.Select(a => a.FeeDueId).Distinct().ToList(), ct)).ToDictionary(d => d.FeeDueId);
                    foreach (var a in request.Allocations)
                    {
                        if (!dues.TryGetValue(a.FeeDueId, out var d)) return Result<LateFeePreviewDto>(400, "One or more installments do not belong to this student.", null);
                        if (a.Amount > d.AmountDue - d.AmountPaid) return Result<LateFeePreviewDto>(400, $"The installment due {d.DueDate:dd MMM yyyy} has only {d.AmountDue - d.AmountPaid:0.00} outstanding, so {a.Amount:0.00} can't be applied to it.", null);
                        plan.Add((d, a.Amount));
                    }
                }
                else if (request.Amount is > 0)
                {
                    var left = request.Amount.Value;
                    foreach (var d in await _repo.ListOutstandingDuesAsync(schoolId, studentId, ct))
                    {
                        if (left <= 0) break;
                        var take = Math.Min(left, d.AmountDue - d.AmountPaid);
                        plan.Add((d, take)); left -= take;
                    }
                    if (left > 0) return Result<LateFeePreviewDto>(400, "The amount is more than the student has outstanding.", null);
                }
                else return Result<LateFeePreviewDto>(400, "Give an amount or the installments being paid.", null);

                // each installment under the version in force on ITS due date
                var flagged = plan.Select(p => (p.Due, p.Applied, Version: LateFeeVersions.Charging(versions, p.Due.DueDate, p.Due.FeeTypeId))).Where(p => p.Version != null).ToList();
                var shown = flagged.Count > 0 ? flagged[0].Version : current is { IsEnabled: true } ? current : plan.Select(p => LateFeeVersions.For(versions, p.Due.DueDate)).FirstOrDefault(v => v is { IsEnabled: true });
                dto.RuleEnabled = shown != null;
                if (shown == null) { dto.Note = "The school does not charge a late fee."; return Result(200, "Successfully fetched", dto); }
                dto.RuleType = shown.RuleType; dto.GraceDays = shown.GraceDays;
                var collected = (await _repo.GetCollectedAsync(schoolId, flagged.Select(p => p.Due.FeeDueId).ToList(), ct)).ToDictionary(c => c.FeeDueId, c => c.Amount);
                var taxable = 0m;
                foreach (var (due, applied, version) in flagged)
                {
                    var c = LateFeeMath.Charge(LateFeeVersions.Values(version!), due.DueDate, asOf, applied, collected.GetValueOrDefault(due.FeeDueId));
                    if (c == null) continue;
                    if (version!.TaxApplies) taxable += c.Amount;
                    dto.Lines.Add(new LateFeePreviewLineDto { FeeDueId = due.FeeDueId, FeeType = due.FeeTypeName, DueDate = due.DueDate, DaysLate = c.DaysLate, DaysCharged = c.DaysCharged, BaseAmount = c.BaseAmount, ComputedTotal = c.ComputedTotal, AlreadyCollected = c.AlreadyCollected, Amount = c.Amount });
                }
                dto.Total = dto.Lines.Sum(l => l.Amount);
                if (taxable > 0 && request.TaxTypeId is long taxId)
                {
                    var tax = await _repo.GetTaxTypeAsync(schoolId, taxId, ct);
                    if (tax == null) return Result<LateFeePreviewDto>(404, "Tax type not found.", null);
                    if (tax.IsActive) { dto.TaxName = tax.Name; dto.TaxAmount = TaxMath.TaxOn(taxable, tax.RatePercent); }
                }
                dto.Note = dto.Lines.Count == 0 ? "No late fee applies to this payment." : null;
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { _logger.LogError(ex, "Late fee preview failed for {StudentId}", studentId); return Result<LateFeePreviewDto>(500, "The late fee could not be worked out. Please try again.", null); }
        }
    }
}
