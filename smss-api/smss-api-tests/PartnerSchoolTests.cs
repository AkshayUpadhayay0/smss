using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api.Helpers;
using smss_api_db_layer.@interface;
using smss_api_db_layer.entity;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.service;
using smss_api_service_layer.@interface;
using Xunit;

namespace smss_api_tests
{
    /// <summary>The public school map + the Super Admin website-visibility switch.</summary>
    public class PartnerSchoolTests
    {
        private sealed class FakeRepo : IPartnerSchoolRepository
        {
            public List<SchoolMapPointRow> Points = new();
            public int MapCalls;
            public (string Id, bool Show)? Set;
            public bool Exists = true;
            public bool Platform;
            public Exception? Throw;

            public Task<List<SchoolMapPointRow>> GetMapPointsAsync(string activeName, string statusType, int max, CancellationToken ct)
            {
                MapCalls++;
                if (Throw != null) throw Throw;
                return Task.FromResult(Points.Take(max).ToList());
            }

            public Task<bool> IsPlatformSchoolAsync(string schoolId, CancellationToken ct) => Task.FromResult(Platform);

            public Task<bool> SetShowOnWebsiteAsync(string schoolId, bool show, DateTime nowUtc, CancellationToken ct)
            {
                if (!Exists) return Task.FromResult(false);
                Set = (schoolId, show);
                return Task.FromResult(true);
            }
        }

        private static IConfiguration Config(int? seconds = null)
        {
            var d = new Dictionary<string, string?>();
            if (seconds != null) d["PartnerSchools:CacheSeconds"] = seconds.ToString();
            return new ConfigurationBuilder().AddInMemoryCollection(d).Build();
        }

        private static PartnerSchoolService Svc(FakeRepo repo, IConfiguration? cfg = null, IMemoryCache? cache = null)
        {
            cache ??= new MemoryCache(new MemoryCacheOptions());
            return new(repo, cache, new PartnerSchoolCache(cache), cfg ?? Config(), NullLogger<PartnerSchoolService>.Instance);
        }

        private static PublicSiteController Controller(FakeRepo repo, IConfiguration config) =>
            new(Svc(repo, config), Fake.Of<ISchoolRegistrationRequestService>(), config) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

        // ------------------------------------------------------------ what the public sees
        [Fact]
        public void ThePartnerSchoolsList_IsGone()
        {
            var controllers = typeof(PublicSiteController).Assembly.GetTypes().Where(t => typeof(ControllerBase).IsAssignableFrom(t));
            Assert.DoesNotContain(controllers, t => t.GetCustomAttributes<RouteAttribute>().Any(r => r.Template.Contains("partner-schools")));
        }

        [Fact]
        public void MapEndpoint_IsAnonymous_ReadOnly_TakesNoInput_AndRateLimited()
        {
            var t = typeof(PublicSiteController);
            Assert.NotEmpty(t.GetCustomAttributes<AllowAnonymousAttribute>());
            var map = t.GetMethod("SchoolMap")!;
            Assert.NotNull(map.GetCustomAttribute<HttpGetAttribute>());
            Assert.Equal(new[] { typeof(CancellationToken) }, map.GetParameters().Select(p => p.ParameterType).ToArray());   // no query parameter can pick a school
            Assert.Equal(PublicSiteController.RateLimitPolicy, map.GetCustomAttribute<EnableRateLimitingAttribute>()!.PolicyName);
            Assert.NotEqual(PublicEnquiriesController.RateLimitPolicy, PublicSiteController.RateLimitPolicy);   // its own, separately configured policy
        }

        [Fact]
        public async Task MapEndpoint_SendsCacheControl_OnSuccess_AndNoStoreOnFailure()
        {
            var ok = Controller(new FakeRepo(), Config(seconds: 120));
            Assert.Equal(200, Fake.Code(await ok.SchoolMap(default)));
            Assert.Equal("public, max-age=120", ok.Response.Headers.CacheControl.ToString());

            var bad = Controller(new FakeRepo { Throw = new InvalidOperationException("secret db detail") }, Config());
            var res = await bad.SchoolMap(default);
            Assert.Equal(500, Fake.Code(res));
            Assert.Equal("no-store", bad.Response.Headers.CacheControl.ToString());
            var body = (ApiResponse<List<SchoolMapPointDto>>)((ObjectResult)res).Value!;
            Assert.DoesNotContain("secret", body.Message);   // generic message; the detail only goes to the log
        }

