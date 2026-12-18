using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The "school_welcome" WhatsApp message sent when a school is registered (both paths end in SchoolRegistrationService.RegisterSchoolAsync). Everything here uses fakes: NO real WhatsApp, Meta, SMTP or database.
    /// The rules under test: the message carries only the school name and id (never the temporary password, which goes by email only); it goes from the platform number; a send failure, a missing number or a broken
    /// queue never changes the registration; and nothing it logs holds a password, a token, a full number or an email address.
    /// </summary>
    public class SchoolWelcomeMessageTests
    {
        private const string Number = "+919876543210";
        private const string SchoolIdValue = "GVSC261013001";
        private const string SchoolName = "Green Valley School";
        private const string AccessToken = "EAAG-secret-token-0123456789";

        // ------------------------------------------------------------------------------------------------ doubles
        private sealed class CapLog<T> : ILogger<T>
        {
            public readonly List<string> Lines = new();
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel logLevel) => true;
            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                Lines.Add(formatter(state, exception) + (exception == null ? "" : " | " + exception));
            public string All => string.Join("\n", Lines);
        }

        private sealed class RecordingDispatcher : IParentMessageDispatcher
        {
            public readonly List<ParentMessage> Sent = new();
            public Exception? Throw;
            public Task<IReadOnlyList<DeliveryOutcome>> SendAsync(ParentMessage message, CancellationToken ct)
            {
                Sent.Add(message);
                if (Throw != null) throw Throw;
                return Task.FromResult<IReadOnlyList<DeliveryOutcome>>(new List<DeliveryOutcome>());
            }
        }

        private sealed class RecordingNotifier : ISchoolWelcomeNotifier
        {
            public readonly List<(string SchoolId, long UserId, string SchoolName, string? Number)> Calls = new();
            public Exception? Throw;
            public Task SendAsync(string schoolId, long userId, string schoolName, string? whatsAppNumber, CancellationToken ct)
            {
                Calls.Add((schoolId, userId, schoolName, whatsAppNumber));
                if (Throw != null) throw Throw;
                return Task.CompletedTask;
            }
        }

        private sealed class FakeEmail : IEmailService
        {
            public readonly List<(string To, string Subject, string Html)> Sent = new();
            public bool Fail;
            public Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
            {
                if (Fail) throw new InvalidOperationException("smtp down for " + toEmail);
                Sent.Add((toEmail, subject, htmlBody));
                return Task.CompletedTask;
            }
        }

        /// <summary>The background queue: the work is only remembered, and run when the test says so (after the answer).</summary>
        private sealed class TestQueue : IBackgroundTaskQueue
        {
            public readonly List<Func<IServiceProvider, CancellationToken, Task>> Work = new();
            public bool Broken;
            public void Enqueue(Func<IServiceProvider, CancellationToken, Task> work)
            {
                if (Broken) throw new InvalidOperationException("queue is full");
                Work.Add(work);
            }
            private sealed class Sp : IServiceProvider
            {
                private readonly ISchoolWelcomeNotifier _n; public Sp(ISchoolWelcomeNotifier n) => _n = n;
                public object? GetService(Type serviceType) => serviceType == typeof(ISchoolWelcomeNotifier) ? _n : null;
            }
            public async Task RunAllAsync(ISchoolWelcomeNotifier notifier) { foreach (var w in Work.ToList()) await w(new Sp(notifier), default); Work.Clear(); }
        }

        private sealed class StubHandler : HttpMessageHandler
        {
            public readonly List<string> Bodies = new();
            protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
            {
                Bodies.Add(request.Content == null ? "" : await request.Content.ReadAsStringAsync(ct));
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"messages\":[{\"id\":\"wamid.TEST\"}]}", Encoding.UTF8, "application/json") };
            }
        }

        private sealed class FakeSender : IWhatsAppSender
        {
            public readonly List<WhatsAppMessage> Sent = new();
            public Func<WhatsAppMessage, WhatsAppSendResult> Reply { get; set; } = _ => new WhatsAppSendResult(true, "LOG", null, null, null);
            public Task<WhatsAppSendResult> SendAsync(WhatsAppMessage message, CancellationToken ct) { Sent.Add(message); return Task.FromResult(Reply(message)); }
        }

        // ------------------------------------------------------------------------------------------------ the template, its settings and what goes to Meta
        [Fact]
        public void The_welcome_has_two_variables_the_school_name_and_id_and_no_button_parameter()
        {
            var c = ParentTemplates.SchoolWelcome(SchoolName, SchoolIdValue);
            Assert.Equal("school_welcome", c.TemplateCode);
            Assert.Equal(new[] { SchoolName, SchoolIdValue }, c.BodyParameters);
            Assert.Null(c.ButtonParameter);                                         // the button is a fixed link: nothing to fill in
            Assert.Equal(ParentTemplates.BodyVariableCount(ParentTemplateCodes.SchoolWelcome), c.BodyParameters.Count);
            Assert.Equal("SCHOOL_REGISTERED", MessagePurposes.SchoolRegistered);
        }

        [Fact]
        public void The_meta_name_defaults_to_school_welcome_and_can_be_changed_by_setting()
        {
            Assert.Equal("school_welcome", new WhatsAppOptions().TemplateSchoolRegistered);
            Assert.Equal("school_welcome", new WhatsAppOptions().MetaNameOf(ParentTemplateCodes.SchoolWelcome));
            Assert.Equal("renamed_in_meta", new WhatsAppOptions { TemplateSchoolRegistered = "renamed_in_meta" }.MetaNameOf(ParentTemplateCodes.SchoolWelcome));
            Assert.Equal("school_welcome", new WhatsAppOptions { TemplateSchoolRegistered = "  " }.MetaNameOf(ParentTemplateCodes.SchoolWelcome));
        }

        [Fact]
        public void The_committed_setting_names_the_template_and_WhatsApp_stays_off()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null && !File.Exists(Path.Combine(dir.FullName, "smss-api", "smss-api", "appsettings.json"))) dir = dir.Parent;
            using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "smss-api", "smss-api", "appsettings.json")));
            var w = doc.RootElement.GetProperty("WhatsApp");
            Assert.Equal("school_welcome", w.GetProperty("TemplateSchoolRegistered").GetString());
            Assert.False(w.GetProperty("Enabled").GetBoolean());
            Assert.Equal("Log", w.GetProperty("Sender").GetString());
        }

        [Fact]
        public async Task The_request_to_meta_is_the_template_with_a_body_of_two_texts_and_no_button_component_and_no_password()
        {
            var handler = new StubHandler();
            var options = new WhatsAppOptions { Enabled = true, Sender = "Cloud", AccessToken = AccessToken, PhoneNumberId = "100200300400" };
            var meta = new MetaCloudWhatsAppSender(new HttpClient(handler), Options.Create(options), NullLogger<MetaCloudWhatsAppSender>.Instance);
            var result = await meta.SendAsync(new WhatsAppMessage(Number, ParentTemplates.SchoolWelcome(SchoolName, SchoolIdValue), null), default);
            Assert.True(result.Success);
            using var json = JsonDocument.Parse(Assert.Single(handler.Bodies));
            var template = json.RootElement.GetProperty("template");
            Assert.Equal("school_welcome", template.GetProperty("name").GetString());
            Assert.Equal("en", template.GetProperty("language").GetProperty("code").GetString());
            var components = template.GetProperty("components").EnumerateArray().ToList();
            var body = Assert.Single(components);                                    // no "button" component: the URL button is static
            Assert.Equal("body", body.GetProperty("type").GetString());
            Assert.Equal(new[] { SchoolName, SchoolIdValue }, body.GetProperty("parameters").EnumerateArray().Select(p => p.GetProperty("text").GetString()).ToArray());
            Assert.DoesNotContain("password", handler.Bodies[0], StringComparison.OrdinalIgnoreCase);
        }

        // ------------------------------------------------------------------------------------------------ the notifier
        [Fact]
        public async Task The_notifier_sends_WhatsApp_only_for_the_school_with_no_guardian_and_no_email()
        {
            var d = new RecordingDispatcher();
            await new SchoolWelcomeNotifier(d, NullLogger<SchoolWelcomeNotifier>.Instance).SendAsync(SchoolIdValue, 77, SchoolName, Number, default);
            var m = Assert.Single(d.Sent);
            Assert.Equal(SchoolIdValue, m.SchoolId);
            Assert.Null(m.GuardianId);
            Assert.Equal(77, m.UserId);
            Assert.Equal("school_welcome", m.TemplateCode);
            Assert.Equal("SCHOOL_REGISTERED", m.Purpose);
            Assert.Equal(Number, m.WhatsAppNumber);
            Assert.Equal(new[] { SchoolName, SchoolIdValue }, m.WhatsApp!.BodyParameters);
            Assert.Null(m.WhatsApp.ButtonParameter);
            Assert.Null(m.Email); Assert.Null(m.EmailAddress);                      // the password email is the registration's own, never this message
        }

        [Fact]
        public async Task A_dispatcher_that_throws_never_reaches_the_caller_and_the_log_holds_only_the_error_type()
        {
            var d = new RecordingDispatcher { Throw = new InvalidOperationException("boom for " + Number + " " + AccessToken) };
            var log = new CapLog<SchoolWelcomeNotifier>();
            await new SchoolWelcomeNotifier(d, log).SendAsync(SchoolIdValue, 77, SchoolName, Number, default);   // does not throw
            Assert.Contains("InvalidOperationException", log.All);
            foreach (var leak in new[] { "9876543210", AccessToken, "boom" }) Assert.DoesNotContain(leak, log.All);
        }

        private static (ParentMessageDispatcher Dispatcher, List<TbMessageDelivery> Rows, FakeSender Sender) RealDispatcher(FakeSender? sender = null)
        {
            var rows = new List<TbMessageDelivery>();
            var repo = Fake.Of<IMessagingRepository>(new()
            {
                [nameof(IMessagingRepository.AddDeliveryAsync)] = (Func<object?[], object?>)(a => { rows.Add((TbMessageDelivery)a[0]!); return (long)rows.Count; }),
            });
            sender ??= new FakeSender();
            // a new school has no sender row: the fake repository answers null, exactly like the real one for an unknown school
            var d = new ParentMessageDispatcher(repo, Fake.Of<ISchoolWhatsAppSenderRepository>(), sender, Fake.Of<INotificationService>(), NullLogger<ParentMessageDispatcher>.Instance);
            return (d, rows, sender);
        }

        [Fact]
        public async Task A_new_school_has_no_ACTIVE_sender_so_the_platform_number_is_used_and_the_delivery_row_is_for_the_school()
        {
            var (d, rows, sender) = RealDispatcher();
            await new SchoolWelcomeNotifier(d, NullLogger<SchoolWelcomeNotifier>.Instance).SendAsync(SchoolIdValue, 77, SchoolName, Number, default);
            var row = Assert.Single(rows);
            Assert.Null(Assert.Single(sender.Sent).SenderPhoneNumberId);            // null = the platform's own phone number id
            Assert.Equal("PLATFORM", row.SenderScope);
            Assert.Equal(("WHATSAPP", "LOGGED", "LOG"), (row.Channel, row.Status, row.SenderKind));
            Assert.Equal(SchoolIdValue, row.SchoolId);
            Assert.Null(row.GuardianId); Assert.Equal(77, row.UserId);              // satisfies the table's "guardian or user" check
            Assert.Equal("school_welcome", row.TemplateCode); Assert.Equal("SCHOOL_REGISTERED", row.Purpose);
            Assert.Equal("+91******3210", row.RecipientMasked);                     // never the full number
            Assert.Equal(1, row.Attempts);
        }

        [Fact]
        public async Task A_missing_number_is_a_SKIPPED_row_with_a_reason_and_a_provider_failure_is_a_FAILED_row_not_an_exception()
        {
            var (skipped, skippedRows, skippedSender) = RealDispatcher();
            await new SchoolWelcomeNotifier(skipped, NullLogger<SchoolWelcomeNotifier>.Instance).SendAsync(SchoolIdValue, 77, SchoolName, null, default);
            Assert.Equal(("SKIPPED", "NO_NUMBER"), (skippedRows.Single().Status, skippedRows.Single().ErrorCode));
            Assert.Empty(skippedSender.Sent);                                       // nothing was attempted

            var failing = new FakeSender { Reply = _ => new WhatsAppSendResult(false, "CLOUD", null, "META_131026", $"undeliverable to {Number} {AccessToken}") };
            var (failed, failedRows, _) = RealDispatcher(failing);
            await new SchoolWelcomeNotifier(failed, NullLogger<SchoolWelcomeNotifier>.Instance).SendAsync(SchoolIdValue, 77, SchoolName, Number, default);
            var row = failedRows.Single();
            Assert.Equal(("FAILED", "META_131026", "CLOUD"), (row.Status, row.ErrorCode, row.SenderKind));
            foreach (var leak in new[] { "9876543210", AccessToken }) Assert.DoesNotContain(leak, row.ErrorMessage ?? "");
        }

        // ------------------------------------------------------------------------------------------------ the registration itself (one fake repository: no database)
        private static (SchoolRegistrationService Svc, List<TbUsers> SavedUsers, FakeEmail Email) Registration(RecordingNotifier? notifier, IBackgroundTaskQueue? queue, ILogger<SchoolRegistrationService>? log = null, bool emailFails = false)
        {
            var saved = new List<TbUsers>();
            var repo = Fake.Of<ISchoolRegistrationRepository>(new()
            {
                [nameof(ISchoolRegistrationRepository.GetDuplicateFieldsAsync)] = new List<string>(),
                [nameof(ISchoolRegistrationRepository.GetRoleIdByNameAsync)] = (long?)5L,
                [nameof(ISchoolRegistrationRepository.GetStatusIdByNameAsync)] = (int?)1,
                [nameof(ISchoolRegistrationRepository.GetActiveTrialDaysAsync)] = (int?)14,
                [nameof(ISchoolRegistrationRepository.AddSchoolWithAdminUserAsync)] = (Func<object?[], object?>)(a => { var u = (TbUsers)a[1]!; u.UserId = 77; saved.Add(u); return null; }),
            });
            var email = new FakeEmail { Fail = emailFails };
            var svc = new SchoolRegistrationService(repo, Fake.Of<IFileStorageService>(), email, new ConfigurationBuilder().Build(),
                new PartnerSchoolCache(new Microsoft.Extensions.Caching.Memory.MemoryCache(new Microsoft.Extensions.Caching.Memory.MemoryCacheOptions())),
                log ?? NullLogger<SchoolRegistrationService>.Instance, notifier, queue);
            return (svc, saved, email);
        }

        private static CreateSchoolRequest Request(string? whatsApp = "9876543210") => new()
        {
            SchoolName = SchoolName, SchoolShortName = "GVSC", SchoolCode = "09123456789", Email = "school@greenvalley.example", MobileNumber = "9876501234",
            WhatsAppNumber = whatsApp, CurrentAcademicYear = new CurrentAcademicYearRequest { StartYear = SchoolClock.Today().Year },
            Contacts = { new SchoolContactRequest { ContactType = "School Owner", ContactName = "Asha Rao", Email = "owner@greenvalley.example", MobileNumber = "9876501234", IsPrimary = true } },
        };

        [Fact]
        public async Task A_registration_queues_one_welcome_after_the_answer_for_the_server_made_school_id_and_the_normalised_number()
        {
            var notifier = new RecordingNotifier(); var queue = new TestQueue();
            var (svc, saved, _) = Registration(notifier, queue);
            var r = await svc.RegisterSchoolAsync(Request());
            Assert.Equal(201, r.StatusCode);
            var data = Assert.IsType<SchoolRegistrationResponse>(r.Data);
            Assert.Empty(notifier.Calls);                                           // the answer did not wait for any send
            Assert.Single(queue.Work);
            await queue.RunAllAsync(notifier);
            var call = Assert.Single(notifier.Calls);
            Assert.Equal(data.School.SchoolId, call.SchoolId);                      // the id the SERVER made (CreateSchoolRequest has no school id field at all)
            Assert.Null(typeof(CreateSchoolRequest).GetProperty("SchoolId"));
            Assert.Equal(saved.Single().UserId, call.UserId);
            Assert.Equal(SchoolName, call.SchoolName);
            Assert.Equal(PhoneNumbers.Normalise("9876543210"), call.Number);
            Assert.NotNull(call.Number);
        }

        [Fact]
        public async Task The_temporary_password_goes_by_email_and_into_nothing_the_welcome_touches()
        {
            var notifier = new RecordingNotifier(); var queue = new TestQueue();
            var (svc, _, email) = Registration(notifier, queue);
            var r = await svc.RegisterSchoolAsync(Request());
            var data = (SchoolRegistrationResponse)r.Data!;
            Assert.False(string.IsNullOrEmpty(data.TemporaryPassword));
            Assert.Contains(data.TemporaryPassword, Assert.Single(email.Sent).Html);   // the email carries it (unchanged behaviour)

            // run the queued work through the REAL notifier and dispatcher, and look at everything it produced
            var (dispatcher, rows, sender) = RealDispatcher();
            await queue.RunAllAsync(new SchoolWelcomeNotifier(dispatcher, NullLogger<SchoolWelcomeNotifier>.Instance));
            var everything = JsonSerializer.Serialize(rows) + JsonSerializer.Serialize(sender.Sent);
            Assert.NotEmpty(sender.Sent);
            Assert.DoesNotContain(data.TemporaryPassword, everything);
            Assert.DoesNotContain("password", JsonSerializer.Serialize(sender.Sent.Single().Content), StringComparison.OrdinalIgnoreCase);
        }

        [Fact]
        public async Task A_welcome_that_throws_or_a_queue_that_is_broken_never_changes_the_registration()
        {
            var thrower = new RecordingNotifier { Throw = new InvalidOperationException("boom " + Number) };
            var (inline, _, _) = Registration(thrower, null);                      // no queue wired: the send runs inline
            Assert.Equal(201, (await inline.RegisterSchoolAsync(Request())).StatusCode);
            Assert.Single(thrower.Calls);

            var log = new CapLog<SchoolRegistrationService>();
            var (broken, _, _) = Registration(new RecordingNotifier(), new TestQueue { Broken = true }, log);
            var r = await broken.RegisterSchoolAsync(Request());
            Assert.Equal(201, r.StatusCode);
            Assert.NotNull(((SchoolRegistrationResponse)r.Data!).School.SchoolId);
            Assert.Contains("InvalidOperationException", log.All);
            Assert.DoesNotContain("queue is full", log.All);                        // the type only, never the exception text
        }

        [Fact]
        public async Task A_school_without_a_whatsapp_number_still_registers_and_the_welcome_is_asked_to_skip_it()
        {
            var notifier = new RecordingNotifier(); var queue = new TestQueue();
            var (svc, _, _) = Registration(notifier, queue);
            Assert.Equal(201, (await svc.RegisterSchoolAsync(Request(whatsApp: null))).StatusCode);
            await queue.RunAllAsync(notifier);
            Assert.Null(Assert.Single(notifier.Calls).Number);                      // the dispatcher turns a null number into a SKIPPED / NO_NUMBER row (tested above)
        }

        [Fact]
        public async Task A_failing_email_does_not_stop_the_welcome_or_the_registration_and_its_log_line_has_no_address()
        {
            var notifier = new RecordingNotifier(); var queue = new TestQueue();
            var log = new CapLog<SchoolRegistrationService>();
            var (svc, _, _) = Registration(notifier, queue, log, emailFails: true);
            var r = await svc.RegisterSchoolAsync(Request());
            Assert.Equal(201, r.StatusCode);
            Assert.False(((SchoolRegistrationResponse)r.Data!).EmailSent);
            Assert.Single(queue.Work);                                              // the welcome is still sent
            Assert.Contains("Failed to send the credentials email", log.All);
            foreach (var leak in new[] { "owner@greenvalley.example", "school@greenvalley.example", "smtp down" }) Assert.DoesNotContain(leak, log.All);
        }

        [Fact]
        public async Task Without_the_notifier_wired_a_registration_works_exactly_as_before()
        {
            var (svc, _, email) = Registration(null, null);
            Assert.Equal(201, (await svc.RegisterSchoolAsync(Request())).StatusCode);
            Assert.Single(email.Sent);
        }
    }
}
