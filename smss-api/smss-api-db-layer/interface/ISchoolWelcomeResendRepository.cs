namespace smss_api_db_layer.@interface
{
    /// <summary>What "Resend welcome" needs to know about a school, read from the database: the School Admin login and the two places the welcome goes.</summary>
    public sealed record WelcomeResendTarget(
        string SchoolId, string SchoolName, bool IsPlatformSchool,
        long? AdminUserId, string? AdminLoginId,
        string? PrimaryContactEmail, string? SchoolEmail, string? WhatsAppNumber);

    public interface ISchoolWelcomeResendRepository
    {
        /// <summary>The school with its School Admin login (the user whose id equals the school id) and contact points, or null when there is no such school. Read only.</summary>
        Task<WelcomeResendTarget?> GetTargetAsync(string schoolId, CancellationToken ct);

        /// <summary>How many "Resend welcome" resets the school has had since <paramref name="sinceUtc"/>: the password-reset audit rows whose reason starts with the marker.</summary>
        Task<int> CountResendsSinceAsync(string schoolId, string reasonPrefix, DateTime sinceUtc, CancellationToken ct);

        /// <summary>Writes the per-channel result into the audit row the reset just wrote (the newest one for this login and caller). No password is ever in it.</summary>
        Task SetResendResultAsync(long targetUserId, long byUserId, string reasonPrefix, string reason, CancellationToken ct);
    }
}