        // ------------------------------------------------------------ cache
        [Fact]
        public async Task Answer_IsCached_UntilTheSuperAdminChangesAFlag()
        {
            var repo = new FakeRepo();
            var svc = Svc(repo, Config(seconds: 300));
            await svc.GetPublicMapAsync(default);
            await svc.GetPublicMapAsync(default);
            Assert.Equal(1, repo.MapCalls);

            var set = await svc.SetVisibilityAsync("sch1", new SetWebsiteVisibilityRequest { Show = false }, default);
            Assert.Equal(200, set.StatusCode);
            await svc.GetPublicMapAsync(default);
            Assert.Equal(2, repo.MapCalls);
        }

        [Fact]
        public async Task CacheSecondsZero_MeansNoCaching()
        {
            var repo = new FakeRepo();
            var svc = Svc(repo, Config(seconds: 0));
            await svc.GetPublicMapAsync(default);
            await svc.GetPublicMapAsync(default);
            Assert.Equal(2, repo.MapCalls);
        }

        [Fact]
        public async Task FailureIsNotCached_AndIsGeneric()
        {
            var repo = new FakeRepo { Throw = new InvalidOperationException("boom") };
            var svc = Svc(repo);
            var r = await svc.GetPublicMapAsync(default);
            Assert.False(r.Status);
            Assert.Equal(500, r.StatusCode);
            Assert.DoesNotContain("boom", r.Message);
            repo.Throw = null;
            Assert.True((await svc.GetPublicMapAsync(default)).Status);
        }

        // ------------------------------------------------------------ Super Admin switch
        [Fact]
        public async Task SetVisibility_SetsTheFlag_ForTheRouteSchoolOnly()
        {
            var repo = new FakeRepo();
            var r = await Svc(repo).SetVisibilityAsync("sch1", new SetWebsiteVisibilityRequest { Show = true }, default);
            Assert.True(r.Status);
            Assert.Equal(("sch1", true), repo.Set);
            Assert.True(r.Data!.ShowOnWebsite);
        }

        [Fact]
        public async Task SetVisibility_UnknownSchool_Is404_AndMissingShowIs400()
        {
            var svc = Svc(new FakeRepo { Exists = false });
            Assert.Equal(404, (await svc.SetVisibilityAsync("nope", new SetWebsiteVisibilityRequest { Show = true }, default)).StatusCode);
            Assert.Equal(400, (await Svc(new FakeRepo()).SetVisibilityAsync("sch1", new SetWebsiteVisibilityRequest(), default)).StatusCode);
        }

        [Fact]
        public void SetVisibilityEndpoint_IsPost_AuthorizedAndSuperAdminOnly_SchoolFromRouteOnly()
        {
            var t = typeof(SuperAdminSchoolsController);
            Assert.NotEmpty(t.GetCustomAttributes<AuthorizeAttribute>());        // anonymous -> 401
            Assert.NotEmpty(t.GetCustomAttributes<SuperAdminOnlyAttribute>());   // other roles -> 403
            var m = t.GetMethod("SetWebsiteVisibility")!;
            Assert.NotNull(m.GetCustomAttribute<HttpPostAttribute>());
            Assert.Null(m.GetCustomAttribute<HttpPatchAttribute>());
            Assert.Empty(m.GetCustomAttributes<AllowAnonymousAttribute>());
            Assert.DoesNotContain(typeof(SetWebsiteVisibilityRequest).GetProperties(), p => p.Name.Contains("School", StringComparison.OrdinalIgnoreCase));   // the body cannot name a school
        }

        [Fact]
        public void SetVisibilityEndpoint_Refuses403_ToEveryRoleExceptSuperAdmin_AndLetsSuperAdminThrough()
        {
            var attr = typeof(SuperAdminSchoolsController).GetCustomAttribute<SuperAdminOnlyAttribute>()!;
            foreach (var role in Fake.AllRoles.Where(r => r != "Super Admin").Concat(new[] { "Driver" }))
            {
                var ctx = Ctx(Fake.User("SCH1", 7, role));
                attr.OnAuthorization(ctx);
                Assert.True(ctx.Result is ObjectResult { StatusCode: 403 }, $"must refuse {role}");
            }
            var ok = Ctx(Fake.User(null, 1, "Super Admin"));
            attr.OnAuthorization(ok);
            Assert.Null(ok.Result);
        }

