namespace smss_api_service_layer.@interface
{
    /// <summary>
    /// Sends the "school_welcome" WhatsApp message to a newly registered school's own WhatsApp number, through the same dispatcher and delivery log as the parent messages
    /// (a new school has no ACTIVE sender row, so it always goes from the platform number). The message carries only the school name and the school id: never the temporary password
    /// (that goes by email only), a token or a link. NEVER throws and never touches the registration: a failure is a FAILED / SKIPPED delivery row or a warning with the error type.
    /// </summary>
    public interface ISchoolWelcomeNotifier
    {
        /// <param name="schoolId">The id the SERVER just generated (never a client value).</param>
        /// <param name="userId">The new School Admin login: the delivery row points at it (a school has no guardian).</param>
        /// <param name="whatsAppNumber">The school's normalised number with its country code; null (a school registered before it was collected) is logged as SKIPPED.</param>
        Task SendAsync(string schoolId, long userId, string schoolName, string? whatsAppNumber, CancellationToken ct);
    }
}
