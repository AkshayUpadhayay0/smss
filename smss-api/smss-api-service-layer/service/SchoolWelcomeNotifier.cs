using Microsoft.Extensions.Logging;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class SchoolWelcomeNotifier : ISchoolWelcomeNotifier
    {
        private readonly IParentMessageDispatcher _dispatcher;
        private readonly ILogger<SchoolWelcomeNotifier> _logger;

        public SchoolWelcomeNotifier(IParentMessageDispatcher dispatcher, ILogger<SchoolWelcomeNotifier> logger)
        {
            _dispatcher = dispatcher; _logger = logger;
        }

        public async Task SendAsync(string schoolId, long userId, string schoolName, string? whatsAppNumber, CancellationToken ct)
        {
            try
            {
                // WhatsApp only: no email content here. The password email is sent by the registration itself, so no password ever reaches the dispatcher or its log.
                var message = new ParentMessage(schoolId, null, userId, ParentTemplateCodes.SchoolWelcome, MessagePurposes.SchoolRegistered,
                    whatsAppNumber, ParentTemplates.SchoolWelcome(schoolName, schoolId), null, null);
                await _dispatcher.SendAsync(message, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // the exception TYPE only: its text could quote a number
                _logger.LogWarning("The welcome WhatsApp message for school {SchoolId} could not be sent ({Error})", schoolId, ex.GetType().Name);
            }
        }
    }
}
