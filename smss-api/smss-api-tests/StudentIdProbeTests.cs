using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Attendance and student-leave calls must not say whether an id exists: a real student (or leave request) the caller may not touch gets exactly the
    /// same status code and message as a made-up one. The class teacher of the student's section and a School Admin keep working.
    /// </summary>
    public class StudentIdProbeTests
    {
        private const string A = TaxDb.SchoolA, Student = "GHS001ST001", MadeUp = "GHS001ST999999";
        private const long NoRequest = 999_999_999;

        private sealed record Setup(AttendanceService Attendance, StudentLeaveService Leave, long Teacher, long OtherTeacher, long StudentUser, long LeaveTypeId);

        private static Setup Arrange(TaxDb db)
        {
            var teachers = new ClassTeacherService(new ClassTeacherRepository(db.Ctx()), NullLogger<ClassTeacherService>.Instance);
            var attendance = new AttendanceService(new AttendanceRepository(db.Ctx()), teachers, NullLogger<AttendanceService>.Instance);
            var leave = new StudentLeaveService(new LeaveRepository(db.Ctx()), teachers, NullLogger<StudentLeaveService>.Instance);

            // the student is in the class teacher's section today
            var emp = db.Scalar<string>($@"select a.employee_id from tb_class_teacher_assignments a join tb_student_enrollments e on e.school_id=a.school_id and e.academic_year_id=a.academic_year_id and e.class_section_id=a.section_id
                where a.school_id='{A}' and e.student_id='{Student}' and a.status_id=(select sid from lut_status where sname='Active' and stype='general status') limit 1");
            var teacher = db.Scalar<long>($"select user_id from tb_users where school_id='{A}' and org_user_id='{emp}'");
            var other = db.Scalar<long>($@"select u.user_id from tb_users u where u.school_id='{A}' and u.org_user_id like 'GHS001EM%' and u.org_user_id <> '{emp}'
                and not exists (select 1 from tb_class_teacher_assignments a join tb_student_enrollments e on e.school_id=a.school_id and e.academic_year_id=a.academic_year_id and e.class_section_id=a.section_id
                                where a.employee_id=u.org_user_id and e.student_id='{Student}') order by u.user_id limit 1");
            var studentUser = db.Scalar<long>($"select user_id from tb_users where school_id='{A}' and org_user_id='{Student}'");
            var type = db.Scalar<long>("select min(leave_type_id) from lut_leave_type where applies_to_student and is_active");
            return new Setup(attendance, leave, teacher, other, studentUser, type);
        }

        private static ApplyStudentLeaveRequest Apply(string studentId, long type) =>
            new() { StudentId = studentId, LeaveTypeId = type, FromDate = SchoolClock.Today(), ToDate = SchoolClock.Today(), Reason = "Family function" };

        private static (int, string?, bool) Answer<T>(ApiResponse<T> r) => (r.StatusCode, r.Message, r.Data is null);

        [DbFact]
        public async Task Attendance_history_answers_a_forbidden_student_like_a_made_up_one()
        {
            using var db = new TaxDb();
            var s = Arrange(db);
            var today = SchoolClock.Today();
            foreach (var caller in new[] { s.OtherTeacher, s.StudentUser })
            {
                var real = await s.Attendance.GetStudentAsync(A, caller, false, Student, today, today, default);
                var fake = await s.Attendance.GetStudentAsync(A, caller, false, MadeUp, today, today, default);
                Assert.Equal(Answer(fake), Answer(real));
                Assert.Equal(404, real.StatusCode);
            }
            Assert.Equal(200, (await s.Attendance.GetStudentAsync(A, s.Teacher, false, Student, today, today, default)).StatusCode);
            Assert.Equal(200, (await s.Attendance.GetStudentAsync(A, s.OtherTeacher, true, Student, today, today, default)).StatusCode);   // as a School Admin
        }

        [DbFact]
        public async Task Recording_leave_answers_a_forbidden_student_like_a_made_up_one_and_stores_nothing()
        {
            using var db = new TaxDb();
            var s = Arrange(db);
            long Count() => db.Scalar<long>("select count(*) from tb_student_leave_requests");
            var before = Count();
            foreach (var caller in new[] { s.OtherTeacher, s.StudentUser })
            {
                var real = await s.Leave.ApplyAsync(A, caller, false, Apply(Student, s.LeaveTypeId), default);
                var fake = await s.Leave.ApplyAsync(A, caller, false, Apply(MadeUp, s.LeaveTypeId), default);
                Assert.Equal(Answer(fake), Answer(real));
                Assert.Equal(400, real.StatusCode);
                // a bad leave type must not tell them apart either
                Assert.Equal(Answer(await s.Leave.ApplyAsync(A, caller, false, Apply(MadeUp, NoRequest), default)),
                             Answer(await s.Leave.ApplyAsync(A, caller, false, Apply(Student, NoRequest), default)));
            }
            Assert.Equal(before, Count());
            var own = await s.Leave.ApplyAsync(A, s.Teacher, false, Apply(Student, s.LeaveTypeId), default);
            Assert.Equal(201, own.StatusCode);
        }

        [DbFact]
        public async Task Deciding_and_cancelling_answer_a_forbidden_request_like_a_made_up_one_and_change_nothing()
        {
            using var db = new TaxDb();
            var s = Arrange(db);
            var created = await s.Leave.ApplyAsync(A, s.Teacher, false, Apply(Student, s.LeaveTypeId), default);
            Assert.True(created.Status, created.Message);
            var id = created.Data!.LeaveRequestId;
            var approve = new DecideLeaveRequest { Decision = "Approve" };

            foreach (var caller in new[] { s.OtherTeacher, s.StudentUser })
            {
                var decide = await s.Leave.DecideAsync(A, caller, false, id, approve, default);
                Assert.Equal(Answer(await s.Leave.DecideAsync(A, caller, false, NoRequest, approve, default)), Answer(decide));
                Assert.Equal(404, decide.StatusCode);
                var cancel = await s.Leave.CancelAsync(A, caller, false, id, default);
                Assert.Equal(Answer(await s.Leave.CancelAsync(A, caller, false, NoRequest, default)), Answer(cancel));
                Assert.Equal(404, cancel.StatusCode);
            }
            Assert.Equal("Pending", db.Scalar<string>($"select status from tb_student_leave_requests where leave_request_id={id}"), ignoreCase: true);
            Assert.Equal(200, (await s.Leave.DecideAsync(A, s.Teacher, false, id, approve, default)).StatusCode);
        }

        [DbFact]
        public async Task A_student_cancelling_someone_elses_request_gets_the_made_up_id_answer()
        {
            using var db = new TaxDb();
            var s = Arrange(db);
            var created = await s.Leave.ApplyAsync(A, s.Teacher, false, Apply(Student, s.LeaveTypeId), default);
            var someoneElse = db.Scalar<long>($@"select u.user_id from tb_users u join tb_students st on st.school_id=u.school_id and st.student_id=u.org_user_id
                where u.school_id='{A}' and st.student_id<>'{Student}' order by u.user_id limit 1");
            var real = await s.Leave.CancelMyAsync(A, someoneElse, created.Data!.LeaveRequestId, default);
            Assert.Equal(Answer(await s.Leave.CancelMyAsync(A, someoneElse, NoRequest, default)), Answer(real));
            Assert.Equal(404, real.StatusCode);
        }
    }
}
