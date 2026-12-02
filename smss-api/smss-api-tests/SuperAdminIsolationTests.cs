using System.Reflection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.@interface;
using smss_api_db_layer.entity;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using smss_api_service_layer.@interface;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Super Admin isolation audit follow-up: the platform school (SUAD0000001) is protected, the roles and statuses the code finds by name keep their names,
    /// the school login is not cascaded, school saves only accept Active lookups, an employee keeps a deactivated gender, and the register response is not cached.
    /// </summary>
    public class SuperAdminIsolationTests
    {
        private const int Active = 1, Inactive = 2, Blocked = 99;

        private static (SchoolRegistrationService Svc, ISchoolRegistrationRepository Repo, Fake.Proxy Calls, TbSchools School, IFileStorageService Storage, Fake.Proxy StorageCalls) Registration(
            bool platform = false, TbUsers? login = null, List<string>? unusable = null, Action<SchoolSelections>? onSelections = null, TbSchools? school = null)
        {
            school ??= new TbSchools { SchoolId = "SCH1", SchoolCode = "C1", SchoolName = "First School", LogoUrl = "/uploads/C1/logo/logo_1.png", SchoolStatusId = Active, SchoolTypeId = 5, SchoolLevelId = 6, BoardTypeId = 7 };
            var repo = Fake.Of<ISchoolRegistrationRepository>(new()
            {
                ["GetSchoolByIdAsync"] = school,
                ["GetStatusIdByNameAsync"] = (Func<object?[], object?>)(a => (string)a[0]! == "Active" ? (int?)Active : (int?)Inactive),
                ["GetDuplicateFieldsAsync"] = new List<string>(),
                ["IsPlatformSchoolAsync"] = platform,
                ["GetUserBySchoolIdAsync"] = login,
                ["FindUnusableSelectionsAsync"] = (Func<object?[], object?>)(a => { onSelections?.Invoke((SchoolSelections)a[0]!); return unusable ?? new List<string>(); }),
            });
            var storage = Fake.Of<IFileStorageService>();
            var svc = new SchoolRegistrationService(repo, storage, Fake.Of<IEmailService>(), new ConfigurationBuilder().Build(), new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);
            return (svc, repo, (Fake.Proxy)(object)repo, school, storage, (Fake.Proxy)(object)storage);
        }

        // A 1x1 PNG: a real image, so the logo upload gets past the signature check and reaches the platform-school guard
        private static Stream Png() => new MemoryStream(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="));

        // ------------------------------------------------------------------------------------------ R1: the platform school
        [Fact]
        public async Task ThePlatformSchool_CannotBeToggledEditedOrGivenALogo_Every_Refusal_Is403_AndNothingIsSaved()
        {
            var actions = new Dictionary<string, Func<SchoolRegistrationService, Task<ApiResponse<object>>>>
            {
                ["toggle"] = s => s.ToggleSchoolStatusAsync("SUAD0000001"),
                ["edit"] = s => s.UpdateSchoolAsync("SUAD0000001", new UpdateSchoolRequest { SchoolName = "Hijacked", Contacts = new() }),
                ["logo upload"] = s => s.UploadLogoAsync("SUAD0000001", Png(), "logo.png", 70, default),
                ["logo remove"] = s => s.RemoveLogoAsync("SUAD0000001"),
            };
            foreach (var (name, act) in actions)
            {
                var (svc, _, calls, school, _, storageCalls) = Registration(platform: true);
                var r = await act(svc);
                Assert.True(r.StatusCode == 403, $"{name}: {r.StatusCode} {r.Message}");
                Assert.False(r.Status);
                Assert.Contains("platform's own school", r.Message);
                Assert.DoesNotContain("SaveChangesAsync", calls.Calls);
                Assert.Empty(storageCalls.Calls);                                    // no file was written or deleted
                Assert.Equal(Active, school.SchoolStatusId);
                Assert.Equal("First School", school.SchoolName);
                Assert.Equal("/uploads/C1/logo/logo_1.png", school.LogoUrl);
            }
        }

        [Fact]
        public async Task AnOrdinarySchool_StillToggles_AndEdits()
        {
            var (svc, _, calls, school, _, _) = Registration();
            Assert.Equal(200, (await svc.ToggleSchoolStatusAsync("SCH1")).StatusCode);
            Assert.Equal(Inactive, school.SchoolStatusId);
            Assert.Equal(200, (await svc.UpdateSchoolAsync("SCH1", new UpdateSchoolRequest { SchoolName = "Renamed", SchoolTypeId = 5, SchoolLevelId = 6, BoardTypeId = 7, Contacts = new() })).StatusCode);
            Assert.Equal("Renamed", school.SchoolName);
            Assert.Contains("SaveChangesAsync", calls.Calls);   // (removing a logo ends in a void file-delete call the test double cannot answer; PartnerSchoolTests covers its DB part)
        }

        [Fact]
        public async Task TheSchoolsOwnLogoRoutes_AreGuardedToo_BecauseTheyShareTheServiceMethod()
        {
            var (svc, _, calls, _, _, _) = Registration(platform: true);
            Assert.Equal(403, (await svc.UploadMyLogoAsync("SUAD0000001", Png(), "logo.png", 70, default)).StatusCode);
            Assert.Equal(403, (await svc.RemoveMyLogoAsync("SUAD0000001")).StatusCode);
            Assert.DoesNotContain("SaveChangesAsync", calls.Calls);
        }

        // ------------------------------------------------------------------------------------------ R5: the school login is not cascaded
        [Fact]
        public async Task Deactivating_ASchool_LeavesItsAdminLoginAlone_TheSchoolStatusAloneGatesSignIn()
        {
            var login = new TbUsers { UserId = 9, SchoolId = "SCH1", OrgUserId = "SCH1", StatusId = Active };
            var (svc, _, _, school, _, _) = Registration(login: login);
            Assert.Equal(200, (await svc.ToggleSchoolStatusAsync("SCH1")).StatusCode);
            Assert.Equal(Inactive, school.SchoolStatusId);
            Assert.Equal(Active, login.StatusId);
        }

        [Fact]
        public async Task Reactivating_ASchool_HealsALoginAnEarlierBuildSetInactive_ButNeverTouchesAnyOtherStatus()
        {
            var healed = new TbUsers { UserId = 9, SchoolId = "SCH1", OrgUserId = "SCH1", StatusId = Inactive };
            var (svc, _, _, school, _, _) = Registration(login: healed, school: new TbSchools { SchoolId = "SCH1", SchoolCode = "C1", SchoolName = "S", SchoolStatusId = Inactive });
            Assert.Equal(200, (await svc.ToggleSchoolStatusAsync("SCH1")).StatusCode);
            Assert.Equal(Active, school.SchoolStatusId);
            Assert.Equal(Active, healed.StatusId);

            var blocked = new TbUsers { UserId = 9, SchoolId = "SCH1", OrgUserId = "SCH1", StatusId = Blocked };
            var (svc2, _, _, school2, _, _) = Registration(login: blocked, school: new TbSchools { SchoolId = "SCH1", SchoolCode = "C1", SchoolName = "S", SchoolStatusId = Inactive });
            Assert.Equal(200, (await svc2.ToggleSchoolStatusAsync("SCH1")).StatusCode);
            Assert.Equal(Active, school2.SchoolStatusId);
            Assert.Equal(Blocked, blocked.StatusId);                                  // a login set aside on purpose stays set aside
        }

        // ------------------------------------------------------------------------------------------ R7: Active lookups only
        [Fact]
        public async Task Update_WithAnInactiveBoardOrContactStatus_Is400_AndNothingIsSaved()
        {
            var (svc, _, calls, school, _, _) = Registration(unusable: new() { "Board", "Contact status" });
            var r = await svc.UpdateSchoolAsync("SCH1", new UpdateSchoolRequest { SchoolName = "X", SchoolTypeId = 5, SchoolLevelId = 6, BoardTypeId = 99, Contacts = new() });
            Assert.Equal(400, r.StatusCode);
            Assert.Contains("Board", r.Message);
            Assert.DoesNotContain("SaveChangesAsync", calls.Calls);
            Assert.Equal("First School", school.SchoolName);
        }

        [Fact]
        public async Task Update_ChecksOnlyWhatChanged_AValueTheSchoolAlreadyHasMayBeInactiveNow()
        {
            SchoolSelections? seen = null;
            var school = new TbSchools { SchoolId = "SCH1", SchoolCode = "C1", SchoolName = "S", SchoolStatusId = Active, SchoolTypeId = 5, SchoolLevelId = 6, BoardTypeId = 7, Contacts = { new TbSchoolContacts { ContactId = 31, StatusId = 1 } } };
            var (svc, _, _, _, _, _) = Registration(onSelections: s => seen = s, school: school);
            var r = await svc.UpdateSchoolAsync("SCH1", new UpdateSchoolRequest
            {
                SchoolName = "S", SchoolTypeId = 5, SchoolLevelId = 8, BoardTypeId = 7,                      // only the level is new
                Contacts = new() { new SchoolContactUpdateRequest { ContactId = 31, ContactType = "Owner", ContactName = "A", StatusId = 1 },   // unchanged status
                                   new SchoolContactUpdateRequest { ContactType = "Principal", ContactName = "B", StatusId = 2 } },                // a new contact
            });
            Assert.Equal(200, r.StatusCode);
            Assert.NotNull(seen);
            Assert.Null(seen!.SchoolTypeId);
            Assert.Equal(8, seen.SchoolLevelId);
            Assert.Null(seen.BoardTypeId);
            Assert.Equal(new[] { 2 }, seen.ContactStatusIds);
        }

        [Fact]
        public async Task Register_WithAnInactiveLookup_Is400_AndNoSchoolIsCreated()
        {
            var (svc, _, calls, _, _, _) = Registration(unusable: new() { "School type" });
            var r = await svc.RegisterSchoolAsync(new CreateSchoolRequest { SchoolCode = "NEWCODE1", SchoolName = "New", SchoolTypeId = 1, Contacts = new() });
            Assert.Equal(400, r.StatusCode);
            Assert.Contains("School type", r.Message);
            Assert.DoesNotContain("AddSchoolWithAdminUserAsync", calls.Calls);
        }

        // ------------------------------------------------------------------------------------------ R8: no-store
        [Fact]
        public async Task TheRegisterResponse_IsNotCached_BecauseItHoldsTheTemporaryPassword()
        {
            var svc = Fake.Of<ISchoolRegistrationService>(new() { ["RegisterSchoolAsync"] = Fake.Ok<object>(new object()) });
            var controller = new SchoolRegistrationController(svc) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
            await controller.RegisterSchool(new CreateSchoolRequest());
            Assert.Equal("private, no-store", controller.Response.Headers["Cache-Control"].ToString());
        }

        // ------------------------------------------------------------------------------------------ R2: roles
        private static (MasterDataService Svc, LutRole Role) Roles(string code, string name)
        {
            var role = new LutRole { RoleId = 4, RoleCode = code, RoleName = name, Description = "old", StatusId = Active };
            var repo = Fake.Of<IMasterDataRepository>(new()
            {
                ["GetRoleByIdAsync"] = role,
                ["RoleExistsAsync"] = false,
                ["UpdateRoleAsync"] = true,
                ["GetStatusIdByNameAsync"] = (Func<object?[], object?>)(a => (string)a[0]! == "Active" ? (int?)Active : (int?)Inactive),
            });
            return (new MasterDataService(repo, NullLogger<MasterDataService>.Instance), role);
        }

        public static IEnumerable<object[]> FixedRoles() => new[]
        {
            new object[] { "SUPER_ADMIN", "Super Admin" }, new object[] { "SCHOOL_ADMIN", "School Admin" }, new object[] { "PRINCIPAL", "Principal" }, new object[] { "TEACHER", "Teacher" },
            new object[] { "ACCOUNTANT", "Accountant" }, new object[] { "STUDENT", "Student" }, new object[] { "GUARDIAN", "Guardian" }, new object[] { "ADMISSION_STAFF", "Admission Staff" },
            new object[] { "DRIVER", "Driver" }, new object[] { "STORE_KEEPER", "Store Keeper" },
        };

        [Theory]
        [MemberData(nameof(FixedRoles))]
        public async Task ARoleTheCodeIsWrittenAround_CannotBeRenamed_ButItsDescriptionCanBeEdited(string code, string name)
        {
            var (svc, role) = Roles(code, name);
            var rename = await svc.UpdateRoleAsync(4, new UpdateRoleRequestDto { RoleName = name + " Renamed", Description = "x" });
            Assert.Equal(403, rename.StatusCode);
            Assert.Equal(name, role.RoleName);
            Assert.Equal("old", role.Description);

            var describe = await svc.UpdateRoleAsync(4, new UpdateRoleRequestDto { RoleName = name, Description = "A new description" });
            Assert.Equal(200, describe.StatusCode);
            Assert.Equal("A new description", role.Description);
        }

        [Fact]
        public async Task ACustomRole_CanStillBeRenamed()
        {
            var (svc, role) = Roles("LIBRARIAN", "Librarian");
            var r = await svc.UpdateRoleAsync(4, new UpdateRoleRequestDto { RoleName = "Head Librarian", Description = null });
            Assert.Equal(200, r.StatusCode);
            Assert.Equal("Head Librarian", role.RoleName);
        }

        [Fact]
        public void TheFixedRoleSet_HasOneCodePerRoleNameTheCodeUses()
        {
            var names = typeof(RoleNames).GetFields(BindingFlags.Public | BindingFlags.Static | BindingFlags.FlattenHierarchy).Where(f => f.IsLiteral).Select(f => (string)f.GetRawConstantValue()!).ToList();
            Assert.Equal(10, names.Count);
            Assert.Equal(names.Count, MasterDataService.FixedRoleCodes.Count);
            // each code is its name upper-cased with underscores: a new RoleNames constant without a code here (or the reverse) fails this
            Assert.All(names, n => Assert.Contains(n.ToUpperInvariant().Replace(' ', '_'), MasterDataService.FixedRoleCodes));
        }

        // ------------------------------------------------------------------------------------------ R3: statuses
        private static (MasterDataService Svc, LutStatus Row) Statuses(string name, string type, bool active = true)
        {
            var row = new LutStatus { Sid = 1, Sname = name, Stype = type, IsActive = active };
            var repo = Fake.Of<IMasterDataRepository>(new() { ["GetStatusByIdAsync"] = row, ["StatusExistsAsync"] = false, ["UpdateStatusAsync"] = true });
            return (new MasterDataService(repo, NullLogger<MasterDataService>.Instance), row);
        }

        [Theory]
        [InlineData("Renamed", "general status")]
        [InlineData("Active", "payment status")]
        [InlineData("active", "general status")]       // even a change of case is a change: the lookups are exact
        public async Task AStatusNameAndType_AreReadOnlyAfterCreate_ADifferentValueIs409AndNothingChanges(string name, string type)
        {
            var (svc, row) = Statuses("Active", "general status");
            var r = await svc.UpdateStatusAsync(1, new UpdateStatusRequestDto { Sname = name, Stype = type });
            Assert.Equal(409, r.StatusCode);
            Assert.Equal("Active", row.Sname);
            Assert.Equal("general status", row.Stype);
        }

        [Fact]
        public async Task AStatusUpdate_WithTheSameValuesOrNone_ChangesNothingAndSucceeds()
        {
            var (svc, row) = Statuses("UNDER_REVIEW", "ADMISSION_STATUS");
            Assert.Equal(200, (await svc.UpdateStatusAsync(1, new UpdateStatusRequestDto { Sname = " UNDER_REVIEW ", Stype = "ADMISSION_STATUS" })).StatusCode);
            Assert.Equal(200, (await svc.UpdateStatusAsync(1, new UpdateStatusRequestDto())).StatusCode);
            Assert.Equal("UNDER_REVIEW", row.Sname);
        }

        [Theory]
        [InlineData("Active")]
        [InlineData("Inactive")]
        public async Task TheTwoGeneralStatusesTheCodeLooksUpByName_CannotBeDeactivated(string name)
        {
            var (svc, row) = Statuses(name, "general status");
            var r = await svc.ToggleStatusStatusAsync(1);
            Assert.Equal(403, r.StatusCode);
            Assert.True(row.IsActive);
        }

        [Fact]
        public async Task AnotherStatus_CanStillBeDeactivatedAndReactivated_EvenOneNamedActiveInAnotherGroup()
        {
            var (svc, row) = Statuses("Active Plan", "school plan status");
            Assert.Equal(200, (await svc.ToggleStatusStatusAsync(1)).StatusCode);
            Assert.False(row.IsActive);
            Assert.Equal(200, (await svc.ToggleStatusStatusAsync(1)).StatusCode);   // and back
            Assert.True(row.IsActive);
        }

        // ------------------------------------------------------------------------------------------ R6: employees keep a deactivated gender / blood group
        private static async Task<(int Code, string Message)?> Validate(IEmployeeRepository repo, EmployeeRequest req, TbEmployee? existing)
        {
            var svc = new EmployeeService(repo, Fake.Of<IFileStorageService>(), Fake.Of<INotificationService>(), NullLogger<EmployeeService>.Instance);
            var m = typeof(EmployeeService).GetMethod("ValidateAsync", BindingFlags.NonPublic | BindingFlags.Instance)!;
            return await (Task<(int, string)?>)m.Invoke(svc, new object?[] { "SCH1", req, 1L, Active, existing, default(CancellationToken) })!;
        }

        private static EmployeeRequest EmpReq(long? gender, long? blood) => new()
        {
            DateOfBirth = new DateOnly(1990, 1, 1), DateOfJoining = new DateOnly(2020, 1, 1), DesignationId = 3, DepartmentId = 4, GenderId = gender, BloodGroupId = blood,
        };

        private static IEmployeeRepository EmpRepo() => Fake.Of<IEmployeeRepository>(new()   // gender 1 and blood group 1 are DEACTIVATED, 2 are active
        {
            ["DesignationUsableAsync"] = true, ["DepartmentUsableAsync"] = true, ["EmploymentStatusUsableAsync"] = true, ["EmailTakenAsync"] = false,
            ["GenderUsableAsync"] = (Func<object?[], object?>)(a => (long)a[0]! == 2L),
            ["BloodGroupUsableAsync"] = (Func<object?[], object?>)(a => (long)a[0]! == 2L),
        });

        [Fact]
        public async Task AnEmployee_KeepsADeactivatedGenderAndBloodGroup_ButCannotChooseOne()
        {
            var existing = new TbEmployee { DesignationId = 3, DepartmentId = 4, GenderId = 1, BloodGroupId = 1 };
            Assert.Null(await Validate(EmpRepo(), EmpReq(1, 1), existing));                        // unchanged: allowed although inactive
            Assert.Null(await Validate(EmpRepo(), EmpReq(2, 2), existing));                        // switching to an Active one: allowed

            var other = new TbEmployee { DesignationId = 3, DepartmentId = 4, GenderId = 2, BloodGroupId = 2 };
            var g = await Validate(EmpRepo(), EmpReq(1, 2), other);                                // newly choosing an inactive gender: refused
            Assert.Equal(400, g!.Value.Code);
            Assert.Contains("gender", g.Value.Message);
            var b = await Validate(EmpRepo(), EmpReq(2, 1), other);
            Assert.Equal(400, b!.Value.Code);
            Assert.Contains("blood group", b.Value.Message);

            var created = await Validate(EmpRepo(), EmpReq(1, null), null);                         // a NEW employee cannot start with an inactive gender
            Assert.Equal(400, created!.Value.Code);
        }

        // ------------------------------------------------------------------------------------------ the repository rules against a real database
        [DbFact]
        public async Task Database_OnlyTheSuperAdminsSchoolIsThePlatformSchool()
        {
            using var db = new TaxDb();
            var repo = new SchoolRegistrationRepository(db.Ctx());
            var platform = db.Scalar<string>("select school_id from tb_users where user_type = 'Super Admin' limit 1");
            Assert.True(await repo.IsPlatformSchoolAsync(platform));
            Assert.False(await repo.IsPlatformSchoolAsync(TaxDb.SchoolA));
            Assert.False(await repo.IsPlatformSchoolAsync("NO_SUCH_SCHOOL"));
        }

        [DbFact]
        public async Task Database_OnlyActiveLookupsAndGeneralStatusesAreAccepted()
        {
            using var db = new TaxDb();
            var repo = new SchoolRegistrationRepository(db.Ctx());
            var type = db.Scalar<long>("select school_type_id from lut_school_type where isactive limit 1");
            var level = db.Scalar<long>("select school_level_id from lut_school_level where isactive limit 1");
            var board = db.Scalar<long>("select board_type_id from lut_board_type where isactive limit 1");
            var general = db.Scalar<int>("select sid from lut_status where stype = 'general status' order by sid limit 1");
            var other = db.Scalar<int>("select sid from lut_status where stype <> 'general status' order by sid limit 1");

            Assert.Empty(await repo.FindUnusableSelectionsAsync(new SchoolSelections(type, level, board, new[] { general })));
            Assert.Empty(await repo.FindUnusableSelectionsAsync(new SchoolSelections(null, null, null, Array.Empty<int>())));

            db.Exec($"update lut_school_type set isactive = false where school_type_id = {type}");
            db.Exec($"update lut_board_type set isactive = false where board_type_id = {board}");
            var bad = await repo.FindUnusableSelectionsAsync(new SchoolSelections(type, level, board, new[] { other }));
            Assert.Equal(new[] { "School type", "Board", "Contact status" }, bad);
            Assert.Equal(new[] { "School type" }, await repo.FindUnusableSelectionsAsync(new SchoolSelections(type, null, null, Array.Empty<int>())));
            Assert.Equal(new[] { "School type" }, await repo.FindUnusableSelectionsAsync(new SchoolSelections(-1, null, null, Array.Empty<int>())));   // an id that does not exist
            Assert.Equal(new[] { "Contact status" }, await repo.FindUnusableSelectionsAsync(new SchoolSelections(null, null, null, new[] { 999999 })));
        }
    }
}
