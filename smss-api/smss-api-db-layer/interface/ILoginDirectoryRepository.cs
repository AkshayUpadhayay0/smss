namespace smss_api_db_layer.@interface
{
    public record StudentLoginDirRow(string StudentId, string Name, string? ClassName, string? SectionName, string? LoginId, bool PasswordSet, bool LoginActive);
    public record GuardianLoginDirRow(long GuardianId, string Name, string? Relationship, string? Mobile, List<string> Children, string? LoginId, bool PasswordSet, bool LoginActive);

    public interface ILoginDirectoryRepository
    {
        /// <summary>Active students of ONE school with their current class and the state of their login. Never reads another school.</summary>
        Task<List<StudentLoginDirRow>> ListStudentsAsync(string schoolId, string? search, long? classId, CancellationToken ct);
        /// <summary>Guardians (not merged away, not inactive) of Active students of ONE school with their login state.</summary>
        Task<List<GuardianLoginDirRow>> ListGuardiansAsync(string schoolId, string? search, CancellationToken ct);
    }
}
