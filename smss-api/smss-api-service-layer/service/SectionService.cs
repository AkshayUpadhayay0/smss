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
    public class SectionService : ISectionService
    {
        private const string DuplicateMessage = "This class already has a section with this name.";
        private const string InvalidClassMessage = "The selected class was not found for your school.";

        private readonly ISectionRepository _repo;
        private readonly ILogger<SectionService> _logger;

        public SectionService(ISectionRepository repo, ILogger<SectionService> logger)
        {
            _repo = repo;
            _logger = logger;
        }

        public async Task<ApiResponse<object>> GetAllAsync(string? schoolId, long? classId, long? academicYearId = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var rows = await _repo.GetBySchoolAsync(schoolId, classId, academicYearId);
                var names = await StatusNamesAsync();
                return Ok(200, "Successfully fetched", rows.Select(r => ToResponse(r, names)).ToList());
            }
            catch (Exception ex) { return Error(ex, "fetching sections"); }
        }

        // 404 for another school's row too, so ids from other schools can't be probed
        public async Task<ApiResponse<object>> GetByIdAsync(string? schoolId, long id)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var row = await _repo.GetWithClassByIdAsync(schoolId, id);
                if (row == null) return Fail(404, "Section not found");
                return Ok(200, "Successfully fetched", ToResponse(row, await StatusNamesAsync()));
            }
            catch (Exception ex) { return Error(ex, "fetching section"); }
        }

        public async Task<ApiResponse<object>> CreateAsync(string? schoolId, CreateSectionRequest req)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var classId = req.ClassId!.Value;
                // The DB would accept another school's class_id, so this check is what keeps tenants apart
                if (await _repo.GetClassAsync(schoolId, classId) == null) return Fail(400, InvalidClassMessage);

                // the section is offered in the year the admin is setting up: never an implied "current year"
                if (req.AcademicYearId is null or <= 0) return Fail(400, "academicYearId is required.");
                var year = await _repo.GetYearAsync(schoolId, req.AcademicYearId.Value);
                if (year == null) return Fail(400, "The selected academic year was not found for your school.");
                if (year.ClosedAt != null) return Fail(409, ClosedYear.Message);
                if (!await _repo.IsClassOfferedAsync(schoolId, year.AcademicYearId, classId))
                    return Fail(409, $"The class is not offered in {year.YearName}. Offer the class in that year first, then add the section.");

                var name = req.SectionName.Trim();
                if (await _repo.ExistsAsync(classId, name)) return Fail(409, DuplicateMessage);

                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType);
                if (activeId == null) return ConfigError("Active status missing from lut_status");

                var now = DateTime.UtcNow;
                var entity = new TbSections
                {
                    SchoolId = schoolId,
                    ClassId = classId,
                    SectionName = name,
                    MaxStrength = (short?)req.MaxStrength,
                    StatusId = activeId,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                await using (var tx = await _repo.BeginTransactionAsync())
                {
                    await _repo.AddAsync(entity);
                    await _repo.SaveChangesAsync();
                    await _repo.OfferInYearAsync(schoolId, entity.SectionId, year.AcademicYearId);   // follows its class into the year being set up
                    await tx.CommitAsync();
                }

                return await RespondAsync(201, "Section created successfully", schoolId, entity.SectionId);
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Fail(409, DuplicateMessage); }
            catch (Exception ex) { return Error(ex, "creating section"); }
        }

        public async Task<ApiResponse<object>> UpdateAsync(string? schoolId, long id, UpdateSectionRequest req)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var entity = await _repo.GetByIdAsync(schoolId, id, track: true);
                if (entity == null) return Fail(404, "Section not found");

                var classId = req.ClassId!.Value;
                if (await _repo.GetClassAsync(schoolId, classId) == null) return Fail(400, InvalidClassMessage);

                var name = req.SectionName.Trim();
                if (await _repo.ExistsAsync(classId, name, excludeId: id)) return Fail(409, DuplicateMessage);

                var movedClass = entity.ClassId != classId;
                if (movedClass)
                {
                    // renaming (a typo fix) is always allowed; moving to another class only while NOTHING has ever used the section, because enrolments, attendance, fees, report cards,
                    // timetables and homework all show the section's class: moving it would silently change history
                    var history = await _repo.GetHistoryAsync(schoolId, id);
                    if (history.Count > 0)
                        return Fail(409, $"This section can't be moved to another class because it has been used: {string.Join(", ", history.Take(6))}{(history.Count > 6 ? $" and {history.Count - 6} more kinds of records" : "")}. Create a new section under the other class instead, or rename this one.");
                    var missing = await _repo.GetYearsWhereClassNotOfferedAsync(schoolId, id, classId);
                    if (missing.Count > 0)
                        return Fail(409, $"This section is offered in {string.Join(", ", missing)}, where the new class is not offered. Offer the new class there first (Academic Setup).");
                }
                await using (var tx = await _repo.BeginTransactionAsync())
                {
                    // the section's offering rows are updated IN PLACE (never deleted) before the section itself changes class; the key between them is deferred to the commit
                    if (movedClass) await _repo.MoveOfferingsAsync(schoolId, id, classId);
                    entity.ClassId = classId;
                    entity.SectionName = name;
                    entity.MaxStrength = (short?)req.MaxStrength;
                    entity.UpdatedAt = DateTime.UtcNow;
                    await _repo.SaveChangesAsync();
                    await tx.CommitAsync();
                }

                return await RespondAsync(200, "Section updated successfully", schoolId, id);
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Fail(409, DuplicateMessage); }
            catch (Exception ex) { return Error(ex, "updating section"); }
        }

        public async Task<ApiResponse<object>> ToggleStatusAsync(string? schoolId, long id)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, TenantMessages.NoSchool);
            try
            {
                var entity = await _repo.GetByIdAsync(schoolId, id, track: true);
                if (entity == null) return Fail(404, "Section not found");

                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType);
                var inactiveId = await _repo.GetStatusIdByNameAsync(StatusNames.Inactive, StatusNames.GeneralType);
                if (activeId == null || inactiveId == null)
                    return ConfigError("'Active'/'Inactive' general status is missing in lut_status");

                var deactivating = entity.StatusId == activeId;
                if (deactivating)
                {
                    var use = await _repo.GetUseAsync(schoolId, id);
                    if (use.Count > 0) return Fail(409, $"This section can't be deactivated while it is in use in an open academic year: {string.Join("; ", use)}.");
                }
                entity.StatusId = deactivating ? inactiveId : activeId;
                entity.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync();

                return await RespondAsync(200, deactivating ? "Section deactivated successfully" : "Section activated successfully", schoolId, id);
            }
            catch (Exception ex) { return Error(ex, "toggling section status"); }
        }

        // ---------------- helpers ----------------
        // Re-reads the saved row through the join so every response carries the class name
        private async Task<ApiResponse<object>> RespondAsync(int code, string message, string schoolId, long id)
        {
            var row = await _repo.GetWithClassByIdAsync(schoolId, id);
            return row == null ? Fail(404, "Section not found") : Ok(code, message, ToResponse(row, await StatusNamesAsync()));
        }

        private async Task<Dictionary<int, string>> StatusNamesAsync() =>
            (await _repo.GetGeneralStatusesAsync(StatusNames.GeneralType)).ToDictionary(s => s.Sid, s => s.Name);

        private static SectionResponse ToResponse(SectionWithClass r, Dictionary<int, string> statusNames)
        {
            var s = r.Section;
            return new SectionResponse
            {
                SectionId = s.SectionId,
                SchoolId = s.SchoolId,
                ClassId = s.ClassId,
                ClassName = r.ClassName,
                ClassSequenceOrder = r.ClassSequenceOrder,
                SectionName = s.SectionName,
                MaxStrength = s.MaxStrength,
                StatusId = s.StatusId,
                StatusName = s.StatusId is int sid && statusNames.TryGetValue(sid, out var n) ? n : null,
                CreatedAt = s.CreatedAt,
                UpdatedAt = s.UpdatedAt
            };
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

        private ApiResponse<object> ConfigError(string detail)
        {
            _logger.LogError("Configuration problem: {Detail}", detail);
            return Fail(500, "The system is not configured correctly. Please contact support.");
        }
    }
}
