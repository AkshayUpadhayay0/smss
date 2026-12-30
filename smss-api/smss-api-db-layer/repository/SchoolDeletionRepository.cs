using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class SchoolDeletionRepository : ISchoolDeletionRepository
    {
        private const string Marker = "smss_delete_school:";
        private const int TimeoutSeconds = 600;
        private readonly dbContext _db;
        public SchoolDeletionRepository(dbContext db) => _db = db;

        public Task<string> PreviewAsync(string schoolId, CancellationToken ct) =>
            RunAsync("SELECT public.smss_delete_school(@school, false)::text AS \"Value\"", ct,
                new NpgsqlParameter("school", NpgsqlDbType.Text) { Value = schoolId });

        public Task<string> DeleteAsync(string schoolId, long userId, string reason, CancellationToken ct) =>
            RunAsync("SELECT public.smss_delete_school(@school, true, @user, @reason)::text AS \"Value\"", ct,
                new NpgsqlParameter("school", NpgsqlDbType.Text) { Value = schoolId },
                new NpgsqlParameter("user", NpgsqlDbType.Bigint) { Value = userId },
                new NpgsqlParameter("reason", NpgsqlDbType.Text) { Value = reason });

        private async Task<string> RunAsync(string sql, CancellationToken ct, params object[] parameters)
        {
            var previous = _db.Database.GetCommandTimeout();
            _db.Database.SetCommandTimeout(TimeoutSeconds);
            try
            {
                // ToListAsync, not First: EF must send the statement as written, once
                var rows = await _db.Database.SqlQueryRaw<string>(sql, parameters).ToListAsync(ct);
                return rows[0];
            }
            catch (Exception ex) when (Refusal(ex) is { } code)
            {
                throw new SchoolDeletionRefusedException(code, ex);
            }
            finally { _db.Database.SetCommandTimeout(previous); }
        }

        private static string? Refusal(Exception? ex)
        {
            for (; ex != null; ex = ex.InnerException)
                if (ex is PostgresException p && p.MessageText.StartsWith(Marker, StringComparison.Ordinal))
                    return p.MessageText[Marker.Length..].Split(' ')[0];
            return null;
        }

        public Task<string?> GetPasswordHashAsync(long userId, CancellationToken ct) =>
            _db.Users.AsNoTracking().Where(u => u.UserId == userId).Select(u => u.PasswordHash).FirstOrDefaultAsync(ct);

        public Task<bool> IsSchoolCodeInUseAsync(string schoolCode, CancellationToken ct)
        {
            var code = schoolCode.ToLower();
            return _db.Schools.AsNoTracking().AnyAsync(s => s.SchoolCode!.ToLower() == code, ct);
        }

        public Task MarkFilesRemovedAsync(long logId, CancellationToken ct) =>
            _db.Database.ExecuteSqlInterpolatedAsync($"UPDATE public.tb_school_deletion_log SET files_removed = true WHERE log_id = {logId}", ct);
    }
}
