namespace smss_api_db_layer.@interface
{
    /// <summary>The database function's refusal: <see cref="Code"/> is NOT_FOUND, PLATFORM, NOT_INACTIVE, HAS_PAYMENTS or another guard of script 44.</summary>
    public class SchoolDeletionRefusedException : Exception
    {
        public string Code { get; }
        public SchoolDeletionRefusedException(string code, Exception inner) : base(code, inner) => Code = code;
    }

    /// <summary>Permanent deletion of one school (script 44: public.smss_delete_school).</summary>
    public interface ISchoolDeletionRepository
    {
        /// <summary>The function's JSON: blockers, schoolCode, schoolName, tables, total. Changes nothing.</summary>
        Task<string> PreviewAsync(string schoolId, CancellationToken ct);
        /// <summary>Deletes the school in one statement (all or nothing) and writes the deletion log row. Returns the same JSON plus logId.</summary>
        Task<string> DeleteAsync(string schoolId, long userId, string reason, CancellationToken ct);
        Task<string?> GetPasswordHashAsync(long userId, CancellationToken ct);
        /// <summary>True when a school that still exists uses this code (ignoring case): its folders must not be removed.</summary>
        Task<bool> IsSchoolCodeInUseAsync(string schoolCode, CancellationToken ct);
        Task MarkFilesRemovedAsync(long logId, CancellationToken ct);
    }
}
