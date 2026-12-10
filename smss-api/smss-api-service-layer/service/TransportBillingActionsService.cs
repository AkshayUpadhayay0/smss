using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// (a) An area fee change, previewed then applied: by default the new fee is for NEW assignments only; on request it is also applied to students already assigned, and then only their unpaid, not-yet-due
    /// installments change (the shared generator keeps paid and already-due ones). (b) Billing the assignments that were made before transport billing existed. School Admin only (the controller decides);
    /// the school comes from the token. Every outcome is one transaction under a per-school lock; a closed year is never touched (its assignments are not even listed).
    /// </summary>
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

        // ============================================================ (a) area fee change
        public async Task<ApiResponse<AreaFeeChangePreviewDto>> PreviewAreaFeeChangeAsync(string? schoolId, long areaId, AreaFeeChangeRequest? request, long userId, CancellationToken ct)
        {
            var (r, preview) = await AreaFeeCoreAsync(schoolId, areaId, request, userId, apply: false, ct);
            return preview != null ? Result(200, "Preview", preview) : Result<AreaFeeChangePreviewDto>(r!.StatusCode, r.Message, null);
        }

        public async Task<ApiResponse<AreaFeeChangeResultDto>> ApplyAreaFeeChangeAsync(string? schoolId, long areaId, AreaFeeChangeRequest? request, long userId, CancellationToken ct)
        {
            if (request?.Confirm != true) return Result<AreaFeeChangeResultDto>(400, "Confirm the change after looking at the preview.", null);
            var (r, preview) = await AreaFeeCoreAsync(schoolId, areaId, request, userId, apply: true, ct);
            return r!.StatusCode == 200 && r.Data != null ? Result(200, r.Message, r.Data) : Result<AreaFeeChangeResultDto>(r.StatusCode == 200 ? 500 : r.StatusCode, r.Message, null);
        }

        private record CoreResult(int StatusCode, string Message, AreaFeeChangeResultDto? Data);

        private async Task<(CoreResult? Result, AreaFeeChangePreviewDto? Preview)> AreaFeeCoreAsync(string? schoolId, long areaId, AreaFeeChangeRequest? request, long userId, bool apply, CancellationToken ct)
        {
            CoreResult Fail(int code, string message) => new(code, message, null);
            if (string.IsNullOrWhiteSpace(schoolId)) return (Fail(400, TenantMessages.NoSchool), null);
            if (request == null) return (Fail(400, "Send the new fee."), null);
            if (request.NewFee < 0 || request.NewFee > 99999999.99m || decimal.Round(request.NewFee, 2) != request.NewFee) return (Fail(400, "Enter a fee of 0 or more with at most 2 decimals."), null);
            try
            {
                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);
                if (activeId == null) return (Fail(500, $"Status '{StatusNames.Active}' ({StatusNames.GeneralType}) is missing in lut_status"), null);
                var area = await _repo.GetAreaAsync(schoolId, areaId, ct);
                if (area == null) return (Fail(404, "Transport area not found."), null);     // another school's area looks exactly like a missing one

                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockBillingAsync(schoolId, ct);
                var currentFee = await _repo.GetAreaFeeAsync(schoolId, areaId, ct) ?? 0m;     // read again under the lock
                if (currentFee != request.ExpectedCurrentFee) return (Fail(409, $"The fee of '{area.Name}' is now {currentFee:0.##}, not {request.ExpectedCurrentFee:0.##}: someone changed it. Reload and look at the preview again."), null);
                if (request.NewFee == currentFee) return (Fail(400, $"The fee of '{area.Name}' is already {currentFee:0.##}."), null);

                var preview = new AreaFeeChangePreviewDto { AreaId = areaId, AreaName = area.Name, CurrentFee = currentFee, NewFee = request.NewFee, ApplyToExisting = request.ApplyToExisting };
                var students = 0; var dues = 0;
                if (request.ApplyToExisting)
                {
                    var feeType = await _repo.EnsureTransportFeeTypeAsync(schoolId, ct);
                    var assigned = await _repo.ListActiveAssignmentsAsync(schoolId, areaId, activeId.Value, feeType.FeeTypeId, ct);
                    var ids = assigned.Select(a => a.Row.StudentId).Distinct().ToList();
                    var before = await _repo.GetTransportDuesAsync(schoolId, ids, ct);
                    var now = Now;
                    var oldFees = assigned.ToDictionary(a => a.Row.StudentTransportId, a => a.Row.FeeAmount);
                    var toSync = new List<TransportAssignmentFull>();
                    foreach (var a in assigned)
                    {
                        var old = a.Row.FeeAmount;
                        if (old == request.NewFee) continue;
                        a.Row.FeeAmount = request.NewFee; a.Row.ChangedBy = userId; a.Row.UpdatedAt = now;     // the locked fee follows the area; an override still wins over it
                        await _repo.AddHistoryAsync(new TbStudentTransportHistory
                        {
                            SchoolId = schoolId, StudentTransportId = a.Row.StudentTransportId, StudentId = a.Row.StudentId, AcademicYearId = a.Row.AcademicYearId, EventType = TbStudentTransportHistory.Repriced,
                            AreaId = areaId, PreviousAreaId = areaId, FeeAmount = request.NewFee, PreviousFeeAmount = old, EffectiveDate = SchoolClock.Today(),
                            Reason = $"Area fee changed from {old:0.##} to {request.NewFee:0.##}", CreatedBy = userId, CreatedAt = now
                        }, ct);
                        if (a.HasTransportItem && a.Row.OverrideAmount == null) toSync.Add(a);
                    }
                    await _repo.SaveChangesAsync(ct);
                    foreach (var a in toSync) await _billing.SyncAsync(schoolId, a.Row.StudentId, a.Row.AcademicYearId, null, ct);
                    var after = await _repo.GetTransportDuesAsync(schoolId, ids, ct);
                    var today = SchoolClock.Today();
                    foreach (var a in assigned)
                    {
                        var b = before.Where(d => d.StudentId == a.Row.StudentId && d.AcademicYearId == a.Row.AcademicYearId); var f = after.Where(d => d.StudentId == a.Row.StudentId && d.AcademicYearId == a.Row.AcademicYearId);
                        var (create, remove, keep) = TransportDiff.Compare(b, f, today);
                        var row = new AreaFeeChangeStudentDto
                        {
                            StudentId = a.Row.StudentId, StudentName = a.StudentName, AcademicYearName = a.YearName, OldFee = oldFees[a.Row.StudentTransportId], NewFee = request.NewFee,
                            DuesCreated = create.Count, DuesRemoved = remove.Count, DuesKept = keep.Count, AmountCreated = create.Sum(d => d.AmountDue), AmountRemoved = remove.Sum(d => d.AmountDue)
                        };
                        row.Status = a.Row.OverrideAmount != null ? "OVERRIDE_KEPT" : !a.HasTransportItem ? "NOT_BILLED_YET" : create.Count + remove.Count > 0 ? "WILL_CHANGE" : "NO_CHANGE";
                        preview.Students.Add(row);
                        if (row.Status == "WILL_CHANGE") { students++; dues += remove.Count; }
                    }
                }
                preview.StudentsAffected = students; preview.DuesAffected = dues;

                await _repo.UpdateAreaFeeAsync(schoolId, areaId, request.NewFee, ct);                    // new assignments are priced at the new fee from here on
                if (!apply) return (null, preview);                                                      // disposed without a commit: nothing above is kept

                var change = new TbTransportAreaFeeChange
                {
                    SchoolId = schoolId, AreaId = areaId, OldFee = currentFee, NewFee = request.NewFee, Mode = request.ApplyToExisting ? "APPLY_TO_UNPAID_FUTURE" : "NEW_ONLY",
                    StudentsAffected = students, DuesAffected = dues, CreatedBy = userId, CreatedAt = Now
                };
                await _repo.AddAreaFeeChangeAsync(change, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return (new CoreResult(200, request.ApplyToExisting ? "Fee changed and applied to the students already assigned" : "Fee changed for new assignments", new AreaFeeChangeResultDto
                {
                    ChangeId = change.ChangeId, Mode = change.Mode, OldFee = currentFee, NewFee = request.NewFee, StudentsAffected = students, DuesAffected = dues
                }), null);
            }
            catch (Exception ex) { var e = Error<AreaFeeChangeResultDto>(ex, "changing a transport area fee"); return (Fail(e.StatusCode, e.Message), null); }
        }

        // ============================================================ (b) bill the assignments that already exist
        public async Task<ApiResponse<BillExistingPreviewDto>> PreviewBillExistingAsync(string? schoolId, long userId, CancellationToken ct)
        {
            var (r, preview, _) = await BillCoreAsync(schoolId, userId, apply: false, ct);
            return preview != null ? Result(200, "Preview", preview) : Result<BillExistingPreviewDto>(r!.StatusCode, r.Message, null);
        }

        public async Task<ApiResponse<BillExistingResultDto>> ApplyBillExistingAsync(string? schoolId, BillExistingRequest? request, long userId, CancellationToken ct)
        {
            if (request?.Confirm != true) return Result<BillExistingResultDto>(400, "Confirm after looking at the preview.", null);
            var (r, _, result) = await BillCoreAsync(schoolId, userId, apply: true, ct);
            return result != null ? Result(200, result.StudentsBilled == 0 ? "Nothing to bill" : "Transport billed", result) : Result<BillExistingResultDto>(r!.StatusCode, r.Message, null);
        }

        private async Task<(ApiResponse<object>? Error, BillExistingPreviewDto? Preview, BillExistingResultDto? Result)> BillCoreAsync(string? schoolId, long userId, bool apply, CancellationToken ct)
        {
            ApiResponse<object> Fail(int code, string message) => Result<object>(code, message, null);
            if (string.IsNullOrWhiteSpace(schoolId)) return (Fail(400, TenantMessages.NoSchool), null, null);
            try
            {
                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);
                if (activeId == null) return (Fail(500, $"Status '{StatusNames.Active}' ({StatusNames.GeneralType}) is missing in lut_status"), null, null);
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockBillingAsync(schoolId, ct);
                var feeType = await _repo.EnsureTransportFeeTypeAsync(schoolId, ct);
                if (!feeType.IsActive) return (Fail(409, "The Transport fee type is switched off. Switch it on in Fee Setup > Fee Types first."), null, null);
                var setting = await _repo.GetBillingSettingAsync(schoolId, ct);
                var unbilled = (await _repo.ListActiveAssignmentsAsync(schoolId, null, activeId.Value, feeType.FeeTypeId, ct)).Where(a => !a.HasTransportItem).ToList();

                var preview = new BillExistingPreviewDto { Frequency = setting.FrequencyName, DueDay = setting.DueDay };
                var now = Now; var today = SchoolClock.Today();
                foreach (var a in unbilled)
                {
                    var row = new BillExistingStudentDto { StudentId = a.Row.StudentId, StudentName = a.StudentName, AcademicYearName = a.YearName, AreaName = a.AreaName, EffectiveFee = a.Row.EffectiveFee };
                    if (a.HasStructureTransportItem)
                    {
                        row.SkipReason = "Already has a Transport fee from the class fee structure. Remove that line from the structure first.";
                        preview.Skipped++; preview.Students.Add(row); continue;
                    }
                    await _billing.SyncAsync(schoolId, a.Row.StudentId, a.Row.AcademicYearId, null, ct);
                    var made = (await _repo.GetTransportDuesAsync(schoolId, new[] { a.Row.StudentId }, ct)).Where(d => d.AcademicYearId == a.Row.AcademicYearId).ToList();
                    row.DuesToCreate = made.Count; row.AmountToCreate = made.Sum(d => d.AmountDue);
                    await _repo.AddHistoryAsync(new TbStudentTransportHistory
                    {
                        SchoolId = schoolId, StudentTransportId = a.Row.StudentTransportId, StudentId = a.Row.StudentId, AcademicYearId = a.Row.AcademicYearId, EventType = TbStudentTransportHistory.Billed,
                        AreaId = a.Row.AreaId, FeeAmount = a.Row.FeeAmount, OverrideAmount = a.Row.OverrideAmount, EffectiveDate = today,
                        Reason = $"Existing assignment billed: {made.Count} installment(s)", CreatedBy = userId, CreatedAt = now
                    }, ct);
                    preview.StudentsToBill++; preview.DuesToCreate += row.DuesToCreate; preview.AmountToCreate += row.AmountToCreate; preview.Students.Add(row);
                }
                if (!apply) return (null, preview, null);                                   // disposed without a commit: nothing above is kept
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return (null, null, new BillExistingResultDto { StudentsBilled = preview.StudentsToBill, DuesCreated = preview.DuesToCreate, AmountCreated = preview.AmountToCreate, Skipped = preview.Skipped });
            }
            catch (Exception ex) { var e = Error<object>(ex, "billing the existing transport assignments"); return (Fail(e.StatusCode, e.Message), null, null); }
        }
    }
}
