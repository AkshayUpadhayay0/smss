using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The student picker's search (read-only). It only FINDS students: who may be left, certified, corrected or moved is still decided by the existing rules when the action runs. The school comes from the
    /// token; the term is trimmed, must have at least 2 characters, is escaped for ILIKE (% _ \) and always a parameter; at most 20 rows, ordered by name.
    /// </summary>
    public class StudentSearchService : IStudentSearchService
    {
        public const int MinLength = 2, MaxLength = 100, MaxResults = 20;
        public static readonly string[] Scopes = { "LIVE", "LEFT", "PROMOTION_OUTCOME" };

        private readonly IStudentSearchRepository _repo;
        private readonly ILogger<StudentSearchService> _logger;
        public StudentSearchService(IStudentSearchRepository repo, ILogger<StudentSearchService> logger) { _repo = repo; _logger = logger; }

        private static ApiResponse<List<StudentSearchResultDto>> Result(int code, string message, List<StudentSearchResultDto>? data) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };

        /// <summary>The contains-pattern for ILIKE with backslash as the escape character: the term's own % _ and \ are literal.</summary>
        public static string EscapePattern(string term) => "%" + EscapeLiteral(term) + "%";
        private static string EscapeLiteral(string term) => term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

        public static string OutcomeLabel(string? outcome) => outcome switch
        {
            null or "" => "Enrolled",
            "LEFT" => "Left",
            "TRANSFERRED_OUT" => "Transferred out",
            "PASSED_OUT" => "Passed out",
            "PROMOTED" => "Promoted",
            "REPEATED" => "Repeated",
            var other => other,
        };

        public async Task<ApiResponse<List<StudentSearchResultDto>>> SearchAsync(string? schoolId, string? q, string? scope, long? yearId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result(400, TenantMessages.NoSchool, null);
            var term = q?.Trim() ?? "";
            if (term.Length < MinLength) return Result(400, $"Type at least {MinLength} characters of the student's name or admission number.", null);
            if (term.Length > MaxLength) return Result(400, $"The search text can be at most {MaxLength} characters.", null);
            if (scope == null || !Scopes.Contains(scope, StringComparer.Ordinal)) return Result(400, "The scope must be LIVE, LEFT or PROMOTION_OUTCOME.", null);
            try
            {
                var query = new StudentSearchQuery(term, EscapePattern(term), EscapeLiteral(term) + "%");
                List<StudentSearchRow> rows;
                switch (scope)
                {
                    case "LIVE": rows = await _repo.SearchLiveAsync(schoolId, query, MaxResults, ct); break;
                    case "LEFT": rows = await _repo.SearchLeftAsync(schoolId, query, MaxResults, ct); break;
                    default:
                        if (yearId is null or <= 0) return Result(400, "Choose the academic year to search in.", null);
                        if (!await _repo.YearBelongsToSchoolAsync(schoolId, yearId.Value, ct)) return Result(404, "The academic year was not found.", null);   // another school's year is the same 404
                        rows = await _repo.SearchPromotionOutcomeAsync(schoolId, yearId.Value, query, MaxResults, ct);
                        break;
                }
                return Result(200, "Successfully fetched", rows.Take(MaxResults).Select(r => new StudentSearchResultDto
                {
                    StudentId = r.StudentId, Name = r.Name, AdmissionNumber = r.AdmissionNumber, ClassName = r.ClassName, SectionName = r.SectionName, Label = OutcomeLabel(r.Outcome), YearName = r.YearName,
                }).ToList());
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error while searching students");
                return Result(500, "Something went wrong. Please try again later.", null);
            }
        }
    }
}