        private static AuthorizationFilterContext Ctx(System.Security.Claims.ClaimsPrincipal user) =>
            new(new ActionContext(new DefaultHttpContext { User = user }, new Microsoft.AspNetCore.Routing.RouteData(), new Microsoft.AspNetCore.Mvc.Abstractions.ActionDescriptor()), new List<IFilterMetadata>());

        // ------------------------------------------------------------ the platform's own school
        [Fact]
        public async Task SetVisibility_RefusesThePlatformSchool_With400_AndWritesNothing()
        {
            var repo = new FakeRepo { Platform = true };
            foreach (var show in new[] { true, false })
            {
                var r = await Svc(repo).SetVisibilityAsync("ANY_ID", new SetWebsiteVisibilityRequest { Show = show }, default);
                Assert.False(r.Status);
                Assert.Equal(400, r.StatusCode);
                Assert.Null(r.Data);
            }
            Assert.Null(repo.Set);
        }

        // ------------------------------------------------------------ the cache is cleared when a school changes
        private static (SchoolRegistrationService Svc, IMemoryCache Cache, TbSchools School) RegistrationService()
        {
            var cache = new MemoryCache(new MemoryCacheOptions());
            cache.Set(PartnerSchoolCache.MapCacheKey, new List<SchoolMapPointDto> { new() });
            var school = new TbSchools { SchoolId = "SCH1", SchoolCode = "C1", SchoolName = "First School", LogoUrl = "/uploads/C1/logo/logo_1.png", SchoolStatusId = 1 };
            var repo = Fake.Of<ISchoolRegistrationRepository>(new()
            {
                ["GetSchoolByIdAsync"] = school,
                ["GetStatusIdByNameAsync"] = (Func<object?[], object?>)(a => (string)a[0]! == "Active" ? (int?)1 : (int?)2),
                ["GetDuplicateFieldsAsync"] = new List<string>(),
            });
            var svc = new SchoolRegistrationService(repo, Fake.Of<IFileStorageService>(), Fake.Of<IEmailService>(), new ConfigurationBuilder().Build(), new PartnerSchoolCache(cache), NullLogger<SchoolRegistrationService>.Instance);
            return (svc, cache, school);
        }

        private static bool Cached(IMemoryCache c) => c.TryGetValue(PartnerSchoolCache.MapCacheKey, out _);

        [Fact]
        public async Task Deactivating_And_Activating_ASchool_ClearsTheMapCache()
        {
            var (svc, cache, school) = RegistrationService();
            Assert.True(Cached(cache));
            Assert.Equal(200, (await svc.ToggleSchoolStatusAsync("SCH1")).StatusCode);   // Active -> Inactive
            Assert.Equal(2, school.SchoolStatusId);
            Assert.False(Cached(cache));

            cache.Set(PartnerSchoolCache.MapCacheKey, new List<SchoolMapPointDto>());
            Assert.Equal(200, (await svc.ToggleSchoolStatusAsync("SCH1")).StatusCode);   // Inactive -> Active
            Assert.Equal(1, school.SchoolStatusId);
            Assert.False(Cached(cache));
        }

        [Fact]
        public async Task UpdatingASchool_ClearsTheMapCache()
        {
            var (svc, cache, _) = RegistrationService();
            var r = await svc.UpdateSchoolAsync("SCH1", new UpdateSchoolRequest { SchoolName = "Renamed School", Contacts = new() });
            Assert.True(r.Status, r.Message);
            Assert.False(Cached(cache));
        }

        [Fact]
        public async Task RemovingTheLogo_ClearsTheMapCache_ButANoOpDoesNot()
        {
            var (svc, cache, school) = RegistrationService();
            await svc.RemoveLogoAsync("SCH1");   // (the file delete afterwards is a void call the test double cannot answer; the DB change and the cache clear come first)
            Assert.Null(school.LogoUrl);
            Assert.False(Cached(cache));

            cache.Set(PartnerSchoolCache.MapCacheKey, new List<SchoolMapPointDto>());
            await svc.RemoveLogoAsync("SCH1");   // already no logo: nothing changed
            Assert.True(Cached(cache));
        }

        // ------------------------------------------------------------ the real query (scratch PostgreSQL only; see DbFact)
        // The template needs tb_schools (with show_on_website) and lut_status: see Docs/smss-partner-schools.sql.
        private static void Seed(TaxDb db, string id, int? status, bool show, decimal? lat, decimal? lng)
        {
            string N(object? v) => v == null ? "null" : Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture)!;
            db.Exec("insert into tb_schools (school_id, school_code, school_name, school_status_id, show_on_website, latitude, longitude) " +
                    $"values ('{id}', 'C{id}', 'School {id}', {N(status)}, {(show ? "true" : "false")}, {N(lat)}, {N(lng)})");
        }

