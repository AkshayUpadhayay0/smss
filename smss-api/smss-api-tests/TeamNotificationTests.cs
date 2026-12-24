using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api.Helpers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The emails to our own team about new enquiries and confirmed registrations, and the limits on the public forms.
    /// Addresses are all example.test. The [DbFact] tests need SMSS_TEST_PG and a template with script 40.
    /// </summary>
    public class TeamNotificationTests
    {
        private const string First = "first@example.test";
        private const string Second = "second@example.test";

        private sealed class FakeEmail : IEmailService
        {
            public readonly List<(string To, string Subject, string Html)> Sent = new();
            public readonly List<string> Tried = new();
            public string? FailFor;
            public string? HangFor;

            public async Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
            {
                lock (Tried) Tried.Add(toEmail);
                if (toEmail == FailFor) throw new InvalidOperationException($"refused {toEmail}");
                if (toEmail == HangFor) await new TaskCompletionSource().Task;   // ignores the token, like a stuck server
                lock (Sent) Sent.Add((toEmail, subject, htmlBody));
            }

            public List<(string To, string Subject, string Html)> Team => Sent.Where(m => m.To is First or Second).ToList();
        }

        private sealed class ListLogger<T> : ILogger<T>
        {
            public readonly List<string> Lines = new();
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel level) => true;
            public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> format) =>
                Lines.Add(format(state, ex) + ex);
        }

        /// <summary>The real background queue, run when the test says so.</summary>
        private sealed class Queue
        {
            public readonly BackgroundTaskQueue Real = new(NullLogger<BackgroundTaskQueue>.Instance);
            public readonly FakeEmail Email;
            public Queue(FakeEmail email) => Email = email;

            public async Task<int> Run()
            {
                var services = new ServiceCollection().AddSingleton<IEmailService>(Email).BuildServiceProvider();
                var n = 0;
                while (Real.Reader.TryRead(out var work)) { await work(services, CancellationToken.None); n++; }
                return n;
            }
        }

        private static IConfiguration Config(params (string, string?)[] extra)
        {
            var d = new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "test-key-test-key-test-key-test-key",
                ["Email:LoginUrl"] = "https://app.example.test/login",
                ["Notifications:InternalRecipients:0"] = First,
                ["Notifications:InternalRecipients:1"] = Second,
            };
            foreach (var (k, v) in extra) d[k] = v;
            return new ConfigurationBuilder().AddInMemoryCollection(d).Build();
        }

        private static IConfiguration NoRecipients() => Config(("Notifications:InternalRecipients:0", null), ("Notifications:InternalRecipients:1", ""));

        private static TeamNotifier Notifier(Queue queue, IConfiguration? config = null, ILogger<TeamNotifier>? logger = null, Func<DateOnly>? today = null, TimeSpan? timeout = null) =>
            new(queue.Real, config ?? Config(), logger ?? NullLogger<TeamNotifier>.Instance, today ?? (() => new DateOnly(2026, 12, 24)), timeout ?? TimeSpan.FromSeconds(20));

        private static TeamEnquiryNotice Notice(bool demo = true, string name = "Asha Rao", string? message = null) =>
            new(demo, name, "Principal", "Hill View School", "asha@example.test", "9876501234", "Dehradun", null, null, message, null, null);

        private static CreateEnquiryRequest Enquiry(string type = "CONTACT", string? website = null) => new()
        {
            EnquiryType = type, FullName = "Asha Rao", Email = "asha@example.test", Phone = "9876501234", SchoolName = "Hill View School",
            City = "Dehradun", Message = "Please tell us more about the fees module.", ConsentGiven = true, Website = website,
        };

        // ------------------------------------------------------------ recipients, failures, content, cap (no database)
        [Fact]
        public async Task Each_configured_address_gets_its_own_message_with_a_link_to_the_admin_screen()
        {
            var queue = new Queue(new FakeEmail());
            Notifier(queue).Enquiry(Notice());
            Assert.Empty(queue.Email.Sent);   // nothing is sent while the visitor waits
            await queue.Run();

            Assert.Equal(new[] { First, Second }, queue.Email.Sent.Select(m => m.To));
            Assert.All(queue.Email.Sent, m =>
            {
                Assert.Equal("SMSS: new demo request", m.Subject);
                Assert.Contains("https://app.example.test/enquiries", m.Html);
                Assert.Contains("Asha Rao", m.Html);
            });
        }

        [Fact]
        public async Task With_no_recipient_nothing_is_queued_and_a_warning_is_logged()
        {
            var queue = new Queue(new FakeEmail());
            var log = new ListLogger<TeamNotifier>();
            Notifier(queue, NoRecipients(), log).Enquiry(Notice());

            Assert.Equal(0, await queue.Run());
            Assert.Contains("Notifications:InternalRecipients", log.Lines.Single());
        }

        [Fact]
        public async Task A_failing_address_does_not_stop_the_next_one_and_only_the_error_type_is_logged()
        {
            var queue = new Queue(new FakeEmail { FailFor = First });
            var log = new ListLogger<TeamNotifier>();
            Notifier(queue, logger: log).Enquiry(Notice());
            await queue.Run();

            Assert.Equal(Second, queue.Email.Sent.Single().To);
            var line = log.Lines.Single();
            Assert.Contains("InvalidOperationException", line);
            Assert.DoesNotContain("example.test", line);
        }

        [Fact]
        public async Task A_stuck_send_is_given_up_and_the_next_address_still_gets_the_email()
        {
            var queue = new Queue(new FakeEmail { HangFor = First });
            Notifier(queue, timeout: TimeSpan.FromMilliseconds(100)).Enquiry(Notice());
            await queue.Run().WaitAsync(TimeSpan.FromSeconds(10));

            Assert.Equal(Second, queue.Email.Sent.Single().To);
        }

        [Fact]
        public async Task Visitor_text_is_encoded_and_never_reaches_the_subject()
        {
            const string bad = "<script>alert(1)</script>";
            var queue = new Queue(new FakeEmail());
            var notifier = Notifier(queue);
            notifier.Enquiry(Notice(false, bad, "line one\r\n" + bad));
            notifier.Registration(new TeamRegistrationNotice(false, bad, "09123456789", 2026, null, null, "School Owner", bad, "x@example.test", "9876501234"));
            await queue.Run();

            Assert.All(queue.Email.Sent, m =>
            {
                Assert.DoesNotContain("<script>", m.Html);
                Assert.DoesNotContain("script", m.Subject);
                Assert.Contains("&lt;script&gt;", m.Html);
            });
            Assert.Contains("SMSS: new contact enquiry", queue.Email.Sent.Select(m => m.Subject));
            Assert.Contains("SMSS: new school registration (waiting for review)", queue.Email.Sent.Select(m => m.Subject));
        }

        [Fact]
        public async Task The_daily_cap_counts_every_email_and_starts_again_the_next_day()
        {
            var queue = new Queue(new FakeEmail());
            var log = new ListLogger<TeamNotifier>();
            var day = new DateOnly(2026, 12, 24);
            var notifier = Notifier(queue, Config(("Notifications:DailyEmailLimit", "3")), log, () => day);

            notifier.Enquiry(Notice());
            notifier.Enquiry(Notice());
            await queue.Run();
            Assert.Equal(3, queue.Email.Tried.Count);
            Assert.Contains("daily limit", log.Lines.Single());

            day = day.AddDays(1);
            notifier.Enquiry(Notice());
            await queue.Run();
            Assert.Equal(5, queue.Email.Tried.Count);
        }

        [Fact]
        public async Task The_cap_is_50_when_not_set()
        {
            var queue = new Queue(new FakeEmail());
            var notifier = Notifier(queue);
            for (var i = 0; i < 30; i++) notifier.Enquiry(Notice());
            await queue.Run();

            Assert.Equal(50, queue.Email.Tried.Count);
        }

        [Fact]
        public async Task A_honeypot_hit_sends_nothing()
        {
            var queue = new Queue(new FakeEmail());
            var enquiry = new EnquiryService(null!, NullLogger<EnquiryService>.Instance, Notifier(queue));
            var registration = new SchoolRegistrationRequestService(null!, null!, null!, queue.Email, Config(), NullLogger<SchoolRegistrationRequestService>.Instance, Notifier(queue));

            Assert.Equal(201, (await enquiry.SubmitAsync(Enquiry(website: "http://spam.example.test"), null, null, default)).StatusCode);
            Assert.Equal(201, (await registration.SubmitAsync(new PublicSchoolRegistrationRequest { Website = "x" }, null, null, default)).StatusCode);

            Assert.Equal(0, await queue.Run());
            Assert.Empty(queue.Email.Sent);
        }

        // ------------------------------------------------------------ enquiries (database)
        private static EnquiryService Enquiries(TaxDb db, Queue queue, IConfiguration? config = null) =>
            new(new EnquiryRepository(db.Ctx()), NullLogger<EnquiryService>.Instance, Notifier(queue, config));

        [DbFact]
        public async Task Every_saved_demo_and_contact_enquiry_is_notified_even_when_the_mail_fails()
        {
            using var db = new TaxDb();
            var queue = new Queue(new FakeEmail { FailFor = First });

            Assert.Equal(201, (await Enquiries(db, queue).SubmitAsync(Enquiry("CONTACT"), null, null, default)).StatusCode);
            var demo = Enquiry("DEMO");
            demo.StudentCountRange = null;
            var r = await Enquiries(db, queue).SubmitAsync(demo, null, null, default);
            Assert.True(r.StatusCode == 201, r.Message + string.Join(", ", r.Data as Dictionary<string, string> ?? new()));
            await queue.Run();

            Assert.Equal(new[] { "SMSS: new contact enquiry", "SMSS: new demo request" }, queue.Email.Sent.Select(m => m.Subject));
            Assert.All(queue.Email.Sent, m => Assert.Equal(Second, m.To));
        }

        [DbFact]
        public async Task An_invalid_enquiry_and_an_empty_recipient_list_send_nothing()
        {
            using var db = new TaxDb();
            var queue = new Queue(new FakeEmail());
            var invalid = Enquiry();
            invalid.Email = "not-an-address";
            Assert.Equal(400, (await Enquiries(db, queue).SubmitAsync(invalid, null, null, default)).StatusCode);
            Assert.Equal(201, (await Enquiries(db, queue, NoRecipients()).SubmitAsync(Enquiry(), null, null, default)).StatusCode);

            Assert.Equal(0, await queue.Run());
        }

        // ------------------------------------------------------------ registrations (database)
        // Wired as Program.cs wires it: one DbContext per request, one notifier for the whole application
        private static SchoolRegistrationRequestService Registrations(TaxDb db, Queue queue, ITeamNotifier team, IConfiguration config)
        {
            var ctx = db.Ctx();
            var schools = new SchoolRegistrationRepository(ctx);
            var registration = new SchoolRegistrationService(schools, null!, queue.Email, config, new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);
            return new SchoolRegistrationRequestService(new SchoolRegistrationRequestRepository(ctx), schools, registration, queue.Email, config, NullLogger<SchoolRegistrationRequestService>.Instance, team);
        }

        private static async Task<(string Token, string Code)> SubmitRegistration(TaxDb db, Queue queue, ITeamNotifier team, IConfiguration config)
        {
            var form = new PublicSchoolRegistrationRequest
            {
                SchoolName = "New Test School", SchoolCode = "09123456789", AcademicStartYear = SchoolClock.Today().Year, WhatsAppNumber = "9876543210",
                ContactType = "School Owner", ContactName = "Asha Rao", ContactEmail = "owner@example.test", ContactMobile = "9876501234", Consent = true,
            };
            var r = await Registrations(db, queue, team, config).SubmitAsync(form, "203.0.113.7", "test", default);
            Assert.True(r.StatusCode == 201, r.Message);
            var code = Regex.Match(queue.Email.Sent.Last().Html, "<strong>([0-9]{6})</strong>").Groups[1].Value;
            return (((RegistrationCodeSentDto)r.Data!).RequestToken, code);
        }

        private static Task<ApiResponse<object>> Verify(TaxDb db, Queue queue, ITeamNotifier team, IConfiguration config, (string Token, string Code) sent) =>
            Registrations(db, queue, team, config).VerifyAsync(new VerifyRegistrationCodeRequest { RequestToken = sent.Token, Code = sent.Code }, default);

        [DbFact]
        public async Task A_created_school_is_told_once_after_the_code_with_no_password_code_or_token()
        {
            using var db = new TaxDb();
            var queue = new Queue(new FakeEmail());
            var config = Config();
            var team = Notifier(queue, config);

            var sent = await SubmitRegistration(db, queue, team, config);
            Assert.Equal(0, await queue.Run());   // unverified: the team hears nothing

            var r = await Verify(db, queue, team, config, sent);
            var made = Assert.IsType<RegistrationVerifiedDto>(r.Data);
            Assert.True(made.SchoolCreated, r.Message);
            Assert.Equal(200, (await Verify(db, queue, team, config, sent)).StatusCode);   // a double click
            await queue.Run();

            Assert.Equal(new[] { First, Second }, queue.Email.Team.Select(m => m.To));
            Assert.All(queue.Email.Team, m =>
            {
                Assert.Equal("SMSS: new school registration (created)", m.Subject);
                Assert.Contains("https://app.example.test/school-registrations", m.Html);
                Assert.DoesNotContain(made.TemporaryPassword!, m.Html);
                Assert.DoesNotContain(sent.Code, m.Html);
                Assert.DoesNotContain(sent.Token, m.Html);
                Assert.DoesNotContain(made.LoginId!, m.Html);
            });
        }

        [DbFact]
        public async Task Two_verify_calls_at_the_same_moment_send_one_notification()
        {
            using var db = new TaxDb();
            var queue = new Queue(new FakeEmail());
            var config = Config();
            var team = Notifier(queue, config);
            var sent = await SubmitRegistration(db, queue, team, config);

            var both = await Task.WhenAll(Verify(db, queue, team, config, sent), Verify(db, queue, team, config, sent));
            Assert.Contains(both, r => r.StatusCode == 200);   // the other call may be refused: the row is no longer awaiting its code
            await queue.Run();

            Assert.Equal(2, queue.Email.Team.Count);   // one notification: one email for each of the two addresses
        }

        [DbFact]
        public async Task A_request_left_for_review_says_so_and_the_super_admins_approval_sends_nothing_more()
        {
            using var db = new TaxDb();
            var queue = new Queue(new FakeEmail { FailFor = First });
            var config = Config(("SchoolRegistration:AutoApprove", "false"));
            var team = Notifier(queue, config);

            var sent = await SubmitRegistration(db, queue, team, config);
            Assert.Equal(200, (await Verify(db, queue, team, config, sent)).StatusCode);
            await queue.Run();
            Assert.Equal("SMSS: new school registration (waiting for review)", queue.Email.Team.Single().Subject);

            var id = db.Scalar<long>("select max(request_id) from tb_school_registration_requests");
            var admin = db.Scalar<long>("select min(ur.user_id) from tb_user_roles ur join lut_roles r using (role_id) where r.role_name = 'Super Admin'");
            Assert.Equal(201, (await Registrations(db, queue, team, config).ApproveAsync(id, admin, default)).StatusCode);
            Assert.Equal(0, await queue.Run());
        }

        // ------------------------------------------------------------ rate limit: the real policies, middleware and controllers over HTTP
        [Theory]
        [InlineData("api/public/enquiries", "RateLimiting:PublicEnquiries")]
        [InlineData("api/public/school-registrations", "RateLimiting:PublicRegistration")]
        public async Task A_request_over_the_limit_is_refused(string url, string key)
        {
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();
            builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> { [key + ":PermitLimit"] = "2", [key + ":WindowMinutes"] = "10" });
            builder.Services.AddControllers().AddApplicationPart(typeof(PublicEnquiriesController).Assembly);
            // The bodies below fill the honeypot, so the services answer before touching a repository
            builder.Services.AddSingleton<IEnquiryService>(new EnquiryService(null!, NullLogger<EnquiryService>.Instance));
            builder.Services.AddSingleton<ISchoolRegistrationRequestService>(new SchoolRegistrationRequestService(null!, null!, null!, null!, Config(), NullLogger<SchoolRegistrationRequestService>.Instance));
            builder.Services.AddRateLimiter(o =>
            {
                o.RejectionStatusCode = 429;
                o.AddPublicFormPolicies(builder.Configuration);
            });
            await using var app = builder.Build();
            app.UseRouting();
            app.UseRateLimiter();
            app.MapControllers();
            await app.StartAsync();
            using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };

            for (var i = 0; i < 2; i++) Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync(url, new { website = "x" })).StatusCode);
            Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostAsJsonAsync(url, new { website = "x" })).StatusCode);
        }
    }
}
