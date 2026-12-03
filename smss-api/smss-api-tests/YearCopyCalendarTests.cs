using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The HOLIDAYS_EVENTS part of the year copy: dates move by whole years and are listed in the preview, deleted source events are not copied, nothing in the target is overwritten,
    /// an event that does not fit the target year is left out, and a second run creates nothing. [DbFact]: needs SMSS_TEST_PG and the template.
    /// </summary>
    public class YearCopyCalendarTests
    {
        private const string Active = "(select sid from lut_status where sname='Active' and stype='general status')";
        private const string Inactive = "(select sid from lut_status where sname='Inactive' and stype='general status')";

        private static YearCopyService Copy(TaxDb db)
        {
            var ctx = db.Ctx();
            return new(new YearCopyRepository(ctx), new ReportSetupRepository(ctx), NullLogger<YearCopyService>.Instance);
        }
        private static YearCopyRequest Req(bool confirm = true) => new() { Parts = new() { "HOLIDAYS_EVENTS" }, Confirm = confirm };

        private static (long Y1, long Y2) Build(TaxDb db, string id)
        {
            db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{id}', '{id}-C', 'Calendar copy {id}', {Active})");
            // the target is a SHORT year (to 31 December), so an event of next spring does not fit it
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{id}', '2026-27', '2026-04-01', '2027-03-31', true, {Active}), ('{id}', '2027', '2027-04-01', '2027-12-31', false, {Active})");
            var y1 = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}' and year_name='2026-27'");
            var y2 = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}' and year_name='2027'");
            void Event(string title, string start, string end, string status, string times = "true, null, null") => db.Exec(
                $@"insert into tb_school_events (school_id, academic_year_id, event_title, start_date, end_date, is_all_day, start_time, end_time, event_category_id, created_by, status_id)
                   values ('{id}', {y1}, '{title}', '{start}', '{end}', {times}, (select event_category_id from lut_event_category where category_code='HOLIDAY'), {TaxDb.UserA}, {status})");
            Event("Independence Day", "2026-08-15", "2026-08-15", Active);
            Event("Autumn break", "2026-10-10", "2026-10-18", Active);
            Event("Parents meet", "2026-07-04", "2026-07-04", Active, "false, '10:00', '12:00'");
            Event("Republic Day", "2027-01-26", "2027-01-26", Active);     // moves to 2028: outside the short target year
            Event("Cancelled fair", "2026-09-01", "2026-09-01", Inactive);
            return (y1, y2);
        }

        private static string Print(TaxDb db, long year) => db.Scalar<string>($"select coalesce(md5(string_agg(e::text, ',' order by e::text)), 'none') from tb_school_events e where academic_year_id={year}");

        [DbFact]
        public async Task Preview_lists_the_new_dates_and_writes_nothing_then_a_second_run_creates_nothing()
        {
            using var db = new TaxDb();
            var (y1, y2) = Build(db, "ZZCAL00001");
            var source = Print(db, y1);

            var preview = await Copy(db).PreviewAsync("ZZCAL00001", y2, y1, Req(false), default);
            Assert.True(preview.Status, preview.Message);
            var p = preview.Data!.Parts.Single();
            Assert.Equal(3, p.Created);
            Assert.Contains("Independence Day (Holiday): 15 Aug 2026 -> 15 Aug 2027", p.Samples);
            Assert.Contains("Autumn break (Holiday): 10 Oct 2026 -> 10 Oct 2027 to 18 Oct 2027", p.Samples);
            Assert.Contains(p.Skipped, s => s.Reason == "The shifted date falls outside the target year" && s.Examples.Contains("Republic Day"));
            Assert.Equal("none", Print(db, y2));
            Assert.Equal(400, (await Copy(db).ApplyAsync("ZZCAL00001", TaxDb.UserA, y2, y1, Req(false), default)).StatusCode);

            var run = await Copy(db).ApplyAsync("ZZCAL00001", TaxDb.UserA, y2, y1, Req(), default);
            Assert.True(run.Status, run.Message);
            Assert.Equal(3, run.Data!.Parts.Single().Created);
            Assert.Equal(1, db.Scalar<int>($"select count(*) from tb_school_events where academic_year_id={y2} and event_title='Parents meet' and start_date='2027-07-04' and start_time='10:00' and end_time='12:00' and not is_all_day"));
            Assert.Equal(0, db.Scalar<int>($"select count(*) from tb_school_events where academic_year_id={y2} and event_title='Cancelled fair'"));
            Assert.Equal(source, Print(db, y1));

            // the school edits one copy and deletes another: a second run neither changes the first nor brings the second back
            db.Exec($"update tb_school_events set description='moved' where academic_year_id={y2} and event_title='Independence Day'");
            db.Exec($"update tb_school_events set status_id={Inactive} where academic_year_id={y2} and event_title='Autumn break'");
            var after = Print(db, y2);
            var again = await Copy(db).ApplyAsync("ZZCAL00001", TaxDb.UserA, y2, y1, Req(), default);
            Assert.True(again.Status, again.Message);
            Assert.Equal(0, again.Data!.Parts.Single().Created);
            Assert.Equal(3, again.Data.Parts.Single().SkippedExisting);
            Assert.Equal(after, Print(db, y2));
        }
    }
}
