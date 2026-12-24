using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>The primary guardian of a student as the notice job needs to judge them (no secret, never logged).</summary>
    public record AlertGuardianRow(long GuardianId, string FirstName, string? LastName, string? WhatsAppNumber, DateTime? ConsentGivenAt, int StatusId, long? MergedIntoGuardianId);

    /// <summary>One student a notice may go out for. <see cref="Guardian"/> is null when the student has no primary guardian.</summary>
    public record AlertCandidate(string StudentId, string FirstName, string? MiddleName, string? LastName, AlertGuardianRow? Guardian);

    /// <summary>A student with an unpaid installment due in the send month. <see cref="Outstanding"/> = what is still owed on every unpaid installment of the school's current year due on or before the end of that month (arrears included; late fee is NOT in it);
    /// <see cref="LastDueThisMonth"/> = the latest due date among the unpaid installments due in that month.</summary>
    public record FeeDueCandidate(string StudentId, string FirstName, string? MiddleName, string? LastName, AlertGuardianRow? Guardian, decimal Outstanding, DateOnly LastDueThisMonth);

    /// <summary>
    /// Parent notices (absence today, fee due this month): the settings, the candidates and the claim log. EVERY read takes the school id. The claim is one statement, so two ticks
    /// (or two API instances) can never both send the same notice.
    /// </summary>
    public interface IParentAlertRepository
    {
        /// <summary>Settings of every school that switched absence notices on and whose school is Active.</summary>
        Task<List<TbSchoolNotificationSettings>> GetAbsentEnabledSettingsAsync(CancellationToken ct);
        /// <summary>The school's settings row, tracked for update (null when it has none).</summary>
        Task<TbSchoolNotificationSettings?> GetSettingsForUpdateAsync(string schoolId, CancellationToken ct);
        /// <summary>Settings of every school that switched fee-due notices on and whose school is Active.</summary>
        Task<List<TbSchoolNotificationSettings>> GetFeeDueEnabledSettingsAsync(CancellationToken ct);
        Task<long?> GetCurrentAcademicYearIdAsync(string schoolId, CancellationToken ct);
        Task<int?> GetActiveStatusIdAsync(CancellationToken ct);
        Task<string?> GetSchoolNameAsync(string schoolId, CancellationToken ct);

        /// <summary>
        /// Active students of the school marked Absent on <paramref name="date"/> (the attendance status is found by its code / name, never by id), without an Approved leave covering that date, and with no notice yet
        /// for that student and date (a FAILED one still under <paramref name="maxAttempts"/> counts as not yet sent). At most <paramref name="take"/>, ordered by student id.
        /// </summary>
        Task<List<AlertCandidate>> GetAbsentCandidatesAsync(string schoolId, DateOnly date, short maxAttempts, int take, CancellationToken ct);

        /// <summary>
        /// Active students (with an Active enrollment in the year) who have an unpaid installment (amount paid below amount due) due between <paramref name="monthStart"/> and <paramref name="monthEnd"/>, with the totals above, and no notice yet
        /// for that month (a FAILED one under <paramref name="maxAttempts"/> counts as not yet sent). With <paramref name="retryOnly"/> only students that have such a FAILED notice. Students with only OLDER dues are not returned. At most <paramref name="take"/>, by student id.
        /// </summary>
        Task<List<FeeDueCandidate>> GetFeeDueCandidatesAsync(string schoolId, long academicYearId, DateOnly monthStart, DateOnly monthEnd, short maxAttempts, bool retryOnly, int take, CancellationToken ct);

        /// <summary>
        /// Claims one notice with ONE statement: inserts the row (PENDING, or the given final <paramref name="initialStatus"/> such as SKIPPED), or, when a FAILED row under the cap exists, takes it for another try.
        /// Returns the alert id when this caller owns the notice, and null when it already exists in any other state (so the caller must NOT send).
        /// </summary>
        Task<long?> ClaimAsync(string schoolId, string studentId, long? guardianId, string alertType, DateOnly periodKey, string initialStatus, string? skipReason, short maxAttempts, CancellationToken ct);
        /// <summary>The delivery-log row of the notice's previous attempt (null on the first try). A retry links its own row to it, so the message is counted once.</summary>
        Task<long?> GetDeliveryIdAsync(string schoolId, long alertId, CancellationToken ct) => Task.FromResult<long?>(null);
        /// <summary>Records what happened to a claimed notice.</summary>
        Task CompleteAsync(long alertId, string status, string? skipReason, long? deliveryId, CancellationToken ct);

        Task<int> SaveChangesAsync(CancellationToken ct);
        void ClearTracking();
    }
}
