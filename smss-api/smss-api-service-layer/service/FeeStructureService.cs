using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class FeeStructureService : IFeeStructureService
    {
        private const string DuplicateMessage = "A fee structure already exists for this class and academic year.";

        private readonly IFeeStructureRepository _repo;
        private readonly IStudentFeeBillingService _billing;
        private readonly ILogger<FeeStructureService> _logger;

        public FeeStructureService(IFeeStructureRepository repo, IStudentFeeBillingService billing, ILogger<FeeStructureService> logger)
        {
            _repo = repo;
            _billing = billing;
            _logger = logger;
        }

        public async Task<ApiResponse<object>> GetAllAsync(string? schoolId, long? academicYearId, long? classId)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var rows = await _repo.GetListAsync(schoolId, academicYearId, classId);
                return Ok(200, "Successfully fetched", rows.Select(r => ToSummary(new FeeStructureSummaryResponse(), r.Structure, r.AcademicYearName, r.ClassName, r.LineCount)).ToList());
            }
            catch (Exception ex) { return Error(ex, "fetching fee structures"); }
        }

        // Header + lines in one response. 404 for another school's structure too.
        public async Task<ApiResponse<object>> GetByIdAsync(string? schoolId, long id)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var header = await _repo.GetByIdAsync(schoolId, id);
                if (header == null) return Fail(404, "Fee structure not found");
                return Ok(200, "Successfully fetched", await ToDetailAsync(header));
            }
            catch (Exception ex) { return Error(ex, "fetching fee structure"); }
        }

        public async Task<ApiResponse<object>> GetFrequenciesAsync()
        {
            try
            {
                var items = await _repo.GetFrequenciesAsync();
                return Ok(200, "Successfully fetched", items.Select(f => new FeeFrequencyResponse
                {
                    FrequencyId = f.FrequencyId, FrequencyName = f.FrequencyName, FrequencyCode = f.FrequencyCode
                }).ToList());
            }
            catch (Exception ex) { return Error(ex, "fetching fee frequencies"); }
        }

        public async Task<ApiResponse<object>> CreateAsync(string? schoolId, CreateFeeStructureRequest req)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                // Ids come from the client: every school-owned one must belong to THIS school
                if (await _repo.GetAcademicYearNameAsync(schoolId, req.AcademicYearId!.Value) == null)
                    return Fail(400, "The selected academic year was not found for your school.");
                if (await _repo.IsYearClosedAsync(schoolId, req.AcademicYearId.Value)) return Fail(409, ClosedYear.Message);
                if (await _repo.GetClassNameAsync(schoolId, req.ClassId!.Value) == null)
                    return Fail(400, "The selected class was not found for your school.");
                if (await _repo.StructureExistsAsync(schoolId, req.AcademicYearId.Value, req.ClassId.Value))
                    return Fail(409, DuplicateMessage);

                var range = await _repo.GetYearRangeAsync(schoolId, req.AcademicYearId.Value);
                var error = await ValidateLinesAsync(schoolId, req.Details, existingFeeTypeIds: null, range);
                if (error != null) return Fail(400, error);

                var now = DateTime.UtcNow;
                var entity = new TbFeeStructures
                {
                    SchoolId = schoolId,
                    AcademicYearId = req.AcademicYearId.Value,
                    ClassId = req.ClassId.Value,
                    StructureName = req.StructureName.Trim(),
                    IsActive = true,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                foreach (var l in req.Details) entity.Details.Add(NewLine(l, now, range!.Value.Start));   // a brand new structure has no students: lines start with the year

                await _repo.AddAsync(entity);
                await _repo.SaveChangesAsync();   // header + lines in one transaction

                return Ok(201, "Fee structure created successfully", await ToDetailAsync(entity));
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Fail(409, DuplicateMessage); }
            catch (Exception ex) { return Error(ex, "creating fee structure"); }
        }

        public async Task<ApiResponse<object>> UpdateAsync(string? schoolId, long id, UpdateFeeStructureRequest req, long userId = 0)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                // One structure save at a time per school: the lock is held until the sync below has finished, so two admins cannot sync the same structure together.
                await using var tx = await _repo.BeginTransactionAsync();
                await _repo.LockStructureSavesAsync(schoolId);

                var entity = await _repo.GetWithDetailsForUpdateAsync(schoolId, id);
                if (entity == null) return Fail(404, "Fee structure not found");
                if (await _repo.IsYearClosedAsync(schoolId, entity.AcademicYearId)) return Fail(409, ClosedYear.Message);   // the header and every line

                var range = await _repo.GetYearRangeAsync(schoolId, entity.AcademicYearId);
                // A line already on the structure may keep an inactive fee type; only NEW lines need an active one
                var existingIds = entity.Details.Select(d => d.FeeTypeId).ToHashSet();
                var error = await ValidateLinesAsync(schoolId, req.Details, existingIds, range);
                if (error != null) return Fail(400, error);

                var now = DateTime.UtcNow;
                var today = SchoolClock.Today();
                var wanted = req.Details.ToDictionary(l => l.FeeTypeId!.Value);
                var hasStudents = await _repo.HasAssignedStudentsAsync(schoolId, entity.FeeStructureId);

                // ---- the rules for lines that students already have dues for (checked BEFORE anything is changed) ----
                var duesToRemove = new List<TbStudentFeeDue>();
                var movedEarlier = new HashSet<long>();
                foreach (var d in entity.Details.Where(d => wanted.ContainsKey(d.FeeTypeId)))
                {
                    var l = wanted[d.FeeTypeId];
                    var frequencyChanged = l.FrequencyId!.Value != d.FrequencyId;
                    var newEffective = l.EffectiveFrom ?? d.EffectiveFrom;
                    var movesLater = newEffective > d.EffectiveFrom;
                    if (newEffective < d.EffectiveFrom) movedEarlier.Add(d.FeeTypeId);   // moving it earlier never creates dues by itself
                    if (!frequencyChanged && !movesLater) continue;

                    var lineDues = await _repo.GetLineDuesAsync(schoolId, entity.FeeStructureId, d.FeeTypeId);
                    if (frequencyChanged && lineDues.Count > 0)
                        return Fail(409, "The frequency of this fee can't be changed because students already have dues for it. Add a new line with its own effective date instead (and remove this one if it should stop).");

                    if (movesLater && lineDues.Count > 0)
                    {
                        if (lineDues.Any(x => x.AmountPaid > 0))
                            return Fail(409, "The effective date of this fee can't move later because payments have already been made against it.");
                        var before = lineDues.Where(x => x.DueDate < newEffective).ToList();
                        if (before.Count > 0 && !req.ConfirmDueRemoval)
                            return new ApiResponse<object>
                            {
                                Status = false, StatusCode = 409,
                                Message = $"Moving the effective date to {newEffective:dd MMM yyyy} removes {before.Count} unpaid due(s) worth {before.Sum(x => x.AmountDue):0.00}. Confirm to continue.",
                                Data = new { confirmationRequired = true, duesCount = before.Count, totalAmount = before.Sum(x => x.AmountDue) }
                            };
                        duesToRemove.AddRange(before);
                    }
                }

                // ---- removing a line: the dry run. Counts and amounts of what it would delete, answered as a 409 until the request carries the confirmation ----
                var removedLines = entity.Details.Where(d => !wanted.ContainsKey(d.FeeTypeId)).ToList();
                var removals = new List<LineRemovalImpactDto>();
                if (removedLines.Count > 0)
                {
                    var names = (await _repo.GetLinesAsync(entity.FeeStructureId)).ToDictionary(x => x.FeeTypeId, x => x.FeeTypeName);
                    foreach (var line in removedLines)
                        removals.Add(await RemovalImpactAsync(schoolId, entity.FeeStructureId, line.FeeTypeId, names.GetValueOrDefault(line.FeeTypeId, "this fee"), today));
                    if (removals.Any(r => r.Items > 0) && !req.ConfirmLineRemoval)
                    {
                        var pastN = removals.Sum(r => r.PastCount); var futN = removals.Sum(r => r.FutureCount);
                        return new ApiResponse<object>
                        {
                            Status = false, StatusCode = 409,
                            Message = $"Removing {string.Join(", ", removals.Select(r => r.FeeTypeName))} deletes {pastN + futN} unpaid due(s) worth {removals.Sum(r => r.PastAmount + r.FutureAmount):0.00} " +
                                      $"({pastN} past, {futN} future) and switches off {removals.Sum(r => r.ItemsDeactivated)} student fee item(s) that have payments. Dues with a payment are kept. Confirm to continue.",
                            Data = new
                            {
                                confirmationRequired = true, kind = "LINE_REMOVAL", lines = removals,
                                pastCount = pastN, pastAmount = removals.Sum(r => r.PastAmount), futureCount = futN, futureAmount = removals.Sum(r => r.FutureAmount),
                                itemsDeactivated = removals.Sum(r => r.ItemsDeactivated), itemsRemoved = removals.Sum(r => r.ItemsRemoved)
                            }
                        };
                    }
                    // confirmed (or nothing to confirm): one audit row per removed line, in the same transaction as the removal itself
                    foreach (var r in removals)
                        _repo.AddRemovalLog(new TbFeeLineRemovalLog
                        {
                            SchoolId = schoolId, FeeStructureId = entity.FeeStructureId, FeeTypeId = r.FeeTypeId, FeeTypeName = r.FeeTypeName,
                            ItemsDeactivated = r.ItemsDeactivated, ItemsRemoved = r.ItemsRemoved, PastDuesDeleted = r.PastCount, PastAmount = r.PastAmount,
                            FutureDuesDeleted = r.FutureCount, FutureAmount = r.FutureAmount, PaidDuesKept = r.PaidDuesKept, CreatedBy = userId, CreatedAt = now
                        });
                }

                // Lines are matched on fee type (unique per structure): update in place, add new ones, remove dropped ones
                _repo.RemoveDetails(removedLines);
                var dueDayChanges = new List<(long FeeTypeId, int NewDueDay)>();
                foreach (var d in entity.Details.Where(d => wanted.ContainsKey(d.FeeTypeId)))
                {
                    var l = wanted[d.FeeTypeId];
                    var newDueDay = l.DueDay is int dd ? (short?)dd : null;
                    if (newDueDay != null && newDueDay != d.DueDay) dueDayChanges.Add((d.FeeTypeId, newDueDay.Value));
                    d.FrequencyId = l.FrequencyId!.Value;
                    d.Amount = l.Amount!.Value;
                    d.DueDay = newDueDay;
                    d.EffectiveFrom = l.EffectiveFrom ?? d.EffectiveFrom;
                    d.UpdatedAt = now;
                }
                // a NEW line starts today when students are already on the structure (never billing the months before it was added), else with the year
                var newLineDefault = range is { } rr ? (hasStudents ? Max(rr.Start, Min(today, rr.End)) : rr.Start) : today;
                foreach (var l in req.Details.Where(l => !existingIds.Contains(l.FeeTypeId!.Value))) entity.Details.Add(NewLine(l, now, newLineDefault));

                await _repo.RemoveDuesAsync(duesToRemove.Select(d => d.FeeDueId).ToList());   // unpaid dues before a later effective date, confirmed above
                entity.StructureName = req.StructureName.Trim();
                entity.UpdatedAt = now;
                await _repo.SaveChangesAsync();

                // Students already on this structure: first move the unpaid future due dates for a changed due day (payment history is
                // never rewritten), then bring their fee items and installments in line with the new lines / amounts / effective dates.
                foreach (var (feeTypeId, newDueDay) in dueDayChanges)
                    await _billing.ApplyDueDayChangeAsync(schoolId, entity.FeeStructureId, feeTypeId, newDueDay, default);
                await _billing.SyncStructureAsync(schoolId, entity.FeeStructureId, default, movedEarlier);

                var detail = await ToDetailAsync(entity);
                await tx.CommitAsync();
                return Ok(200, "Fee structure updated successfully", detail);
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Fail(409, "A fee type appears twice on this structure."); }
            catch (Exception ex) { return Error(ex, "updating fee structure"); }
        }

        /// <summary>
        /// What the sync does to the students' items of a removed line, worked out beforehand: an item with a payment is kept but switched off and loses its UNPAID dues; an item with no payment is
        /// removed with all its dues; a due with any payment (even part-paid) is never touched. Past = due before today.
        /// </summary>
        private async Task<LineRemovalImpactDto> RemovalImpactAsync(string schoolId, long structureId, long feeTypeId, string name, DateOnly today)
        {
            var impact = new LineRemovalImpactDto { FeeTypeId = feeTypeId, FeeTypeName = name };
            foreach (var item in (await _repo.GetLineRemovalFactsAsync(schoolId, structureId, feeTypeId)).GroupBy(f => f.ItemId))
            {
                var dues = item.Where(f => f.DueDate != null).ToList();
                impact.Items++;
                if (dues.Any(f => f.AmountPaid > 0)) impact.ItemsDeactivated++; else impact.ItemsRemoved++;
                impact.PaidDuesKept += dues.Count(f => f.AmountPaid > 0);
                foreach (var f in dues.Where(f => f.AmountPaid == 0))
                {
                    if (f.DueDate!.Value < today) { impact.PastCount++; impact.PastAmount += f.AmountDue; }
                    else { impact.FutureCount++; impact.FutureAmount += f.AmountDue; }
                }
            }
            return impact;
        }

        private static DateOnly Max(DateOnly a, DateOnly b) => a > b ? a : b;
        private static DateOnly Min(DateOnly a, DateOnly b) => a < b ? a : b;

        public async Task<ApiResponse<object>> ToggleStatusAsync(string? schoolId, long id)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var entity = await _repo.GetByIdAsync(schoolId, id, track: true);
                if (entity == null) return Fail(404, "Fee structure not found");
                if (await _repo.IsYearClosedAsync(schoolId, entity.AcademicYearId)) return Fail(409, ClosedYear.Message);

                entity.IsActive = !entity.IsActive;
                entity.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync();

                return Ok(200, entity.IsActive ? "Fee structure activated successfully" : "Fee structure deactivated successfully", await ToDetailAsync(entity));
            }
            catch (Exception ex) { return Error(ex, "toggling fee structure status"); }
        }

        // ---------------- helpers ----------------
        /// <summary>Null when the lines are acceptable, otherwise the message to return with a 400.</summary>
        private async Task<string?> ValidateLinesAsync(string schoolId, List<FeeStructureLineRequest> lines, HashSet<long>? existingFeeTypeIds, (DateOnly Start, DateOnly End, bool IsCurrent)? yearRange)
        {
            // an effective date has to lie inside the structure's academic year: after the year ends there is nothing left to charge, before it starts is not this year
            foreach (var l in lines.Where(l => l.EffectiveFrom != null))
            {
                if (yearRange is not { } r) return "The academic year of this structure was not found.";
                if (l.EffectiveFrom!.Value > r.End) return $"A fee can't take effect after the academic year ends ({r.End:dd MMM yyyy}).";
                if (l.EffectiveFrom.Value < r.Start) return $"A fee can't take effect before the academic year starts ({r.Start:dd MMM yyyy}).";
            }

            var typeIds = lines.Select(l => l.FeeTypeId!.Value).ToList();
            if (typeIds.Distinct().Count() != typeIds.Count)
                return "A fee type can appear only once on a fee structure.";

            var flags = await _repo.GetFeeTypeActiveFlagsAsync(schoolId, typeIds);
            var systemTypes = await _repo.GetSystemFeeTypeIdsAsync(schoolId, typeIds) ?? new HashSet<long>();
            foreach (var id in typeIds)
            {
                if (!flags.TryGetValue(id, out var active)) return "One or more fee types were not found for your school.";
                var isNewLine = existingFeeTypeIds == null || !existingFeeTypeIds.Contains(id);
                if (isNewLine && !active) return "An inactive fee type cannot be added to a fee structure. Activate it first.";
                // transport is billed from the student's transport assignment (amount by area), so it can never be a line of a class fee structure; an old line is left alone until someone removes it
                if (isNewLine && systemTypes.Contains(id)) return "The Transport fee is charged through each student's transport assignment (amount by area), so it cannot be added to a fee structure.";
            }

            var frequencyIds = lines.Select(l => l.FrequencyId!.Value).Distinct().ToList();
            var valid = await _repo.GetActiveFrequencyIdsAsync(frequencyIds);
            if (frequencyIds.Any(f => !valid.Contains(f))) return "One or more fee frequencies are not valid.";

            // A recurring fee falls due on a day of the month, so it needs one; a single charge does not
            var codes = (await _repo.GetFrequenciesAsync()).ToDictionary(f => f.FrequencyId, f => f.FrequencyCode);
            foreach (var l in lines)
            {
                if (FeeSchedule.IsRecurring(codes[l.FrequencyId!.Value]) && l.DueDay == null)
                    return "A due day (1-31) is required for Monthly, Quarterly and Half-Yearly fees.";
            }

            return null;
        }

        private static TbFeeStructureDetails NewLine(FeeStructureLineRequest l, DateTime now, DateOnly defaultEffectiveFrom) => new()
        {
            FeeTypeId = l.FeeTypeId!.Value,
            FrequencyId = l.FrequencyId!.Value,
            Amount = l.Amount!.Value,
            DueDay = l.DueDay is int d ? (short)d : null,
            EffectiveFrom = l.EffectiveFrom ?? defaultEffectiveFrom,
            CreatedAt = now,
            UpdatedAt = now
        };

        private async Task<FeeStructureResponse> ToDetailAsync(TbFeeStructures s)
        {
            var year = await _repo.GetAcademicYearNameAsync(s.SchoolId, s.AcademicYearId) ?? string.Empty;
            var cls = await _repo.GetClassNameAsync(s.SchoolId, s.ClassId) ?? string.Empty;
            var lines = await _repo.GetLinesAsync(s.FeeStructureId);

            var dto = ToSummary(new FeeStructureResponse(), s, year, cls, lines.Count);
            dto.HasAssignedStudents = await _repo.HasAssignedStudentsAsync(s.SchoolId, s.FeeStructureId);
            var withDues = await _repo.GetFeeTypeIdsWithDuesAsync(s.SchoolId, s.FeeStructureId);
            dto.Details = lines.Select(l => new FeeStructureLineResponse
            {
                FeeStructureDetailId = l.FeeStructureDetailId, FeeTypeId = l.FeeTypeId, FeeTypeName = l.FeeTypeName, FeeTypeCode = l.FeeTypeCode,
                FrequencyId = l.FrequencyId, FrequencyName = l.FrequencyName, Amount = l.Amount, DueDay = l.DueDay, EffectiveFrom = l.EffectiveFrom, HasDues = withDues.Contains(l.FeeTypeId)
            }).ToList();
            return dto;
        }

        private static T ToSummary<T>(T dto, TbFeeStructures s, string yearName, string className, int lineCount) where T : FeeStructureSummaryResponse
        {
            dto.FeeStructureId = s.FeeStructureId;
            dto.SchoolId = s.SchoolId;
            dto.AcademicYearId = s.AcademicYearId;
            dto.AcademicYearName = yearName;
            dto.ClassId = s.ClassId;
            dto.ClassName = className;
            dto.StructureName = s.StructureName;
            dto.IsActive = s.IsActive;
            dto.StatusName = s.IsActive ? StatusNames.Active : StatusNames.Inactive;
            dto.LineCount = lineCount;
            dto.CreatedAt = s.CreatedAt;
            dto.UpdatedAt = s.UpdatedAt;
            return dto;
        }

        private static bool IsUniqueViolation(DbUpdateException ex) =>
            ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

        private static ApiResponse<object> Ok(int code, string message, object data) =>
            new() { Status = true, StatusCode = code, Message = message, Data = data };

        private static ApiResponse<object> Fail(int code, string message) =>
            new() { Status = false, StatusCode = code, Message = message, Data = null };

        private ApiResponse<object> Error(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Fail(500, "Something went wrong. Please try again later.");
        }
    }
}
