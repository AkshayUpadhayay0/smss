using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    /// <summary>
    /// "Resend welcome" for the Super Admin: a NEW temporary password (the existing password reset: hash, first-login flag, sessions revoked, audit row), emailed to the school, and the
    /// "school_welcome" WhatsApp message queued again. The school and its School Admin login come from the database, never from the request. The response never carries the password.
    /// </summary>
    public interface ISchoolWelcomeResendService
    {
        /// <summary>Where the welcome would go (masked) and how many resends are left. Sends and changes nothing.</summary>
        Task<ApiResponse<SchoolWelcomePreviewDto>> GetPreviewAsync(string schoolId, CancellationToken ct);

        Task<ApiResponse<SchoolWelcomeResendResultDto>> ResendAsync(string schoolId, long callerUserId, IReadOnlyCollection<string> callerRoles, CancellationToken ct);
    }
}
