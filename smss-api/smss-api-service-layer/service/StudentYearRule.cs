using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// ONE rule for every student and guardian screen: the school's current year when the student is enrolled in it, otherwise the latest year they are enrolled in
    /// (shown with its name and a banner). The current year comes first so a student promoted ahead keeps seeing the year they are still attending.
    /// </summary>
    public static class StudentYearRule
    {
        public static StudentEnrollmentRow? Pick(IEnumerable<StudentEnrollmentRow> enrollments) =>
            enrollments.OrderByDescending(e => e.AcademicYearIsCurrent).ThenByDescending(e => e.AcademicYearStart).ThenByDescending(e => e.EnrollmentId).FirstOrDefault();

        public static StudentYear Describe(IEnumerable<StudentEnrollmentRow> enrollments, string? currentYearName)
        {
            var e = Pick(enrollments);
            if (e == null) return new StudentYear { CurrentYearName = currentYearName, Message = "Not enrolled in a class yet." };
            return new StudentYear
            {
                AcademicYearId = e.AcademicYearId, AcademicYearName = e.AcademicYearName, CurrentYearName = currentYearName, IsCurrent = e.AcademicYearIsCurrent,
                Message = e.AcademicYearIsCurrent ? null
                    : currentYearName == null ? $"No current academic year is set; showing {e.AcademicYearName}."
                    : $"Not enrolled in {currentYearName} yet; showing {e.AcademicYearName}.",
                StartDate = e.AcademicYearStart, EndDate = e.AcademicYearEnd, ClassSectionId = e.ClassSectionId,
            };
        }
    }
}
