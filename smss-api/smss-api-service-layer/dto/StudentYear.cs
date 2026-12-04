using System.Text.Json.Serialization;

namespace smss_api_service_layer.dto
{
    /// <summary>The year a student's screens show, and the banner to show with it when that is not the school's current year.</summary>
    public class StudentYear
    {
        public long? AcademicYearId { get; init; }
        public string? AcademicYearName { get; init; }
        public string? CurrentYearName { get; init; }
        /// <summary>True when the student is enrolled in the school's current year: only then do the current-year screens (timetable, homework, bus) show anything.</summary>
        public bool IsCurrent { get; init; }
        /// <summary>Null when IsCurrent.</summary>
        public string? Message { get; init; }

        [JsonIgnore] public DateOnly? StartDate { get; init; }
        [JsonIgnore] public DateOnly? EndDate { get; init; }
        [JsonIgnore] public long? ClassSectionId { get; init; }
    }
}
