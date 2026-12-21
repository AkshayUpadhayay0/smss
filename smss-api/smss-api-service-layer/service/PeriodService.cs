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
    public class PeriodService : IPeriodService
    {
        private const string NumberConstraint = "uq_tb_periods_schedule_number";

        private readonly IPeriodRepository _repo;
        private readonly ILogger<PeriodService> _logger;

        public PeriodService(IPeriodRepository repo, ILogger<PeriodService> logger)
        {
            _repo = repo;
            _logger = logger;
        }

        public async Task<ApiResponse<List<PeriodDto>>> ListAsync(string? schoolId, bool includeInactive, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<PeriodDto>>(400, TenantMessages.NoSchool, null);
            try
            {
                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);
                if (activeId == null) return ConfigError<List<PeriodDto>>();
                return Result(200, "Successfully fetched", (await _repo.ListAsync(schoolId, includeInactive, activeId.Value, ct)).Select(ToDto).ToList());
            }
            catch (Exception ex) { return Error<List<PeriodDto>>(ex, "listing periods"); }
        }

        public async Task<ApiResponse<PeriodDto>> CreateAsync(string? schoolId, PeriodRequest req, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<PeriodDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);
                if (activeId == null) return ConfigError<PeriodDto>();
                var type = (req.SlotType ?? SlotTypes.Period).Trim().ToUpperInvariant();
                if (type != SlotTypes.Period && type != SlotTypes.Break) return Result<PeriodDto>(400, "Slot type must be PERIOD or BREAK.", null);
                var isBreak = type == SlotTypes.Break;
                var label = string.IsNullOrWhiteSpace(req.Label) ? null : req.Label.Trim();
                if (isBreak && label == null) return Result<PeriodDto>(400, "A break needs a name, for example \"Lunch\".", null);
                if (!isBreak && req.PeriodNumber == null) return Result<PeriodDto>(400, "Period number is required.", null);
                short? number = isBreak ? null : (short)req.PeriodNumber!.Value;
                if (req.EndTime <= req.StartTime) return Result<PeriodDto>(400, "The end time must be after the start time.", null);
                if (number != null && await _repo.NumberTakenAsync(schoolId, number.Value, null, ct)) return Result<PeriodDto>(409, $"Period {number} already exists (it may be inactive: activate it instead).", null);
                var overlap = await _repo.FindOverlapAsync(schoolId, req.StartTime!.Value, req.EndTime!.Value, null, activeId.Value, ct);
                if (overlap != null) return Result<PeriodDto>(409, $"These times overlap {Name(overlap)}.", null);
                if (number != null)
                {
                    var wrongOrder = await OrderProblemAsync(schoolId, activeId.Value, null, number.Value, req.StartTime.Value, ct);
                    if (wrongOrder != null) return Result<PeriodDto>(400, wrongOrder, null);
                }

                var now = DateTime.UtcNow;
                var schedule = await _repo.EnsureDefaultScheduleAsync(schoolId, activeId.Value, ct);   // the classic Periods screen works on the default schedule
                var order = isBreak
                    ? (short)((await _repo.ListAsync(schoolId, true, activeId.Value, ct)).Select(r => (int)r.Period.SlotOrder).DefaultIfEmpty(0).Max() + 1)   // resequenced into clock order below
                    : (short)(2000 + number!.Value);
                var p = new TbPeriod { SchoolId = schoolId, ScheduleId = schedule.ScheduleId, SlotType = type, PeriodNumber = number, SlotLabel = isBreak ? label : null, SlotOrder = order, StartTime = req.StartTime.Value, EndTime = req.EndTime.Value, StatusId = activeId.Value, CreatedAt = now, UpdatedAt = now };
                await _repo.AddAsync(p, ct);
                await _repo.SaveChangesAsync(ct);
                await _repo.ResequenceAsync(schoolId, schedule.ScheduleId, ct);   // slots stay in clock-time order
                return await RowAsync(schoolId, p.PeriodId, activeId.Value, 201, isBreak ? "Break created." : "Period created.", ct);
            }
            catch (DbUpdateException ex) when ((ex.InnerException as PostgresException)?.ConstraintName == NumberConstraint)
            {
                return Result<PeriodDto>(409, "That period number was just created by someone else.", null);
            }
            catch (Exception ex) { return Error<PeriodDto>(ex, "creating a period"); }
        }

        public async Task<ApiResponse<PeriodDto>> UpdateAsync(string? schoolId, long periodId, PeriodRequest req, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<PeriodDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);
                if (activeId == null) return ConfigError<PeriodDto>();
                var p = await _repo.GetForUpdateAsync(schoolId, periodId, ct);
                if (p == null) return Result<PeriodDto>(404, "Period not found.", null);
                if (!await IsOnDefaultScheduleAsync(schoolId, p, ct)) return Result<PeriodDto>(409, OtherScheduleMessage, null);

                var isBreak = p.SlotType == SlotTypes.Break;   // the type is fixed after creation
                var label = string.IsNullOrWhiteSpace(req.Label) ? null : req.Label.Trim();
                if (isBreak && label == null) return Result<PeriodDto>(400, "A break needs a name, for example \"Lunch\".", null);
                if (!isBreak && req.PeriodNumber == null) return Result<PeriodDto>(400, "Period number is required.", null);
                short? number = isBreak ? null : (short)req.PeriodNumber!.Value;
                if (req.EndTime <= req.StartTime) return Result<PeriodDto>(400, "The end time must be after the start time.", null);
                if (number != null && await _repo.NumberTakenAsync(schoolId, number.Value, periodId, ct)) return Result<PeriodDto>(409, $"Period {number} already exists.", null);
                if (p.StatusId == activeId)
                {
                    var overlap = await _repo.FindOverlapAsync(schoolId, req.StartTime!.Value, req.EndTime!.Value, periodId, activeId.Value, ct);
                    if (overlap != null) return Result<PeriodDto>(409, $"These times overlap {Name(overlap)}.", null);
                    if (number != null)
                    {
                        var wrongOrder = await OrderProblemAsync(schoolId, activeId.Value, periodId, number.Value, req.StartTime.Value, ct);
                        if (wrongOrder != null) return Result<PeriodDto>(400, wrongOrder, null);
                    }
                }

                p.PeriodNumber = number;
                if (isBreak) p.SlotLabel = label;
                p.StartTime = req.StartTime!.Value;
                p.EndTime = req.EndTime!.Value;
                p.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                await _repo.ResequenceAsync(schoolId, p.ScheduleId, ct);
                return await RowAsync(schoolId, periodId, activeId.Value, 200, "Period updated.", ct);
            }
            catch (DbUpdateException ex) when ((ex.InnerException as PostgresException)?.ConstraintName == NumberConstraint)
            {
                return Result<PeriodDto>(409, "That period number is already taken.", null);
            }
            catch (Exception ex) { return Error<PeriodDto>(ex, "updating a period"); }
        }

        public async Task<ApiResponse<PeriodDto>> ToggleStatusAsync(string? schoolId, long periodId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<PeriodDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType, ct);
                var inactiveId = await _repo.GetStatusIdByNameAsync(StatusNames.Inactive, StatusNames.GeneralType, ct);
                if (activeId == null || inactiveId == null) return ConfigError<PeriodDto>();
                var p = await _repo.GetForUpdateAsync(schoolId, periodId, ct);
                if (p == null) return Result<PeriodDto>(404, "Period not found.", null);
                if (!await IsOnDefaultScheduleAsync(schoolId, p, ct)) return Result<PeriodDto>(409, OtherScheduleMessage, null);

                if (p.StatusId == activeId)
                {
                    var used = await _repo.ActiveEntryCountAsync(schoolId, periodId, activeId.Value, ct);
                    if (used > 0) return Result<PeriodDto>(409, $"Period {p.PeriodNumber} is used by {used} timetable {(used == 1 ? "entry" : "entries")}. Clear those first.", null);
                    p.StatusId = inactiveId.Value;
                }
                else
                {
                    var overlap = await _repo.FindOverlapAsync(schoolId, p.StartTime, p.EndTime, periodId, activeId.Value, ct);
                    if (overlap != null) return Result<PeriodDto>(409, $"Its times overlap {Name(overlap)}, so it can't be activated.", null);
                    if (p.PeriodNumber != null)
                    {
                        var wrongOrder = await OrderProblemAsync(schoolId, activeId.Value, periodId, p.PeriodNumber.Value, p.StartTime, ct);
                        if (wrongOrder != null) return Result<PeriodDto>(409, $"It can't be activated. {wrongOrder}", null);
                    }
                    p.StatusId = activeId.Value;
                }
                p.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                return await RowAsync(schoolId, periodId, activeId.Value, 200, p.StatusId == activeId ? "Period activated." : "Period deactivated.", ct);
            }
            catch (Exception ex) { return Error<PeriodDto>(ex, "toggling a period"); }
        }

        private const string OtherScheduleMessage = "This period belongs to another bell schedule. Change it under Academic Setup, Schedules.";

        private async Task<bool> IsOnDefaultScheduleAsync(string schoolId, TbPeriod p, CancellationToken ct) =>
            (await _repo.GetDefaultScheduleAsync(schoolId, ct))?.ScheduleId == p.ScheduleId;

        private static string Name(TbPeriod p) => p.SlotType == SlotTypes.Break ? $"the break \"{p.SlotLabel}\"" : $"period {p.PeriodNumber}";

        /// <summary>Number order must follow the clock among the Active numbered periods of the default schedule (null = fine).</summary>
        private async Task<string?> OrderProblemAsync(string schoolId, int activeId, long? exceptPeriodId, short number, TimeOnly start, CancellationToken ct)
        {
            var others = (await _repo.ListAsync(schoolId, false, activeId, ct))
                .Where(r => r.Period.SlotType == SlotTypes.Period && r.Period.PeriodNumber != null && r.Period.PeriodId != exceptPeriodId)
                .Select(r => (r.Period.PeriodNumber!.Value, r.Period.StartTime, r.Period.EndTime));
            return PeriodOrderRule.Check(others, number, start);
        }

        private async Task<ApiResponse<PeriodDto>> RowAsync(string schoolId, long periodId, int activeId, int code, string message, CancellationToken ct)
        {
            var row = await _repo.GetRowAsync(schoolId, periodId, activeId, ct);
            return row == null ? Result<PeriodDto>(500, "Something went wrong. Please try again later.", null) : Result(code, message, ToDto(row));
        }

        private static PeriodDto ToDto(PeriodListRow r) => new()
        {
            PeriodId = r.Period.PeriodId, SlotType = r.Period.SlotType, PeriodNumber = r.Period.PeriodNumber, Label = r.Period.SlotLabel, StartTime = r.Period.StartTime, EndTime = r.Period.EndTime, StatusName = r.StatusName, ActiveEntryCount = r.ActiveEntryCount
        };

        private ApiResponse<T> ConfigError<T>()
        {
            _logger.LogError("Configuration problem: Active / Inactive statuses are missing in lut_status");
            return Result<T>(500, "The system is not configured correctly. Please contact support.", default);
        }

        private static ApiResponse<T> Result<T>(int code, string message, T? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
