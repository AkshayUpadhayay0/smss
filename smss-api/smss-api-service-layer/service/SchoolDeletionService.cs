using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Permanent deletion of one school. The rules (never the platform school, only an Inactive one, never one with a subscription payment) and the delete
    /// itself live in the database function of script 44. This adds what only the API knows: the Super Admin's password, the school code typed back, and the
    /// upload folders, which are removed AFTER the database commit (a failure there never undoes the delete; the log row keeps files_removed = false).
    /// </summary>
    public class SchoolDeletionService : ISchoolDeletionService
    {
        public const int MaxWrongPasswords = 5;
        private static readonly TimeSpan WrongPasswordWindow = TimeSpan.FromMinutes(15);

        private readonly ISchoolDeletionRepository _repo;
        private readonly ISchoolFolderRemover _folders;
        private readonly IPartnerSchoolCache _mapCache;
        private readonly IMemoryCache _cache;
        private readonly ILogger<SchoolDeletionService> _logger;

        public SchoolDeletionService(ISchoolDeletionRepository repo, ISchoolFolderRemover folders, IPartnerSchoolCache mapCache, IMemoryCache cache, ILogger<SchoolDeletionService> logger)
        {
            _repo = repo; _folders = folders; _mapCache = mapCache; _cache = cache; _logger = logger;
        }

        public async Task<ApiResponse<SchoolDeletionPreviewDto>> GetPreviewAsync(string schoolId, CancellationToken ct)
        {
            try
            {
                var id = schoolId?.Trim() ?? "";
                var found = Parse(await _repo.PreviewAsync(id, ct));
                if (found.Blockers.Contains("NOT_FOUND")) return Fail<SchoolDeletionPreviewDto>(404, "School not found.");
                return Ok("Successfully fetched", new SchoolDeletionPreviewDto
                {
                    SchoolId = id, SchoolCode = found.SchoolCode, SchoolName = found.SchoolName,
                    CanDelete = found.Blockers.Count == 0, Blockers = found.Blockers.Select(Sentence).ToList(),
                    Students = found.Count("tb_students"), Employees = found.Count("tb_employees"), Logins = found.Count("tb_users"),
                    FeePayments = found.Count("tb_fee_payments"), TotalRows = found.Total,
                });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<SchoolDeletionPreviewDto>(ex, schoolId); }
        }

        public async Task<ApiResponse<SchoolDeletionResultDto>> DeleteAsync(string schoolId, DeleteSchoolRequest request, long callerUserId, CancellationToken ct)
        {
            try
            {
                var id = schoolId?.Trim() ?? "";
                var reason = request?.Reason?.Trim() ?? "";
                if (reason.Length < 5 || reason.Length > 500) return Fail<SchoolDeletionResultDto>(400, "Please give a reason (5 to 500 characters).");

                var found = Parse(await _repo.PreviewAsync(id, ct));
                if (found.Blockers.Contains("NOT_FOUND")) return Fail<SchoolDeletionResultDto>(404, "School not found.");
                if (found.Blockers.Count > 0) return Fail<SchoolDeletionResultDto>(409, Sentence(found.Blockers[0]));
                if (!string.Equals(request!.SchoolCode?.Trim(), found.SchoolCode, StringComparison.OrdinalIgnoreCase))
                    return Fail<SchoolDeletionResultDto>(400, "The school code does not match this school.");

                // 400, never 401: the web app signs the user out on 401
                var key = $"school-delete-wrong:{callerUserId}";
                var wrong = _cache.TryGetValue(key, out int w) ? w : 0;
                if (wrong >= MaxWrongPasswords) return Fail<SchoolDeletionResultDto>(429, "Too many wrong passwords. Please wait 15 minutes and try again.");
                var hash = await _repo.GetPasswordHashAsync(callerUserId, ct);
                if (hash == null || !PasswordHelper.Verify(request.Password ?? "", hash))
                {
                    _cache.Set(key, wrong + 1, WrongPasswordWindow);
                    return Fail<SchoolDeletionResultDto>(400, "Your password is not correct.");
                }
                _cache.Remove(key);

                // Not cancellable from here: a closed browser tab must not leave the person unsure whether it happened
                var done = Parse(await _repo.DeleteAsync(id, callerUserId, reason, CancellationToken.None));
                _logger.LogWarning("School {SchoolId} permanently deleted by user {UserId}: {Rows} rows", id, callerUserId, done.Total);
                _mapCache.Invalidate();
                var filesRemoved = await RemoveFilesAsync(done);

                return Ok(filesRemoved ? "The school has been permanently deleted." : "The school has been deleted, but some of its files could not be removed from the server.",
                    new SchoolDeletionResultDto { SchoolId = id, SchoolName = done.SchoolName, RowsDeleted = done.Total, FilesRemoved = filesRemoved });
            }
            catch (SchoolDeletionRefusedException ex)
            {
                _logger.LogError(ex, "Deleting school {SchoolId} was refused by the database ({Code}); nothing was deleted", schoolId, ex.Code);
                return Fail<SchoolDeletionResultDto>(409, Sentence(ex.Code));
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<SchoolDeletionResultDto>(ex, schoolId); }
        }

        private async Task<bool> RemoveFilesAsync(Outcome done)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(done.SchoolCode)) return true;   // no code, so no folder was ever made
                if (await _repo.IsSchoolCodeInUseAsync(done.SchoolCode, CancellationToken.None)) return false;
                if (!_folders.Remove(done.SchoolCode)) return false;
                await _repo.MarkFilesRemovedAsync(done.LogId, CancellationToken.None);
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Removing the files of a deleted school failed (deletion log {LogId})", done.LogId);
                return false;
            }
        }

        private static string Sentence(string code) => code switch
        {
            "PLATFORM" => "This is the platform's own school. It can never be deleted.",
            "NOT_INACTIVE" => "Only an Inactive school can be deleted. Deactivate it first.",
            "HAS_PAYMENTS" => "This school has subscription payments on record, so it cannot be deleted. Keep it Inactive.",
            "NOT_FOUND" => "School not found.",
            _ => "This school cannot be deleted safely. Nothing was deleted; the details are in the server log.",
        };

        private sealed record Outcome(List<string> Blockers, string? SchoolCode, string? SchoolName, Dictionary<string, long> Tables, long Total, long LogId)
        {
            public long Count(string table) => Tables.TryGetValue(table, out var n) ? n : 0;
        }

        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
        private static Outcome Parse(string json) => JsonSerializer.Deserialize<Outcome>(json, Json)!;

        private static ApiResponse<T> Ok<T>(string message, T data) => new() { Status = true, StatusCode = 200, Message = message, Data = data };
        private static ApiResponse<T> Fail<T>(int code, string message) => new() { Status = false, StatusCode = code, Message = message };
        private ApiResponse<T> Error<T>(Exception ex, string? schoolId)
        {
            _logger.LogError(ex, "Error while deleting (or previewing the deletion of) school {SchoolId}", schoolId);
            return Fail<T>(500, "Something went wrong. Please try again later.");
        }
    }
}
