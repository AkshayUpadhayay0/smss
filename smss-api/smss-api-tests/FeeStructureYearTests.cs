using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>Stage 5: a fee structure belongs to one academic year. It can't be created, edited or switched on or off in a closed year, and assignment always reads the structure of the year being enrolled into.</summary>
    public class FeeStructureYearTests
    {
        private static CreateFeeStructureRequest Req() => new() { AcademicYearId = 7, ClassId = 3, StructureName = "Class 3 fees", Details = new() };

        [Fact]
        public async Task CreatingAStructureInAClosedYear_Is409_AndNothingIsWritten()
        {
            var repo = Fake.Of<IFeeStructureRepository>(new() { ["GetAcademicYearNameAsync"] = "2025-26", ["IsYearClosedAsync"] = true, ["GetClassNameAsync"] = "Class 3" });
            var svc = new FeeStructureService(repo, Fake.Of<IStudentFeeBillingService>(), NullLogger<FeeStructureService>.Instance);
            var r = await svc.CreateAsync("SCH1", Req());
            Assert.Equal(409, r.StatusCode);
            Assert.Equal(ClosedYear.Message, r.Message);
            var calls = ((Fake.Proxy)(object)repo).Calls;
            Assert.DoesNotContain("AddAsync", calls);
            Assert.DoesNotContain("SaveChangesAsync", calls);
        }

        [Fact]
        public async Task EditingOrToggling_AStructureOfAClosedYear_Is409_AndNothingIsWritten()
        {
            var entity = new smss_api_db_layer.entity.TbFeeStructures { FeeStructureId = 5, SchoolId = "SCH1", AcademicYearId = 7, StructureName = "Old", IsActive = true };
            var repo = Fake.Of<IFeeStructureRepository>(new() { ["GetByIdAsync"] = entity, ["GetWithDetailsForUpdateAsync"] = entity, ["IsYearClosedAsync"] = true });
            var svc = new FeeStructureService(repo, Fake.Of<IStudentFeeBillingService>(), NullLogger<FeeStructureService>.Instance);

            var edit = await svc.UpdateAsync("SCH1", 5, new UpdateFeeStructureRequest { StructureName = "New", Details = new() });
            var toggle = await svc.ToggleStatusAsync("SCH1", 5);

            Assert.Equal((409, ClosedYear.Message), (edit.StatusCode, edit.Message));
            Assert.Equal((409, ClosedYear.Message), (toggle.StatusCode, toggle.Message));
            Assert.Equal(("Old", true), (entity.StructureName, entity.IsActive));
            var calls = ((Fake.Proxy)(object)repo).Calls;
            Assert.DoesNotContain("SaveChangesAsync", calls);
            Assert.DoesNotContain("RemoveDetails", calls);
        }

        [DbFact]
        public async Task Database_AssignmentFindsTheStructureOfTheYearAskedFor_NeverAnotherYearsOrAnotherSchools()
        {
            using var db = new TaxDb();
            var school = TaxDb.SchoolA;
            var act = "(select sid from lut_status where sname='Active' and stype='general status')";
            var cls = db.Scalar<long>($"select class_id from tb_fee_structures where school_id='{school}' and academic_year_id={TaxDb.YearA} and isactive order by fee_structure_id limit 1");
            var oldId = db.Scalar<long>($"select fee_structure_id from tb_fee_structures where school_id='{school}' and academic_year_id={TaxDb.YearA} and class_id={cls} and isactive");
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{school}', '2031-32', '2031-04-01', '2032-03-31', false, {act}), ('{school}', '2032-33', '2032-04-01', '2033-03-31', false, {act})");
            var next = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{school}' and year_name='2031-32'");
            var empty = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{school}' and year_name='2032-33'");
            db.Exec($"insert into tb_fee_structures (school_id, academic_year_id, class_id, structure_name, isactive) values ('{school}', {next}, {cls}, 'Next year fees', true)");
            var newId = db.Scalar<long>($"select fee_structure_id from tb_fee_structures where school_id='{school}' and academic_year_id={next} and class_id={cls}");

            var repo = new AdmissionRepository(db.Ctx());   // the ONE lookup that admission, direct onboarding use; promotion and import filter by the same school + year + active
            Assert.Equal(oldId, (await repo.FindActiveFeeStructureAsync(school, cls, TaxDb.YearA, default))!.FeeStructureId);
            Assert.Equal(newId, (await repo.FindActiveFeeStructureAsync(school, cls, next, default))!.FeeStructureId);
            Assert.Null(await repo.FindActiveFeeStructureAsync(school, cls, empty, default));                      // a year with no structure gets none (never last year's)
            Assert.Null(await repo.FindActiveFeeStructureAsync(TaxDb.SchoolB, cls, TaxDb.YearA, default));         // another school
            db.Exec($"update tb_fee_structures set isactive=false where fee_structure_id={newId}");
            Assert.Null(await repo.FindActiveFeeStructureAsync(school, cls, next, default));
        }
    }
}
