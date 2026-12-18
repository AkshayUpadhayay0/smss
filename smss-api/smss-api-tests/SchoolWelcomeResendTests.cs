using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using smss_api.Controllers;
using smss_api.Helpers;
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
    /// "Resend welcome" (Super Admin). Everything here uses fakes: NO real WhatsApp, Meta, SMTP or database. The REAL PasswordResetService runs on an in-memory repository, so "the new password works and the
    /// old one does not" is checked against a real BCrypt hash, and the rules under test are: Super Admin only, the school and its admin login come from the database, the password goes only into the email
    /// (never the response, the WhatsApp call, the audit row or a log line), each channel fails alone, and 3 resends per school per 24 hours.
    /// </summary>
    public class SchoolWelcomeResendTests
    {
        private const string School = "GVSC261013001", Other = "OTHER261013002";
        private const string OldPassword = "Old#Password1";
        private const string PrimaryEmail = "principal.asha@greenvalley.example";
        private const string SchoolEmail = "office@greenvalley.example";
        private const string Number = "+919876543210";
        private const long Admin = 10, SuperUser = 1;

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

        /// <summary>One in-memory "database" behind both repositories, so the password reset and the resend see the same users and the same audit rows.</summary>
        private sealed class FakeDb : IPasswordResetRepository, ISchoolWelcomeResendRepository
        {
            public readonly Dictionary<string, TbUsers> Users = new(StringComparer.OrdinalIgnoreCase);
            public readonly List<TbPasswordResetAudit> Audits = new();
            public readonly List<long> Revoked = new();
            public readonly Dictionary<string, (string Name, bool Platform, string? PrimaryEmail, string? SchoolEmail, string? Number)> Schools = new();
            public bool AdminActive = true;
            public bool ThrowOnAuditUpdate;

            public FakeDb()
            {
                Schools[School] = ("Green Valley School", false, PrimaryEmail, SchoolEmail, Number);
                Schools[Other] = ("Other School", false, null, "x@other.example", Number);
                Schools["PLATFORM1"] = ("Platform", true, null, "p@example.test", null);
                Users[School] = new TbUsers { UserId = Admin, OrgUserId = School, SchoolId = School, UserType = "School Id", DisplayName = "Green Valley School", PasswordHash = PasswordHelper.Hash(OldPassword), IsFirstLogin = false };
                Users[Other] = new TbUsers { UserId = 20, OrgUserId = Other, SchoolId = Other, UserType = "School Id", PasswordHash = PasswordHelper.Hash(OldPassword), IsFirstLogin = false };
            }

            public Task<PasswordResetTarget?> FindTargetAsync(string loginId, string? onlySchoolId, CancellationToken ct) =>
                Task.FromResult(Users.TryGetValue(loginId, out var u) ? new PasswordResetTarget(u, new List<string> { RoleNames.SchoolAdmin }, AdminActive) : null);

            public Task SaveResetAsync(TbPasswordResetAudit audit, long userId, DateTime now, CancellationToken ct)
            {
                audit.AuditId = Audits.Count + 1; Audits.Add(audit); Revoked.Add(userId);
                return Task.CompletedTask;
            }

            public Task<WelcomeResendTarget?> GetTargetAsync(string schoolId, CancellationToken ct)
            {
                if (!Schools.TryGetValue(schoolId, out var s)) return Task.FromResult<WelcomeResendTarget?>(null);
                var admin = Users.GetValueOrDefault(schoolId);
                return Task.FromResult<WelcomeResendTarget?>(new WelcomeResendTarget(schoolId, s.Name, s.Platform, admin?.UserId, admin?.OrgUserId, s.PrimaryEmail, s.SchoolEmail, s.Number));
            }

            public Task<int> CountResendsSinceAsync(string schoolId, string reasonPrefix, DateTime sinceUtc, CancellationToken ct) =>
                Task.FromResult(Audits.Count(a => a.SchoolId == schoolId && a.ResetAt >= sinceUtc && a.Reason.StartsWith(reasonPrefix)));

            public Task SetResendResultAsync(long targetUserId, long byUserId, string reasonPrefix, string reason, CancellationToken ct)
            {
                if (ThrowOnAuditUpdate) throw new InvalidOperationException("audit table down");
                var row = Audits.Where(a => a.TargetUserId == targetUserId && a.ResetByUserId == byUserId && a.Reason.StartsWith(reasonPrefix)).OrderByDescending(a => a.AuditId).FirstOrDefault();
                if (row != null) row.Reason = reason;
                return Task.CompletedTask;
            }
        }

        private sealed class FakeEmail : IEmailService
        {
            public readonly List<(string To, string Subject, string Html)> Sent = new();
            public bool Fail;
            public Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
            {
                // the failure text deliberately quotes the address AND the body (the password), like a careless SMTP library could
                if (Fail) throw new InvalidOperationException($"smtp refused {toEmail}: {htmlBody}");
                Sent.Add((toEmail, subject, htmlBody));
                return Task.CompletedTask;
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

        private sealed class FakeQueue : IBackgroundTaskQueue
        {
            public readonly List<Func<IServiceProvider, CancellationToken, Task>> Work = new();
            public Exception? Throw;
            public void Enqueue(Func<IServiceProvider, CancellationToken, Task> work) { if (Throw != null) throw Throw; Work.Add(work); }
        }

        private sealed class Env
        {
            public readonly FakeDb Db = new();
            public readonly FakeEmail Email = new();
            public readonly RecordingNotifier Notifier = new();
            public readonly CapLog<SchoolWelcomeResendService> ServiceLog = new();
            public readonly CapLog<PasswordResetService> ResetLog = new();
            public IBackgroundTaskQueue? Queue;
            public SchoolWelcomeResendService Svc() => new(Db, new PasswordResetService(Db, ResetLog, new LoginThrottle(new LoginThrottleOptions())), Email, Notifier,
                new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:LoginUrl"] = "https://smss.example/login" }).Build(), ServiceLog, Queue);
            public string Logs => ServiceLog.All + "\n" + ResetLog.All;
        }

        private static readonly string[] SuperRoles = { RoleNames.SuperAdmin };
        private static Task<ApiResponse<SchoolWelcomeResendResultDto>> Resend(Env e, string school = School) => e.Svc().ResendAsync(school, SuperUser, SuperRoles, default);

        /// <summary>The password as the school would read it in the email.</summary>
        private static string PasswordIn(string html) => System.Net.WebUtility.HtmlDecode(Regex.Match(html, @"Temporary Password:</strong> (.*?)</li>").Groups[1].Value);

        // ------------------------------------------------------------------------------------------------ the happy path
        [Fact]
        public async Task A_resend_sets_a_new_password_that_works_and_the_old_one_does_not_and_emails_it_to_the_primary_contact()
        {
            var e = new Env();
            var r = await Resend(e);

            Assert.True(r.Status, r.Message);
            Assert.Equal(200, r.StatusCode);
            var mail = Assert.Single(e.Email.Sent);
            Assert.Equal(PrimaryEmail, mail.To);                                    // the primary contact, not the school's own address
            Assert.Contains(School, mail.Html);
            var newPassword = PasswordIn(mail.Html);
            Assert.NotEmpty(newPassword);
            var user = e.Db.Users[School];
            Assert.True(PasswordHelper.Verify(newPassword, user.PasswordHash!));    // the new password works
            Assert.False(PasswordHelper.Verify(OldPassword, user.PasswordHash!));  // the old one stopped
            Assert.True(user.IsFirstLogin);                                         // first-login enforcement is on again
            Assert.Equal(new[] { Admin }, e.Db.Revoked);                            // sessions revoked by the existing reset
            Assert.Equal("QUEUED", r.Data!.WhatsApp.Status);
            Assert.Equal("SENT", r.Data.Email.Status);
        }

        [Fact]
        public async Task Without_a_primary_contact_email_the_school_email_is_used()
        {
            var e = new Env();
            e.Db.Schools[School] = ("Green Valley School", false, null, SchoolEmail, Number);
            Assert.Equal("SENT", (await Resend(e)).Data!.Email.Status);
            Assert.Equal(SchoolEmail, Assert.Single(e.Email.Sent).To);
        }

        [Fact]
        public async Task The_response_never_holds_the_password()
        {
            var e = new Env();
            var r = await Resend(e);
            var password = PasswordIn(e.Email.Sent.Single().Html);
            var json = JsonSerializer.Serialize(r);
            Assert.DoesNotContain(password, json);
            Assert.DoesNotContain("assword\":\"", json, StringComparison.OrdinalIgnoreCase);   // no password property at all
            Assert.Empty(typeof(SchoolWelcomeResendResultDto).GetProperties().Where(p => p.Name.Contains("Password", StringComparison.OrdinalIgnoreCase)));
            Assert.DoesNotContain(PrimaryEmail, json);                                          // nor an unmasked address
        }

        [Fact]
        public async Task The_WhatsApp_message_is_the_school_welcome_through_the_notifier_and_carries_no_password()
        {
            var e = new Env();
            await Resend(e);
            var password = PasswordIn(e.Email.Sent.Single().Html);
            var call = Assert.Single(e.Notifier.Calls);
            Assert.Equal((School, Admin, "Green Valley School", Number), call);
            Assert.DoesNotContain(password, string.Join("|", call.SchoolId, call.SchoolName, call.Number));
            Assert.Contains(School, e.Db.Audits.Single().SchoolId);
        }

        [Fact]
        public async Task The_WhatsApp_message_is_queued_when_a_queue_exists_and_sent_by_the_notifier_when_the_queue_runs()
        {
            var e = new Env { Queue = new FakeQueue() };
            var r = await Resend(e);
            Assert.Equal("QUEUED", r.Data!.WhatsApp.Status);
            Assert.Empty(e.Notifier.Calls);                                         // nothing yet: it runs after the response
            var queue = (FakeQueue)e.Queue!;
            Assert.Single(queue.Work);
            await queue.Work[0](new NotifierProvider(e.Notifier), default);
            Assert.Single(e.Notifier.Calls);
        }

        private sealed class NotifierProvider : IServiceProvider
        {
            private readonly ISchoolWelcomeNotifier _n; public NotifierProvider(ISchoolWelcomeNotifier n) => _n = n;
            public object? GetService(Type serviceType) => serviceType == typeof(ISchoolWelcomeNotifier) ? _n : null;
        }

        // ------------------------------------------------------------------------------------------------ who and which school
        [Fact]
        public async Task An_unknown_school_is_404_and_nothing_is_changed_or_sent()
        {
            var e = new Env();
            var r = await Resend(e, "NOPE");
            Assert.Equal(404, r.StatusCode);
            Assert.False(r.Status);
            Assert.Empty(e.Email.Sent); Assert.Empty(e.Notifier.Calls); Assert.Empty(e.Db.Audits);
            Assert.True(PasswordHelper.Verify(OldPassword, e.Db.Users[School].PasswordHash!));
        }

        [Fact]
        public async Task The_platform_school_is_refused()
        {
            var e = new Env();
            var r = await Resend(e, "PLATFORM1");
            Assert.Equal(403, r.StatusCode);
            Assert.Empty(e.Email.Sent); Assert.Empty(e.Db.Audits);
        }

        [Fact]
        public async Task A_school_without_an_admin_login_is_409()
        {
            var e = new Env();
            e.Db.Users.Remove(School);
            var r = await Resend(e);
            Assert.Equal(409, r.StatusCode);
            Assert.Empty(e.Email.Sent);
        }

        [Fact]
        public async Task An_inactive_school_or_login_is_refused_by_the_reset_with_nothing_sent()
        {
            var e = new Env { Db = { AdminActive = false } };
            var r = await Resend(e);
            Assert.Equal(409, r.StatusCode);
            Assert.False(r.Status);
            Assert.Empty(e.Email.Sent); Assert.Empty(e.Notifier.Calls);
            Assert.True(PasswordHelper.Verify(OldPassword, e.Db.Users[School].PasswordHash!));
        }

        [Fact]
        public async Task Only_a_Super_Admin_gets_through_the_service_even_if_the_controller_were_bypassed()
        {
            var e = new Env();
            var r = await e.Svc().ResendAsync(School, 99, new[] { RoleNames.Teacher }, default);
            Assert.Equal(403, r.StatusCode);
            Assert.Empty(e.Email.Sent); Assert.Empty(e.Notifier.Calls);
            Assert.True(PasswordHelper.Verify(OldPassword, e.Db.Users[School].PasswordHash!));
        }

        // ------------------------------------------------------------------------------------------------ each channel alone
        [Fact]
        public async Task A_failing_email_does_not_stop_the_WhatsApp_message_and_the_password_stays_changed()
        {
            var e = new Env { Email = { Fail = true } };
            var r = await Resend(e);
            Assert.True(r.Status);
            Assert.Equal("FAILED", r.Data!.Email.Status);
            Assert.Equal("EMAIL_FAILED", r.Data.Email.Code);
            Assert.Equal("QUEUED", r.Data.WhatsApp.Status);
            Assert.Single(e.Notifier.Calls);
            Assert.False(PasswordHelper.Verify(OldPassword, e.Db.Users[School].PasswordHash!));   // already changed: not rolled back
            Assert.Contains("email could not be sent", r.Message);
            Assert.Contains("email=FAILED(EMAIL_FAILED)", e.Db.Audits.Single().Reason);
        }

        [Fact]
        public async Task A_failing_WhatsApp_does_not_stop_the_email()
        {
            var e = new Env { Notifier = { Throw = new HttpRequestException($"meta down for {Number}") } };
            var r = await Resend(e);
            Assert.Equal("FAILED", r.Data!.WhatsApp.Status);
            Assert.Equal("QUEUE_FAILED", r.Data.WhatsApp.Code);
            Assert.Equal("SENT", r.Data.Email.Status);
            Assert.Single(e.Email.Sent);
            Assert.DoesNotContain(Number, e.Logs);
        }

        [Fact]
        public async Task A_queue_that_throws_is_a_WhatsApp_failure_only()
        {
            var e = new Env { Queue = new FakeQueue { Throw = new InvalidOperationException("queue full") } };
            var r = await Resend(e);
            Assert.Equal("FAILED", r.Data!.WhatsApp.Status);
            Assert.Equal("SENT", r.Data.Email.Status);
        }

        [Fact]
        public async Task Both_channels_failing_is_still_an_answer_and_the_resend_can_be_tried_again()
        {
            var e = new Env { Email = { Fail = true }, Notifier = { Throw = new InvalidOperationException("x") } };
            var r = await Resend(e);
            Assert.True(r.Status);
            Assert.Equal("FAILED", r.Data!.Email.Status);
            Assert.Equal("FAILED", r.Data.WhatsApp.Status);
            e.Email.Fail = false; e.Notifier.Throw = null;
            var again = await Resend(e);
            Assert.Equal("SENT", again.Data!.Email.Status);                          // the second resend works
            Assert.Equal(1, again.Data.ResendsLeftIn24Hours);
        }

        [Fact]
        public async Task No_number_or_no_email_is_SKIPPED_with_the_reason_and_the_other_channel_still_goes()
        {
            var e = new Env();
            e.Db.Schools[School] = ("Green Valley School", false, null, null, null);
            var r = await Resend(e);
            Assert.Equal("SKIPPED", r.Data!.WhatsApp.Status);
            Assert.Equal("NO_NUMBER", r.Data.WhatsApp.Code);
            Assert.Equal("SKIPPED", r.Data.Email.Status);
            Assert.Equal("NO_EMAIL", r.Data.Email.Code);
            Assert.Empty(e.Email.Sent);
            Assert.Null(Assert.Single(e.Notifier.Calls).Number);                    // the notifier still runs, so the delivery log shows the SKIPPED row
            Assert.Contains("add one", r.Message, StringComparison.OrdinalIgnoreCase);
        }

        [Fact]
        public async Task A_problem_writing_the_result_to_the_audit_row_changes_nothing_else()
        {
            var e = new Env { Db = { ThrowOnAuditUpdate = true } };
            var r = await Resend(e);
            Assert.True(r.Status);
            Assert.Equal("SENT", r.Data!.Email.Status);
            Assert.StartsWith(SchoolWelcomeResendService.ReasonPrefix, e.Db.Audits.Single().Reason);   // still counted, still marked
        }

        // ------------------------------------------------------------------------------------------------ the limit
        [Fact]
        public async Task The_fourth_resend_in_24_hours_is_refused_clearly_and_changes_and_sends_nothing()
        {
            var e = new Env();
            for (var i = 1; i <= 3; i++)
            {
                var ok = await Resend(e);
                Assert.True(ok.Status, ok.Message);
                Assert.Equal(3 - i, ok.Data!.ResendsLeftIn24Hours);
            }
            var hash = e.Db.Users[School].PasswordHash;
            var mails = e.Email.Sent.Count; var calls = e.Notifier.Calls.Count;

            var fourth = await Resend(e);
            Assert.False(fourth.Status);
            Assert.Equal(429, fourth.StatusCode);
            Assert.Contains("3 times", fourth.Message);
            Assert.Equal(hash, e.Db.Users[School].PasswordHash);
            Assert.Equal(mails, e.Email.Sent.Count); Assert.Equal(calls, e.Notifier.Calls.Count);
            Assert.Equal(3, e.Db.Audits.Count);
        }

        [Fact]
        public async Task Resends_older_than_24_hours_and_other_schools_do_not_count()
        {
            var e = new Env();
            for (var i = 0; i < 3; i++) await Resend(e);
            Assert.Equal(429, (await Resend(e)).StatusCode);
            foreach (var a in e.Db.Audits) a.ResetAt = DateTime.UtcNow.AddHours(-25);        // a day later
            Assert.True((await Resend(e)).Status);
            Assert.True((await Resend(e, Other)).Status);                                  // another school has its own count
        }

        [Fact]
        public async Task An_ordinary_password_reset_does_not_use_up_the_resends()
        {
            var e = new Env();
            e.Db.Audits.Add(new TbPasswordResetAudit { AuditId = 99, SchoolId = School, TargetUserId = Admin, TargetLoginId = School, ResetByUserId = SuperUser, Reason = "forgot the password", ResetAt = DateTime.UtcNow });
            Assert.Equal(3, (await e.Svc().GetPreviewAsync(School, default)).Data!.ResendsLeftIn24Hours);
        }

        // ------------------------------------------------------------------------------------------------ the audit row
        [Fact]
        public async Task The_audit_row_says_who_which_school_when_and_the_result_of_each_channel_and_never_the_password()
        {
            var e = new Env();
            var before = DateTime.UtcNow.AddSeconds(-5);
            await Resend(e);
            var audit = Assert.Single(e.Db.Audits);
            Assert.Equal(SuperUser, audit.ResetByUserId);
            Assert.Equal(School, audit.SchoolId);
            Assert.Equal(Admin, audit.TargetUserId);
            Assert.True(audit.ResetAt >= before);
            Assert.Equal("Resend welcome: whatsapp=QUEUED, email=SENT", audit.Reason);
            Assert.DoesNotContain(PasswordIn(e.Email.Sent.Single().Html), audit.Reason);
        }

        // ------------------------------------------------------------------------------------------------ logs
        [Fact]
        public async Task No_log_line_holds_a_password_an_email_address_a_full_number_or_the_failure_text_of_a_send()
        {
            var e = new Env { Email = { Fail = true }, Notifier = { Throw = new HttpRequestException($"meta refused {Number}") } };
            await Resend(e);
            e.Email.Fail = false; e.Notifier.Throw = null;
            await Resend(e);
            var password = PasswordIn(e.Email.Sent.Single().Html);
            Assert.NotEmpty(e.Logs);
            Assert.DoesNotContain(password, e.Logs);
            Assert.DoesNotContain(PrimaryEmail, e.Logs);
            Assert.DoesNotContain("greenvalley.example", e.Logs);
            Assert.DoesNotContain(Number, e.Logs);
            Assert.DoesNotContain("9876543210", e.Logs);
            Assert.DoesNotContain("smtp refused", e.Logs);
        }

        // ------------------------------------------------------------------------------------------------ the confirmation dialog's data
        [Fact]
        public async Task The_preview_shows_masked_targets_and_sends_nothing()
        {
            var e = new Env();
            var p = (await e.Svc().GetPreviewAsync(School, default)).Data!;
            Assert.Equal("p***@greenvalley.example", p.MaskedEmail);
            Assert.Equal("+91******3210", p.MaskedWhatsApp);
            Assert.Equal(3, p.ResendsLeftIn24Hours);
            Assert.Equal(3, p.MaxResendsPer24Hours);
            Assert.DoesNotContain(PrimaryEmail, JsonSerializer.Serialize(p));
            Assert.Empty(e.Email.Sent); Assert.Empty(e.Notifier.Calls); Assert.Empty(e.Db.Audits);
            Assert.Equal(404, (await e.Svc().GetPreviewAsync("NOPE", default)).StatusCode);
        }

        [Fact]
        public void The_email_encodes_everything_and_names_the_school_the_login_and_the_new_password()
        {
            var (subject, html) = EmailTemplates.SchoolWelcomeResent("<b>Evil</b> & Sons", "SCH1", "SCH1", "Pa<ss>&w#1", "https://smss.example/login");
            Assert.DoesNotContain("<b>", html);
            Assert.Contains("&lt;b&gt;Evil&lt;/b&gt; &amp; Sons", html);
            Assert.Equal("Pa<ss>&w#1", PasswordIn(html));
            Assert.Contains("no longer works", html);
            Assert.Contains("SMSS", subject);
        }

        // ------------------------------------------------------------------------------------------------ the endpoint
        private static (SchoolsController Controller, DefaultHttpContext Http) Controller(Env e, params string[] roles)
        {
            var http = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, SuperUser.ToString()) }.Concat(roles.Select(r => new Claim(ClaimTypes.Role, r))), "test")),
            };
            return (new SchoolsController(e.Svc()) { ControllerContext = new ControllerContext { HttpContext = http } }, http);
        }

        [Fact]
        public async Task The_endpoint_answers_in_the_envelope_with_no_store_and_never_shows_the_password()
        {
            var e = new Env();
            var (controller, http) = Controller(e, RoleNames.SuperAdmin);
            var result = Assert.IsType<ObjectResult>(await controller.ResendWelcome(School, default));
            Assert.Equal(200, result.StatusCode);
            var body = Assert.IsType<ApiResponse<SchoolWelcomeResendResultDto>>(result.Value);
            Assert.True(body.Status);
            Assert.Equal("private, no-store", http.Response.Headers["Cache-Control"].ToString());
            Assert.DoesNotContain(PasswordIn(e.Email.Sent.Single().Html), JsonSerializer.Serialize(body));
        }

        [Fact]
        public void Only_the_Super_Admin_passes_the_filter_everyone_else_gets_403_before_anything_runs()
        {
            Assert.NotEmpty(typeof(SchoolsController).GetCustomAttributes(typeof(SuperAdminOnlyAttribute), true));
            Assert.NotEmpty(typeof(SchoolsController).GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true));
            foreach (var role in new[] { RoleNames.SchoolAdmin, RoleNames.Principal, RoleNames.Accountant, RoleNames.Teacher, RoleNames.AdmissionStaff, RoleNames.StoreKeeper, RoleNames.Student, RoleNames.Guardian, RoleNames.Driver })
                Assert.Equal(403, Run(role));
            Assert.Null(Run(RoleNames.SuperAdmin));

            static int? Run(string role)
            {
                var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "5"), new Claim(ClaimTypes.Role, role) }, "test")) };
                var ctx = new AuthorizationFilterContext(new ActionContext(http, new RouteData(), new ActionDescriptor()), new List<IFilterMetadata>());
                new SuperAdminOnlyAttribute().OnAuthorization(ctx);
                return (ctx.Result as ObjectResult)?.StatusCode;
            }
        }

        [Fact]
        public void Both_actions_are_POST_or_GET_never_PATCH_and_the_route_is_the_one_asked_for()
        {
            var routes = typeof(SchoolsController).GetMethods().Select(m => (Http: m.GetCustomAttributes(true).OfType<IActionHttpMethodProvider>().FirstOrDefault(), m))
                .Where(x => x.Http != null).ToList();
            Assert.Equal(2, routes.Count);
            Assert.DoesNotContain(routes, x => x.Http!.HttpMethods.Contains("PATCH"));
            Assert.Equal("api/Schools", typeof(SchoolsController).GetCustomAttributes(typeof(RouteAttribute), true).Cast<RouteAttribute>().Single().Template);
            Assert.Contains(routes, x => x.Http!.HttpMethods.Contains("POST") && ((IRouteTemplateProvider)x.Http).Template == "{schoolId}/resend-welcome");
        }
    }
}
