using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>The read-only student directory: the school's currently enrolled students with the few fields needed to identify one. The school comes from the token; nothing is written.</summary>
    public class StudentDirectoryService : IStudentDirectoryService
    {
        public const int DefaultPageSize = 25, MaxPageSize = 100, MaxSearchLength = 100;

        private readonly IStudentDirectoryRepository _repo;
        private readonly ILogger<StudentDirectoryService> _logger;
        public StudentDirectoryService(IStudentDirectoryRepository repo, ILogger<StudentDirectoryService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<StudentDirectoryPageDto>> ListAsync(string? schoolId, long? classId, long? sectionId, string? search, int page, int pageSize, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentDirectoryPageDto>(400, TenantMessages.NoSchool, null);
            if (search != null && search.Trim().Length > MaxSearchLength) return Result<StudentDirectoryPageDto>(400, $"The search text can be at most {MaxSearchLength} characters.", null);
            page = Math.Max(page, 1);
            pageSize = pageSize <= 0 ? DefaultPageSize : Math.Min(pageSize, MaxPageSize);
            try
            {
                var active = await _repo.GetActiveStatusIdAsync(ct) ?? throw new InvalidOperationException("The Active status is missing from lut_status.");
                var dto = new StudentDirectoryPageDto { Page = page, PageSize = pageSize };
                var year = await _repo.GetCurrentYearNameAsync(schoolId, ct);
                if (year != null)
                {
                    var skip = (int)Math.Min((long)(page - 1) * pageSize, int.MaxValue);
                    var (total, rows) = await _repo.ListAsync(schoolId, active, classId, sectionId, search, skip, pageSize, ct);
                    dto.Total = total;
                    dto.Students = rows.Select(r => Fill(new StudentDirectoryRowDto(), r, year)).ToList();
                }
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<StudentDirectoryPageDto>(ex, "listing the student directory"); }
        }

        public async Task<ApiResponse<StudentDirectoryProfileDto>> GetAsync(string? schoolId, string studentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentDirectoryProfileDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var active = await _repo.GetActiveStatusIdAsync(ct) ?? throw new InvalidOperationException("The Active status is missing from lut_status.");
                var year = await _repo.GetCurrentYearNameAsync(schoolId, ct);
                var row = year == null ? null : await _repo.GetAsync(schoolId, active, studentId, ct);
                // unknown, another school's, left and inactive all look the same
                if (row == null) return Result<StudentDirectoryProfileDto>(404, "Student not found.", null);
                var dto = Fill(new StudentDirectoryProfileDto(), row, year!);
                dto.AdmissionDate = DateOnly.FromDateTime(row.AdmissionDate);
                dto.StatusName = StatusNames.Active;
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<StudentDirectoryProfileDto>(ex, "reading a directory profile"); }
        }

        private static T Fill<T>(T dto, StudentDirectoryRow r, string yearName) where T : StudentDirectoryRowDto
        {
            dto.StudentId = r.StudentId;
            dto.AdmissionNumber = r.AdmissionNumber;
            dto.FullName = Join(r.FirstName, r.MiddleName, r.LastName);
            dto.DateOfBirth = DateOnly.FromDateTime(r.DateOfBirth);
            var guardian = Join(r.PrimaryGuardianFirstName, r.PrimaryGuardianLastName);
            dto.PrimaryGuardianName = guardian.Length == 0 ? null : guardian;
            dto.RollNumber = r.RollNumber;
            dto.ClassName = r.ClassName;
            dto.SectionName = r.SectionName;
            dto.AcademicYearName = yearName;
            return dto;
        }

        private static string Join(params string?[] parts) => string.Join(" ", parts.Where(p => !string.IsNullOrWhiteSpace(p)).Select(p => p!.Trim()));

        private static ApiResponse<T> Result<T>(int code, string message, T? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