        private static (int Active, int Inactive) Statuses(TaxDb db)
        {
            db.Exec("insert into lut_status (sname, stype) select 'Active', 'general status' where not exists (select 1 from lut_status where sname='Active' and stype='general status')");
            db.Exec("insert into lut_status (sname, stype) select 'Inactive', 'general status' where not exists (select 1 from lut_status where sname='Inactive' and stype='general status')");
            return (db.Scalar<int>("select sid from lut_status where sname='Active' and stype='general status'"), db.Scalar<int>("select sid from lut_status where sname='Inactive' and stype='general status'"));
        }

        [DbFact]
        public async Task Query_ReturnsOnlyActiveOptedInSchoolsWithBothCoordinates()
        {
            using var db = new TaxDb();
            var (active, inactive) = Statuses(db);
            db.Exec("update tb_schools set show_on_website = false");   // a full template already holds schools (with dependants): switch them off instead of deleting
            Seed(db, "S1", active, true, 30.5m, 78.5m);
            Seed(db, "S2", active, false, 11m, 77m);
            Seed(db, "S3", inactive, true, 12m, 77m);
            Seed(db, "S4", null, true, 13m, 77m);
            Seed(db, "S5", active, true, null, null);

            var rows = await new PartnerSchoolRepository(db.Ctx()).GetMapPointsAsync("Active", "general status", 1000, default);
            Assert.Equal(30.5m, Assert.Single(rows).Latitude);
        }

        [DbFact]
        public async Task Query_ExcludesThePlatformSchool_ByItsSuperAdminLogin_NotByItsId()
        {
            using var db = new TaxDb();
            var (active, _) = Statuses(db);
            db.Exec("update tb_schools set show_on_website = false");
            db.Exec("insert into lut_roles (role_id, role_code, role_name) overriding system value values (1, 'SUPER_ADMIN', 'Super Admin'), (2, 'SCHOOL_ADMIN', 'School Admin') on conflict do nothing");
            Seed(db, "PLATFORM1", active, true, 11m, 77m);   // no id is hard-coded anywhere: it is found through its Super Admin login
            Seed(db, "REAL1", active, true, 30.5m, 78.5m);
            db.Exec("insert into tb_users (school_id, org_user_id, user_type, status_id) values ('PLATFORM1', 'SUAD001', 'Super Admin', " + active + "), ('REAL1', 'REAL1', 'School', " + active + ")");
            db.Exec("insert into tb_user_roles (user_id, role_id) select user_id, case when school_id = 'PLATFORM1' then 1 else 2 end from tb_users where school_id in ('PLATFORM1', 'REAL1')");

            var repo = new PartnerSchoolRepository(db.Ctx());
            var rows = await repo.GetMapPointsAsync("Active", "general status", 1000, default);
            Assert.Equal(30.5m, Assert.Single(rows).Latitude);
            Assert.True(await repo.IsPlatformSchoolAsync("PLATFORM1", default));
            Assert.False(await repo.IsPlatformSchoolAsync("REAL1", default));
            Assert.False(await repo.IsPlatformSchoolAsync("NOPE", default));
        }

        [DbFact]
        public async Task Query_RespectsTheCap_AndSwitchingTheFlagChangesTheAnswer()
        {
            using var db = new TaxDb();
            var (active, _) = Statuses(db);
            db.Exec("update tb_schools set show_on_website = false");
            for (var i = 1; i <= 5; i++) Seed(db, $"S{i}", active, true, 10m + i, 77m);

            var repo = () => new PartnerSchoolRepository(db.Ctx());
            Assert.Equal(3, (await repo().GetMapPointsAsync("Active", "general status", 3, default)).Count);

            Assert.True(await repo().SetShowOnWebsiteAsync("S1", false, DateTime.UtcNow, default));
            var rows = await repo().GetMapPointsAsync("Active", "general status", 1000, default);
            Assert.Equal(4, rows.Count);
            Assert.DoesNotContain(rows, r => r.Latitude == 11m);
            Assert.False(await repo().SetShowOnWebsiteAsync("NOPE", true, DateTime.UtcNow, default));
        }
    }
}
