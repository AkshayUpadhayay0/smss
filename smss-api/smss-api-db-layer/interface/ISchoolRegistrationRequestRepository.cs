using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>A request with the things the reviewer should know about it, worked out against the registered schools and the other waiting requests.</summary>
    public record RegistrationRequestRow(
        TbSchoolRegistrationRequest Request, bool SchoolCodeRegistered, bool OtherRequestSameCode, bool EmailUsedBySchool, bool MobileUsedBySchool, string? DecidedBy);

    public interface ISchoolRegistrationRequestRepository
    {
        // ---- public side
        Task AddAsync(TbSchoolRegistrationRequest request, CancellationToken ct);
        Task DeleteAsync(long requestId, CancellationToken ct);
        /// <summary>Removes requests whose email was never verified and that are older than the cutoff.</summary>
        Task<int> DeleteUnverifiedBeforeAsync(DateTime cutoffUtc, CancellationToken ct);
        /// <summary>Removes REJECTED requests decided before the cutoff. Approved requests are kept.</summary>
        Task<int> DeleteRejectedBeforeAsync(DateTime cutoffUtc, CancellationToken ct);
        Task<int> CodeSendsForEmailSinceAsync(string email, DateTime sinceUtc, CancellationToken ct);
        Task<int> CodeSendsSinceAsync(DateTime sinceUtc, CancellationToken ct);
        Task<TbSchoolRegistrationRequest?> FindByTokenHashAsync(string tokenHash, CancellationToken ct);
        /// <summary>Counts one code attempt in a single statement. False when the allowed attempts are already used up.</summary>
        Task<bool> TryCountAttemptAsync(long requestId, int maxAttempts, CancellationToken ct);
        /// <summary>Stores a new code, only while the request still waits for one, has sends left and the last send is old enough.</summary>
        Task<bool> TryReplaceCodeAsync(long requestId, string codeHash, DateTime expiresUtc, DateTime nowUtc, DateTime lastSendBeforeUtc, int maxSends, CancellationToken ct);
        Task<bool> TryMarkVerifiedAsync(long requestId, DateTime nowUtc, CancellationToken ct);
        Task<bool> SchoolCodeRegisteredAsync(string schoolCode, CancellationToken ct);
        Task<bool> EmailHasWaitingRequestAsync(string email, long exceptRequestId, CancellationToken ct);

        // ---- Super Admin
        /// <summary>Verified requests only (never AWAITING_CODE). <paramref name="status"/> PENDING also covers one being approved; null = all.</summary>
        Task<(List<RegistrationRequestRow> Rows, int Total)> ListAsync(string? status, string? search, int page, int pageSize, CancellationToken ct);
        Task<RegistrationRequestRow?> GetAsync(long requestId, CancellationToken ct);
        Task<int> CountWaitingAsync(CancellationToken ct);
        /// <summary>PENDING (or a claim left behind before <paramref name="staleBeforeUtc"/>) to APPROVING, in one statement.</summary>
        Task<bool> TryClaimAsync(long requestId, DateTime nowUtc, DateTime staleBeforeUtc, CancellationToken ct);
        Task ReleaseClaimAsync(long requestId, DateTime nowUtc, CancellationToken ct);
        Task MarkApprovedAsync(long requestId, string schoolId, long? userId, DateTime nowUtc, CancellationToken ct);
        Task<bool> TryRejectAsync(long requestId, string? reason, long userId, DateTime nowUtc, DateTime staleBeforeUtc, CancellationToken ct);
        /// <summary>The school that has this code AND this contact email: what an interrupted approval of the same request created.</summary>
        Task<string?> FindSchoolByCodeAndContactAsync(string schoolCode, string email, CancellationToken ct);
    }
}
