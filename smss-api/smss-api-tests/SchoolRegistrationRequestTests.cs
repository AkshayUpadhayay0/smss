using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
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
    /// Self-service school registration (form, email code, review, approval through the ONE registration service), the public map points and the visitor's real address.
    /// The [DbFact] tests need SMSS_TEST_PG and a template with script 40.
    /// </summary>
    public class SchoolRegistrationRequestTests
    {
        private sealed class FakeEmail : IEmailService
        {
            public readonly List<(string To, string Subject, string Html)> Sent = new();
            public bool Fail;

            public Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
            {
                if (Fail) throw new InvalidOperationException("smtp down");
                lock (Sent) Sent.Add((toEmail, subject, htmlBody));
                return Task.CompletedTask;
            }

            public string LastCode => Regex.Match(Sent.Last(m => m.Subject.Contains("verification code")).Html, "<strong>([0-9]{6})</strong>").Groups[1].Value;
        }

        private static IConfiguration Config(params (string, string)[] extra)
        {
            var d = new Dictionary<string, string?> { ["Jwt:Key"] = "test-key-test-key-test-key-test-key" };
            foreach (var (k, v) in extra) d[k] = v;
            return new ConfigurationBuilder().AddInMemoryCollection(d).Build();
        }

        // Wired as Program.cs wires it: one DbContext per request, shared by the two services
        private static SchoolRegistrationRequestService Svc(TaxDb db, FakeEmail email, IConfiguration? config = null)
        {
            var ctx = db.Ctx();
            config ??= Config(("SchoolRegistration:AutoApprove", "false"));
            var schools = new SchoolRegistrationRepository(ctx);
            var registration = new SchoolRegistrationService(schools, null!, email, config, new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);
            return new SchoolRegistrationRequestService(new SchoolRegistrationRequestRepository(ctx), schools, registration, email, config, NullLogger<SchoolRegistrationRequestService>.Instance);
        }

        private static PublicSchoolRegistrationRequest Form(string code = "09123456789", string email = "owner@newschool.example", string name = "New Test School") => new()
        {
            SchoolName = name, SchoolCode = code, AcademicStartYear = SchoolClock.Today().Year, WhatsAppNumber = "98765 43210",
            ContactType = "School Owner", ContactName = "Asha Rao", ContactEmail = email, ContactMobile = "9876501234", Consent = true,
        };

        private static async Task<string> Submit(TaxDb db, FakeEmail email, PublicSchoolRegistrationRequest form, IConfiguration? config = null)
        {
            var r = await Svc(db, email, config).SubmitAsync(form, "203.0.113.7", "test", default);
            Assert.True(r.StatusCode == 201, r.Message);
            return ((RegistrationCodeSentDto)r.Data!).RequestToken;
        }

        private static Task<ApiResponse<object>> Verify(TaxDb db, FakeEmail email, string token, string code, IConfiguration? config = null) =>
            Svc(db, email, config).VerifyAsync(new VerifyRegistrationCodeRequest { RequestToken = token, Code = code }, default);

        private static async Task<long> Pending(TaxDb db, FakeEmail email, string code = "09123456789", string address = "owner@newschool.example")
        {
            var token = await Submit(db, email, Form(code, address));
            var r = await Verify(db, email, token, email.LastCode);
            Assert.True(r.StatusCode == 200, r.Message);
            return db.Scalar<long>("select max(request_id) from tb_school_registration_requests");
        }

        private static long Admin(TaxDb db) => db.Scalar<long>("select min(ur.user_id) from tb_user_roles ur join lut_roles r using (role_id) where r.role_name = 'Super Admin'");
        private static string Status(TaxDb db, long id) => db.Scalar<string>($"select status from tb_school_registration_requests where request_id = {id}");
        private static long SchoolsWithCode(TaxDb db, string code) => db.Scalar<long>($"select count(*) from tb_schools where school_code = '{code}'");

        // ------------------------------------------------------------ rules (no database)
        [Fact]
        public void The_form_needs_only_what_registration_requires()
        {
            var ok = Form();
            Assert.Empty(RegistrationRequestRules.CleanAndValidate(ok, SchoolClock.Today()));

            var empty = new PublicSchoolRegistrationRequest();
            Assert.Equal(new[] { "academicStartYear", "consent", "contactEmail", "contactMobile", "contactName", "contactType", "schoolCode", "schoolName", "whatsAppNumber" },
                RegistrationRequestRules.CleanAndValidate(empty, SchoolClock.Today()).Keys.OrderBy(k => k));
        }

        [Theory]
        [InlineData("1234567890")]
        [InlineData("123456789012")]
        [InlineData("ABC12345678")]
        public void The_UDISE_code_is_exactly_eleven_digits(string code) =>
            Assert.Contains("schoolCode", RegistrationRequestRules.CleanAndValidate(Form(code), SchoolClock.Today()).Keys);

        [Fact]
        public void Same_as_mobile_needs_the_school_mobile()
        {
            var form = Form();
            form.WhatsAppNumber = null; form.WhatsAppSameAsMobile = true;
            Assert.Contains("whatsAppNumber", RegistrationRequestRules.CleanAndValidate(form, SchoolClock.Today()).Keys);
            form.SchoolMobile = "9812345678";
            Assert.Empty(RegistrationRequestRules.CleanAndValidate(form, SchoolClock.Today()));
        }

        [Fact]
        public void Typed_text_never_becomes_HTML_in_an_email()
        {
            const string bad = "<a href=\"https://evil.example\">click</a>";
            var login = EmailTemplates.SchoolAdminCredentials(bad, "SCH1", "SCH1", "pw", null).Html;
            var rejected = EmailTemplates.RegistrationRejected(bad, "line one\r\n<script>x</script>").Html;
            Assert.DoesNotContain("<a href", login);
            Assert.DoesNotContain("<a href", rejected);
            Assert.DoesNotContain("<script>", rejected);
            Assert.Contains("line one<br>&lt;script&gt;", rejected);
        }

        [Fact]
        public void The_map_point_has_a_latitude_and_a_longitude_and_nothing_else() =>
            Assert.Equal(new[] { "Latitude", "Longitude" }, typeof(SchoolMapPointDto).GetProperties().Select(p => p.Name).OrderBy(n => n));

        // ------------------------------------------------------------ the visitor's real address behind a reverse proxy
        private static async Task<string> AddressSeen(string connectionFrom, string? forwardedFor, params (string, string)[] config)
        {
            var options = new ForwardedHeadersOptions();
            ForwardedHeaderSetup.Apply(options, Config(config));
            var context = new DefaultHttpContext();
            context.Connection.RemoteIpAddress = IPAddress.Parse(connectionFrom);
            if (forwardedFor != null) context.Request.Headers["X-Forwarded-For"] = forwardedFor;
            await new ForwardedHeadersMiddleware(_ => Task.CompletedTask, NullLoggerFactory.Instance, Options.Create(options)).Invoke(context);
            return context.Connection.RemoteIpAddress!.ToString();
        }

        [Theory]
        [InlineData("127.0.0.1")]
        [InlineData("::1")]
        public async Task A_proxy_on_the_same_machine_is_trusted_without_any_setting(string proxy) =>
            Assert.Equal("203.0.113.7", await AddressSeen(proxy, "203.0.113.7"));

        [Fact]
        public async Task Only_the_address_the_proxy_added_counts_not_one_the_visitor_typed() =>
            Assert.Equal("203.0.113.7", await AddressSeen("127.0.0.1", "10.9.9.9, 203.0.113.7"));

        [Fact]
        public async Task Another_machine_is_not_believed_until_it_is_listed()
        {
            Assert.Equal("198.51.100.20", await AddressSeen("198.51.100.20", "203.0.113.7"));
            Assert.Equal("203.0.113.7", await AddressSeen("172.17.0.1", "203.0.113.7", ("ForwardedHeaders:KnownProxies:0", "172.17.0.1")));
        }

        // ------------------------------------------------------------ submit, code, duplicates
        [DbFact]
        public async Task A_confirmed_request_waits_for_review_and_no_school_exists_yet()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var schools = db.Scalar<long>("select count(*) from tb_schools");
            var token = await Submit(db, email, Form(name: "Visitor Typed Name"));

            Assert.Equal("owner@newschool.example", email.Sent.Single().To);
            Assert.DoesNotContain("Visitor Typed Name", email.Sent.Single().Html);
            Assert.NotEqual(email.LastCode, db.Scalar<string>("select code_hash from tb_school_registration_requests"));
            Assert.NotEqual(token, db.Scalar<string>("select request_token_hash from tb_school_registration_requests"));
            Assert.Equal(0, (await Svc(db, email).GetSummaryAsync(default)).Data!.Pending);          // unverified requests are not shown
            Assert.Equal(0, (await Svc(db, email).ListAsync(null, null, 1, 10, default)).Data!.Total);

            Assert.Equal(200, (await Verify(db, email, token, email.LastCode)).StatusCode);
            Assert.Equal(200, (await Verify(db, email, token, email.LastCode)).StatusCode);           // a double click
            var item = (await Svc(db, email).ListAsync("PENDING", "visitor", 1, 10, default)).Data!.Items.Single();
            Assert.Empty(item.Warnings);
            Assert.Equal("203.0.113.7", (await Svc(db, email).GetAsync(item.RequestId, default)).Data!.IpAddress);
            Assert.Equal(schools, db.Scalar<long>("select count(*) from tb_schools"));
        }

        [DbFact]
        public async Task Wrong_codes_run_out_and_an_expired_code_is_refused()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var token = await Submit(db, email, Form());
            var wrong = email.LastCode == "000000" ? "111111" : "000000";
            for (var i = 0; i < 5; i++) Assert.Equal(400, (await Verify(db, email, token, wrong)).StatusCode);
            var after = await Verify(db, email, token, email.LastCode);                              // the right code no longer helps
            Assert.Equal(400, after.StatusCode);
            Assert.Contains("Too many", after.Message);

            var second = await Submit(db, email, Form(email: "other@newschool.example"));
            db.Exec("update tb_school_registration_requests set code_expires_at = now() - interval '1 minute'");
            Assert.Contains("expired", (await Verify(db, email, second, email.LastCode)).Message);
            Assert.Equal(400, (await Verify(db, email, new string('a', 43), "123456")).StatusCode);   // a token never issued
        }

        [DbFact]
        public async Task Duplicates_are_told_only_after_the_email_is_proved()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            db.Exec($"update tb_schools set school_code = '07000000001' where school_id = '{TaxDb.SchoolB}'");

            var token = await Submit(db, email, Form("07000000001"));                                 // same answer as for any school
            var told = await Verify(db, email, token, email.LastCode);
            Assert.Equal(409, told.StatusCode);
            Assert.Contains("already registered", told.Message);
            Assert.Equal(0, (await Svc(db, email).GetSummaryAsync(default)).Data!.Pending);

            await Pending(db, email, "07000000002", "one@newschool.example");
            var again = await Submit(db, email, Form("07000000003", "one@newschool.example"));
            Assert.Equal(409, (await Verify(db, email, again, email.LastCode)).StatusCode);

            // two people asking for one code: both wait, and the reviewer is warned
            await Pending(db, email, "07000000002", "two@newschool.example");
            var items = (await Svc(db, email).ListAsync("PENDING", null, 1, 10, default)).Data!.Items;
            Assert.Equal(2, items.Count);
            Assert.All(items, i => Assert.Contains("Another waiting request has the same UDISE code.", i.Warnings));
        }

        [DbFact]
        public async Task Emails_are_limited_per_address_and_for_the_whole_site()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            for (var i = 0; i < 5; i++) await Submit(db, email, Form());
            Assert.Equal(429, (await Svc(db, email).SubmitAsync(Form(), null, null, default)).StatusCode);
            Assert.Equal(5, email.Sent.Count);

            var site = Config(("SchoolRegistration:MaxCodeEmailsPerDay", "5"));
            Assert.Equal(429, (await Svc(db, email, site).SubmitAsync(Form(email: "fresh@newschool.example"), null, null, default)).StatusCode);
            Assert.Equal(5, email.Sent.Count);
        }

        [DbFact]
        public async Task A_new_code_waits_a_minute_and_is_sent_at_most_three_times()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var token = await Submit(db, email, Form());
            var resend = new ResendRegistrationCodeRequest { RequestToken = token };
            Assert.Equal(429, (await Svc(db, email).ResendAsync(resend, default)).StatusCode);          // too soon
            for (var i = 0; i < 2; i++)
            {
                db.Exec("update tb_school_registration_requests set last_code_sent_at = now() - interval '2 minutes'");
                Assert.Equal(200, (await Svc(db, email).ResendAsync(resend, default)).StatusCode);
            }
            db.Exec("update tb_school_registration_requests set last_code_sent_at = now() - interval '2 minutes'");
            Assert.Equal(429, (await Svc(db, email).ResendAsync(resend, default)).StatusCode);
            Assert.Equal(200, (await Verify(db, email, token, email.LastCode)).StatusCode);              // the newest code works
        }

        [DbFact]
        public async Task A_bot_stores_nothing_a_failed_email_stores_nothing_and_old_unverified_requests_are_removed()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var bot = Form(); bot.Website = "https://spam.example";
            Assert.Equal(201, (await Svc(db, email).SubmitAsync(bot, null, null, default)).StatusCode);
            Assert.Empty(email.Sent);
            Assert.Equal(0, db.Scalar<long>("select count(*) from tb_school_registration_requests"));

            email.Fail = true;
            Assert.Equal(503, (await Svc(db, email).SubmitAsync(Form(), null, null, default)).StatusCode);
            Assert.Equal(0, db.Scalar<long>("select count(*) from tb_school_registration_requests"));

            email.Fail = false;
            await Submit(db, email, Form(email: "old@newschool.example"));
            db.Exec("update tb_school_registration_requests set created_at = now() - interval '25 hours'");
            await Submit(db, email, Form());
            Assert.Equal("owner@newschool.example", db.Scalar<string>("select string_agg(contact_email, ',') from tb_school_registration_requests"));
        }

        [DbFact]
        public async Task A_rejected_request_is_removed_90_days_after_the_decision_and_an_approved_one_is_kept()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var old = await Pending(db, email, "07000000011", "old@newschool.example");
            var recent = await Pending(db, email, "07000000012", "recent@newschool.example");
            var approved = await Pending(db, email, "07000000013", "approved@newschool.example");
            var admin = Admin(db);
            Assert.Equal(200, (await Svc(db, email).RejectAsync(old, admin, new RejectRegistrationRequest(), default)).StatusCode);
            Assert.Equal(200, (await Svc(db, email).RejectAsync(recent, admin, new RejectRegistrationRequest(), default)).StatusCode);
            Assert.Equal(201, (await Svc(db, email).ApproveAsync(approved, admin, default)).StatusCode);
            // created long ago all three: only the DECISION date counts
            db.Exec("update tb_school_registration_requests set created_at = now() - interval '400 days', decided_at = now() - interval '91 days'");
            db.Exec($"update tb_school_registration_requests set decided_at = now() - interval '89 days' where request_id = {recent}");

            await Submit(db, email, Form("07000000014", "next@newschool.example"));

            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_school_registration_requests where request_id = {old}"));
            Assert.Equal("REJECTED", Status(db, recent));
            Assert.Equal("APPROVED", Status(db, approved));
        }

        [DbFact]
        public async Task A_right_code_creates_the_school_at_once()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var token = await Submit(db, email, Form());
            var r = await Verify(db, email, token, email.LastCode, Config());

            Assert.True(r.StatusCode == 200, r.Message);
            var made = Assert.IsType<RegistrationVerifiedDto>(r.Data);
            Assert.True(made.SchoolCreated);
            Assert.True(made.EmailSent);
            Assert.NotEmpty(made.TemporaryPassword!);
            Assert.Equal(1, SchoolsWithCode(db, "09123456789"));
            Assert.Equal("APPROVED", db.Scalar<string>("select status from tb_school_registration_requests"));

            var again = Assert.IsType<RegistrationVerifiedDto>((await Verify(db, email, token, "000000", Config())).Data);
            Assert.True(again.SchoolCreated);
            Assert.Null(again.TemporaryPassword);   // only the call that created the school gets it
            Assert.Equal(1, SchoolsWithCode(db, "09123456789"));
        }

        // ------------------------------------------------------------ decisions
        [DbFact]
        public async Task Approval_creates_the_school_through_the_registration_service_once()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var id = await Pending(db, email);

            var r = await Svc(db, email).ApproveAsync(id, Admin(db), default);
            Assert.True(r.StatusCode == 201, r.Message);
            var made = Assert.IsType<SchoolRegistrationResponse>(r.Data);
            var school = made.School.SchoolId;
            Assert.NotEmpty(made.TemporaryPassword);
            Assert.True(made.EmailSent);
            Assert.Equal("owner@newschool.example", made.EmailSentTo);
            Assert.Equal("+919876543210", db.Scalar<string>($"select whatsapp_number from tb_schools where school_id = '{school}'"));
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_school_contacts where school_id = '{school}' and is_primary"));
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_academic_years where school_id = '{school}' and is_current"));
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_users where school_id = '{school}'"));
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_school_subscriptions where school_id = '{school}'"));
            Assert.False(db.Scalar<bool>($"select show_on_website from tb_schools where school_id = '{school}'"));
            Assert.Equal("APPROVED", Status(db, id));
            Assert.Equal(school, db.Scalar<string>($"select created_school_id from tb_school_registration_requests where request_id = {id}"));

            Assert.Equal(409, (await Svc(db, email).ApproveAsync(id, Admin(db), default)).StatusCode);
            Assert.Equal(409, (await Svc(db, email).RejectAsync(id, Admin(db), new RejectRegistrationRequest(), default)).StatusCode);
            Assert.Equal(1, SchoolsWithCode(db, "09123456789"));
        }

        [DbFact]
        public async Task Two_approvals_at_once_create_one_school()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var id = await Pending(db, email);
            var admin = Admin(db);

            var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Task.Run(() => Svc(db, email).ApproveAsync(id, admin, default))));
            Assert.Equal(1, results.Count(r => r.StatusCode == 201));
            Assert.All(results.Where(r => r.StatusCode != 201), r => Assert.Equal(409, r.StatusCode));
            Assert.Equal(1, SchoolsWithCode(db, "09123456789"));
        }

        [DbFact]
        public async Task A_refused_approval_leaves_the_request_waiting_and_an_interrupted_one_is_finished()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var id = await Pending(db, email, "07000000009");
            db.Exec($"update tb_schools set school_code = '07000000009' where school_id = '{TaxDb.SchoolB}'");   // registered by hand meanwhile

            Assert.Equal(409, (await Svc(db, email).ApproveAsync(id, Admin(db), default)).StatusCode);
            Assert.Equal("PENDING", Status(db, id));

            // the process stopped after the school was created and before the request was marked
            db.Exec($"insert into tb_school_contacts (school_id, contact_type, contact_name, email, is_primary, created_at, updated_at) values ('{TaxDb.SchoolB}', 'Principal', 'X', 'owner@newschool.example', false, now(), now())");
            db.Exec($"update tb_school_registration_requests set status = 'APPROVING', updated_at = now() - interval '10 minutes' where request_id = {id}");
            var r = await Svc(db, email).ApproveAsync(id, Admin(db), default);
            Assert.Equal(200, r.StatusCode);
            Assert.Equal("APPROVED", Status(db, id));
            Assert.Equal(TaxDb.SchoolB, db.Scalar<string>($"select created_school_id from tb_school_registration_requests where request_id = {id}"));
        }

        [DbFact]
        public async Task Rejection_emails_the_applicant_the_reason_and_creates_nothing()
        {
            using var db = new TaxDb();
            var email = new FakeEmail();
            var id = await Pending(db, email);

            Assert.Equal(400, (await Svc(db, email).RejectAsync(id, Admin(db), new RejectRegistrationRequest { Reason = new string('x', 501) }, default)).StatusCode);
            var r = await Svc(db, email).RejectAsync(id, Admin(db), new RejectRegistrationRequest { Reason = "We could not reach you by phone." }, default);
            Assert.True(r.Data!.EmailSent);
            Assert.Equal("owner@newschool.example", email.Sent.Last().To);
            Assert.Contains("We could not reach you by phone.", email.Sent.Last().Html);
            Assert.Equal("REJECTED", Status(db, id));
            Assert.Equal(409, (await Svc(db, email).ApproveAsync(id, Admin(db), default)).StatusCode);
            Assert.Equal(0, SchoolsWithCode(db, "09123456789"));
        }

        // ------------------------------------------------------------ what the public site reads
        [DbFact]
        public async Task The_map_shows_only_active_switched_on_schools_with_coordinates_and_never_the_platform_school()
        {
            using var db = new TaxDb();
            db.Exec("update tb_schools set show_on_website = false, latitude = null, longitude = null");
            Assert.Empty(await Points(db));

            var platform = db.Scalar<string>("select u.school_id from tb_users u join tb_user_roles ur using (user_id) join lut_roles r using (role_id) where r.role_code = 'SUPER_ADMIN' limit 1");
            db.Exec($"update tb_schools set show_on_website = true, latitude = 11.111111, longitude = 77.111111 where school_id = '{platform}'");
            db.Exec($"update tb_schools set show_on_website = true, latitude = 30.316496, longitude = 78.032188 where school_id = '{TaxDb.SchoolB}'");
            db.Exec($"update tb_schools set latitude = 26.8467, longitude = 80.9462 where school_id = '{TaxDb.SchoolA}'");          // switch off

            var only = Assert.Single(await Points(db));
            Assert.Equal((30.316m, 78.032m), (only.Latitude, only.Longitude));                                                       // about 100 metres

            db.Exec($"update tb_schools set school_status_id = (select sid from lut_status where sname = 'Inactive' and stype = 'general status') where school_id = '{TaxDb.SchoolB}'");
            Assert.Empty(await Points(db));
        }

        private static async Task<List<SchoolMapPointDto>> Points(TaxDb db)
        {
            var cache = new MemoryCache(new MemoryCacheOptions());
            var svc = new PartnerSchoolService(new PartnerSchoolRepository(db.Ctx()), cache, new PartnerSchoolCache(cache), Config(), NullLogger<PartnerSchoolService>.Instance);
            return (await svc.GetPublicMapAsync(default)).Data!;
        }

        [DbFact]
        public async Task The_trial_length_comes_from_the_active_pricing_row()
        {
            using var db = new TaxDb();
            db.Exec("update tb_subscription_pricing set trial_days = 21 where is_active");
            Assert.Equal(21, (await Svc(db, new FakeEmail()).GetPublicSettingsAsync(default)).Data!.TrialDays);
        }
    }
}
