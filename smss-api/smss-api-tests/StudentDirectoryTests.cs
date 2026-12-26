using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.entity;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The read-only student directory (Admission Staff) and the Admission dashboard's missing-documents figure.
    /// The database tests seed their own two schools, so they need only the schema in the template, not demo data.
    /// </summary>
    public class StudentDirectoryTests
    {
        private static StudentDirectoryController Controller(string role) =>
            Fake.WithUser(new StudentDirectoryController(Fake.Of<IStudentDirectoryService>(new()
            {
                ["ListAsync"] = Fake.Ok(new StudentDirectoryPageDto()),
                ["GetAsync"] = Fake.Ok(new StudentDirectoryProfileDto()),
            })), Fake.User("S1", 1, role));

        [Theory]
        [InlineData("Super Admin")]
        [InlineData("School Admin")]
        [InlineData("Principal")]
        [InlineData("Teacher")]
        [InlineData("Accountant")]
        [InlineData("Admission Staff")]
        [InlineData("Student")]
        [InlineData("Guardian")]
        public async Task Only_Admission_Staff_can_use_the_directory(string role)
        {
            var expected = role == "Admission Staff" ? 200 : 403;
            Assert.Equal(expected, Fake.Code(await Controller(role).List(null, null, null, 1, 25, default)));
            Assert.Equal(expected, Fake.Code(await Controller(role).Get("X1", default)));
        }

        private static string[] Names(object o) => JsonDocument.Parse(JsonSerializer.Serialize(o, o.GetType(), new JsonSerializerOptions(JsonSerializerDefaults.Web)))
            .RootElement.EnumerateObject().Select(p => p.Name).OrderBy(n => n, StringComparer.Ordinal).ToArray();

        private static string[] Sorted(params string[] names) => names.OrderBy(n => n, StringComparer.Ordinal).ToArray();

        [Fact]
        public void The_directory_sends_exactly_these_fields_and_no_others()
        {
            var row = new[] { "studentId", "admissionNumber", "fullName", "dateOfBirth", "primaryGuardianName", "rollNumber", "className", "sectionName", "academicYearName" };
            Assert.Equal(Sorted(row), Names(new StudentDirectoryRowDto()));
            Assert.Equal(Sorted(row.Concat(new[] { "admissionDate", "statusName" }).ToArray()), Names(new StudentDirectoryProfileDto()));
            Assert.Equal(Sorted("total", "page", "pageSize", "students"), Names(new StudentDirectoryPageDto()));
        }

        // ------------------------------------------------------------------------------------------------ database
        private sealed record World(string School, long Year, long OldYear, long Class, long Section, long OtherSection, int Active, int Inactive, long AdmissionType, string Code);

        private static int Status(TaxDb db, string name, string type)
        {
            using var c = db.Ctx();
            var row = c.LutStatus.FirstOrDefault(s => s.Sname == name && s.Stype == type);
            if (row == null) { row = new LutStatus { Sname = name, Stype = type, IsActive = true }; c.LutStatus.Add(row); c.SaveChanges(); }
            return row.Sid;
        }

        private static T Add<T>(TaxDb db, T row) where T : class
        {
            using var c = db.Ctx();
            c.Add(row);
            c.SaveChanges();
            return row;
        }

        private static World Seed(TaxDb db, string code)
        {
            var now = DateTime.UtcNow;
            var active = Status(db, "Active", "general status");
            var inactive = Status(db, "Inactive", "general status");
            Status(db, "APPLICATION_SUBMITTED", "ADMISSION_STATUS");
            Status(db, "ADMITTED", "ADMISSION_STATUS");
            var school = $"DIR{code}";
            Add(db, new TbSchools { SchoolId = school, SchoolCode = school, SchoolName = $"Directory {code}", SchoolShortCode = code, SchoolStatusId = active, CreatedAt = now, UpdatedAt = now });
            var today = DateOnly.FromDateTime(now);
            var year = Add(db, new TbAcademicYears { SchoolId = school, YearName = $"Current {code}", StartDate = today.AddMonths(-3), EndDate = today.AddMonths(8), IsCurrent = true, StatusId = active, CreatedAt = now, UpdatedAt = now }).AcademicYearId;
            var old = Add(db, new TbAcademicYears { SchoolId = school, YearName = $"Old {code}", StartDate = today.AddMonths(-20), EndDate = today.AddMonths(-9), IsCurrent = false, StatusId = active, CreatedAt = now, UpdatedAt = now }).AcademicYearId;
            var cls = Add(db, new TbClasses { SchoolId = school, ClassName = "Class 1", SequenceOrder = 1, StatusId = active, CreatedAt = now, UpdatedAt = now }).ClassId;
            var a = Add(db, new TbSections { SchoolId = school, ClassId = cls, SectionName = "A", StatusId = active, CreatedAt = now, UpdatedAt = now }).SectionId;
            var b = Add(db, new TbSections { SchoolId = school, ClassId = cls, SectionName = "B", StatusId = active, CreatedAt = now, UpdatedAt = now }).SectionId;
            Add(db, new TbAcademicYearClass { SchoolId = school, AcademicYearId = year, ClassId = cls, StatusId = active, CreatedAt = now, UpdatedAt = now });
            Add(db, new TbAcademicYearClass { SchoolId = school, AcademicYearId = old, ClassId = cls, StatusId = active, CreatedAt = now, UpdatedAt = now });
            Add(db, new TbAcademicYearSection { SchoolId = school, AcademicYearId = old, ClassId = cls, SectionId = a, StatusId = active, CreatedAt = now, UpdatedAt = now });   // the database refuses an enrolment in a section the year doesn't offer
            foreach (var s in new[] { a, b })
                Add(db, new TbAcademicYearSection { SchoolId = school, AcademicYearId = year, ClassId = cls, SectionId = s, StatusId = active, CreatedAt = now, UpdatedAt = now });
            long type;
            using (var c = db.Ctx())
                type = c.LutAdmissionTypes.Where(t => t.TypeCode == "DIRTEST").Select(t => (long?)t.AdmissionTypeId).FirstOrDefault()
                    ?? Add(db, new LutAdmissionType { TypeCode = "DIRTEST", TypeName = "Directory test", IsActive = true, CreatedAt = now, UpdatedAt = now }).AdmissionTypeId;
            return new World(school, year, old, cls, a, b, active, inactive, type, code);
        }

        private static string Student(TaxDb db, World w, string first, string? studentStatus = null, string? enrolmentStatus = null, string? outcome = null, long? year = null, long? section = null)
        {
            var now = DateTime.UtcNow;
            var id = $"{w.Code}{first}";
            Add(db, new TbStudent
            {
                StudentId = id, SchoolId = w.School, AdmissionNumber = $"N-{id}", FirstName = first, LastName = "Kumar", DateOfBirth = new DateTime(2018, 3, 3), AdmissionDate = now.Date,
                AdmissionTypeId = w.AdmissionType, StatusId = studentStatus == "Inactive" ? w.Inactive : w.Active, CreatedAt = now, UpdatedAt = now,
            });
            Add(db, new TbStudentEnrollment
            {
                SchoolId = w.School, StudentId = id, AcademicYearId = year ?? w.Year, ClassSectionId = section ?? w.Section, EnrollmentDate = now.Date, AdmissionTypeId = w.AdmissionType,
                StatusId = enrolmentStatus == "Inactive" ? w.Inactive : w.Active, Outcome = outcome, OutcomeAt = outcome == null ? null : now, CreatedAt = now, UpdatedAt = now,
            });
            return id;
        }

        private static StudentDirectoryService Directory(TaxDb db) => new(new StudentDirectoryRepository(db.Ctx()), NullLogger<StudentDirectoryService>.Instance);

        [DbFact]
        public async Task Only_currently_enrolled_students_of_the_own_school_are_listed_and_opened()
        {
            using var db = new TaxDb();
            var w = Seed(db, "DA");
            var other = Seed(db, "DB");

            var here = Student(db, w, "Asha");
            var inB = Student(db, w, "Bala", section: w.OtherSection);
            var hidden = new[]
            {
                Student(db, w, "Left", outcome: "LEFT"),
                Student(db, w, "Transferred", outcome: "TRANSFERRED_OUT"),
                Student(db, w, "Passed", outcome: "PASSED_OUT"),
                Student(db, w, "Inactive", studentStatus: "Inactive"),
                Student(db, w, "Unenrolled", enrolmentStatus: "Inactive"),
                Student(db, w, "Earlier", year: w.OldYear),
            };
            var foreign = Student(db, other, "Asha");

            var guardian = Add(db, new TbGuardian { SchoolId = w.School, FirstName = "Meena", LastName = "Kumar", Relationship = "MOTHER", MobileNumber = "9876543210", StatusId = w.Active, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
            Add(db, new TbStudentGuardian { StudentId = here, GuardianId = guardian.GuardianId, Relationship = "MOTHER", IsPrimary = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });

            var all = (await Directory(db).ListAsync(w.School, null, null, null, 1, 25, default)).Data!;
            Assert.Equal(2, all.Total);
            Assert.Equal(new[] { here, inB }, all.Students.Select(s => s.StudentId));
            var first = all.Students[0];
            Assert.Equal("Asha Kumar", first.FullName);
            Assert.Equal(new DateOnly(2018, 3, 3), first.DateOfBirth);
            Assert.Equal("Meena Kumar", first.PrimaryGuardianName);
            Assert.Equal(("Class 1", "A", $"Current {w.Code}"), (first.ClassName, first.SectionName, first.AcademicYearName));
            Assert.Null(all.Students[1].PrimaryGuardianName);

            // filters, search (literal % and _) and paging
            Assert.Equal(inB, (await Directory(db).ListAsync(w.School, null, w.OtherSection, null, 1, 25, default)).Data!.Students.Single().StudentId);
            Assert.Equal(2, (await Directory(db).ListAsync(w.School, w.Class, null, null, 1, 25, default)).Data!.Total);
            Assert.Equal(here, (await Directory(db).ListAsync(w.School, null, null, "asha kum", 1, 25, default)).Data!.Students.Single().StudentId);
            Assert.Equal(here, (await Directory(db).ListAsync(w.School, null, null, $"N-{here}", 1, 25, default)).Data!.Students.Single().StudentId);
            Assert.Equal(0, (await Directory(db).ListAsync(w.School, null, null, "%", 1, 25, default)).Data!.Total);
            var second = (await Directory(db).ListAsync(w.School, null, null, null, 2, 1, default)).Data!;
            Assert.Equal((2, inB), (second.Total, second.Students.Single().StudentId));

            // another school's class or section finds nothing
            Assert.Equal(0, (await Directory(db).ListAsync(w.School, other.Class, null, null, 1, 25, default)).Data!.Total);
            Assert.Equal(0, (await Directory(db).ListAsync(w.School, null, other.Section, null, 1, 25, default)).Data!.Total);

            var profile = await Directory(db).GetAsync(w.School, here, default);
            Assert.True(profile.Status, profile.Message);
            Assert.Equal(("Active", "Meena Kumar"), (profile.Data!.StatusName, profile.Data.PrimaryGuardianName));
            foreach (var id in hidden.Append(foreign).Append("NOBODY"))
                Assert.Equal(404, (await Directory(db).GetAsync(w.School, id, default)).StatusCode);
        }

        [DbFact]
        public async Task A_confirmed_student_missing_a_required_document_is_counted_and_the_dashboard_matches_the_pending_page()
        {
            using var db = new TaxDb();
            var w = Seed(db, "DC");
            var now = DateTime.UtcNow;
            Add(db, new TbDocumentType { SchoolId = w.School, DocumentName = "Birth Certificate", DocumentCode = "BIRTH", AppliesTo = "STUDENT", IsRequired = true, RequiredFrom = now.Date.AddDays(-1), StatusId = w.Active, CreatedAt = now, UpdatedAt = now });

            AdmissionService Admissions() => new(new AdmissionRepository(db.Ctx()), Fake.Of<INotificationService>(), Fake.Of<IStudentFeeBillingService>(), NullLogger<AdmissionService>.Instance);
            var added = await Admissions().SubmitAsync(w.School, new SubmitAdmissionRequestDto
            {
                AcademicYearId = w.Year, AppliedClassId = w.Class, AdmissionTypeId = w.AdmissionType, ApplicantFirstName = "Nita", DateOfBirth = new DateTime(2018, 3, 3),
                GuardianName = "Mother", GuardianRelationship = "MOTHER", GuardianConsent = true, GuardianMobileNumber = "9876543210", GuardianEmail = "g@example.com", GuardianWhatsAppSameAsMobile = true,
            }, default);
            Assert.True(added.Status, added.Message);
            var admin = db.Scalar<long>($"insert into tb_users (school_id, user_type, org_user_id, display_name, password_hash, is_first_login, status_id) values ('{w.School}', 'Employee', '{w.School}ADM', 'Admin', 'x', false, {w.Active}) returning user_id");   // confirmed_by is a real user
            var confirmed = await Admissions().ConfirmAdmissionAsync(w.School, added.Data!.AdmissionId, admin, new ConfirmAdmissionRequestDto { ClassSectionId = w.Section }, default);
            Assert.True(confirmed.Status, confirmed.Message);

            var documents = new StudentDocumentService(new StudentDocumentRepository(db.Ctx()), Fake.Of<IFileStorageService>(), NullLogger<StudentDocumentService>.Instance);
            var page = (await documents.ListPendingAsync(w.School, null, null, null, default)).Data!;
            Assert.Equal(1, page.TotalStudents);

            var dashboard = await new AdmissionDashboardService(Admissions(), new AdmissionDashboardRepository(db.Ctx()), documents, NullLogger<AdmissionDashboardService>.Instance)
                .GetSummaryAsync(w.School, default);
            Assert.True(dashboard.Status, dashboard.Message);
            Assert.Equal(page.TotalStudents, dashboard.Data!.MissingDocumentsCount);
            Assert.Equal(page.Students.Single().StudentId, dashboard.Data.MissingDocuments!.Single().StudentId);
            Assert.Equal(0, dashboard.Data.ApplicationsMissingDocumentsCount);   // the application is confirmed, so it is no longer open
            Assert.Empty(dashboard.Data.PartsUnavailable);
        }
    }
}
