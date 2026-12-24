namespace smss_api_service_layer.@interface
{
    /// <summary>What a team notification says about a new demo request or contact enquiry. Plain values only.</summary>
    public sealed record TeamEnquiryNotice(bool IsDemo, string FullName, string? Designation, string? SchoolName, string Email, string? Phone, string? City,
        string? StudentCountRange, string? Subject, string? Message, DateOnly? PreferredDemoDate, string? PreferredTimeSlot);

    /// <summary>What a team notification says about a self-registration whose email code has been confirmed. No password, code, token or login id.</summary>
    public sealed record TeamRegistrationNotice(bool SchoolCreated, string SchoolName, string SchoolCode, int AcademicStartYear, string? SchoolMobile,
        string? WhatsAppNumber, string ContactType, string ContactName, string ContactEmail, string ContactMobile);

    /// <summary>
    /// Emails our own team (config Notifications:InternalRecipients) about new public-site requests. Neither method throws or waits for the mail:
    /// the send happens on the background queue.
    /// </summary>
    public interface ITeamNotifier
    {
        void Enquiry(TeamEnquiryNotice notice);
        void Registration(TeamRegistrationNotice notice);
    }
}
