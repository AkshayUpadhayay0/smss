using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Who may read student records and fee set-up: an explicit allow-list per endpoint, and a Student or Guardian login never reaches another student's data. "Reaches" = the controller let the call
    /// through to the service (same measure as the golden role matrix); the own-record rules inside the services are proven below on the database.
    /// </summary>
    public class StudentReadAccessTests
    {
        private static readonly string[] AllRoles = { "School Admin", "Principal", "Teacher", "Accountant", "Admission Staff", "Store Keeper", "Student", "Guardian", "Driver", "Super Admin", "Custom Role" };
        private const string Records = "School Admin|Principal|Accountant";

        [Theory]
        [InlineData(typeof(StudentController), "GetStudents", Records)]
        [InlineData(typeof(StudentController), "GetStudentProfile", Records)]
        [InlineData(typeof(StudentController), "GetPhoto", Records + "|Teacher|Student")]   // Teacher: own sections, Student: own photo (decided in the service)
        [InlineData(typeof(FeeTypeController), "GetAll", Records)]
        [InlineData(typeof(FeeTypeController), "GetById", Records)]
        [InlineData(typeof(FeeStructureController), "GetAll", Records)]
        [InlineData(typeof(FeeStructureController), "GetById", Records)]
        [InlineData(typeof(StudentFeeController), "Preview", Records + "|Admission Staff")]
        [InlineData(typeof(StudentFeeController), "GetFees", Records)]
        [InlineData(typeof(StudentFeeController), "GetFeeDues", Records)]
        [InlineData(typeof(StudentFeeController), "GetFeeItems", Records + "|Student")]     // Student: own items only (the service)
        public async Task Only_the_listed_roles_get_through(Type controller, string action, string allowed)
        {
            var method = controller.GetMethods().Single(m => m.Name == action);
            var through = new List<string>();
            foreach (var role in AllRoles)
                if (await EndpointRoleMatrixTests.TryAsync(controller, method, role) == "REACHES") through.Add(role);
            Assert.Equal(allowed.Split('|').OrderBy(x => x), through.OrderBy(x => x));
        }

        private const string A = TaxDb.SchoolA, Me = "GHS001ST001";
        private const long MyUser = 179;

        private static string Other(TaxDb db) => db.Scalar<string>($"select student_id from tb_students where school_id='{A}' and student_id<>'{Me}' order by student_id limit 1");

        [DbFact]
        public async Task A_student_gets_their_own_fee_items_and_a_404_for_another_students()
        {
            using var db = new TaxDb();
            var svc = new StudentFeeBillingService(new StudentFeeBillingRepository(db.Ctx()), new StudentFeeRepository(db.Ctx()), NullLogger<StudentFeeBillingService>.Instance);
            Assert.Equal(200, (await svc.GetOwnItemsAsync(A, MyUser, Me, default)).StatusCode);
            var other = await svc.GetOwnItemsAsync(A, MyUser, Other(db), default);
            Assert.Equal(404, other.StatusCode);
            Assert.Null(other.Data);
        }

        [DbFact]
        public async Task A_student_login_cannot_load_another_students_photo()
        {
            using var db = new TaxDb();
            var storage = Fake.Of<IFileStorageService>();
            var svc = new StudentPhotoService(new StudentRepository(db.Ctx()), Fake.Of<IMyStudentsService>(), storage, NullLogger<StudentPhotoService>.Instance);
            var r = await svc.GetAsync(A, MyUser, PhotoViewer.Student, Other(db), default);
            Assert.NotEqual(200, r.StatusCode);
            Assert.Null(r.Content);
            Assert.Empty(Fake.ProxyOf(storage).Calls);
        }

        [DbFact]
        public async Task The_access_helper_never_gives_a_student_or_an_unlinked_guardian_another_student()
        {
            using var db = new TaxDb();
            var ctx = db.Ctx();
            var access = new StudentAccessService(new ParentAccountRepository(ctx), new StudentRepository(ctx), new GuardianRepository(ctx));
            var other = Other(db);
            var asStudent = await access.ResolveAsync(new AccessCaller(A, MyUser, true, false), other, default);
            Assert.Null(asStudent.Access);
            Assert.Equal(404, asStudent.StatusCode);
            var asGuardian = await access.ResolveAsync(new AccessCaller(A, MyUser, false, true, 987654), other, default);
            Assert.Null(asGuardian.Access);
        }
    }
}
