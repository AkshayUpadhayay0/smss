using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    // ---- periods
    public class PeriodRequest
    {
        /// <summary>PERIOD (default when omitted) or BREAK. Fixed after creation.</summary>
        public string? SlotType { get; set; }
        /// <summary>Required for a PERIOD (1 to 30); ignored for a BREAK.</summary>
        [Range(1, 30, ErrorMessage = "Period number must be between 1 and 30.")] public int? PeriodNumber { get; set; }
        /// <summary>Required for a BREAK ("Lunch"); ignored for a PERIOD.</summary>
        [StringLength(30, ErrorMessage = "The label can be at most 30 characters.")] public string? Label { get; set; }
        [Required(ErrorMessage = "Start time is required.")] public TimeOnly? StartTime { get; set; }
        [Required(ErrorMessage = "End time is required.")] public TimeOnly? EndTime { get; set; }
    }

    public class PeriodDto
    {
        public long PeriodId { get; set; }
        /// <summary>PERIOD or BREAK.</summary>
        public string SlotType { get; set; } = "PERIOD";
        /// <summary>Null for a break.</summary>
        public int? PeriodNumber { get; set; }
        /// <summary>The break's name ("Lunch"); null for a period unless it was given one.</summary>
        public string? Label { get; set; }
        public TimeOnly StartTime { get; set; }
        public TimeOnly EndTime { get; set; }
        public string StatusName { get; set; } = null!;
        /// <summary>How many Active timetable entries use this period (a period in use can't be deactivated).</summary>
        public int ActiveEntryCount { get; set; }
    }

    // ---- timetable
    public class AssignTimetableRequest
    {
        [Required(ErrorMessage = "Academic year is required.")] public long? AcademicYearId { get; set; }
        /// <summary>Optional: the section decides the class. When sent it must be that section's class.</summary>
        public long? ClassId { get; set; }
        [Required(ErrorMessage = "Section is required.")] public long? SectionId { get; set; }
        /// <summary>1 = Monday .. 6 = Saturday. Sunday is never valid.</summary>
        [Required(ErrorMessage = "Day of week is required.")] public int? DayOfWeek { get; set; }
        [Required(ErrorMessage = "Period is required.")] public long? PeriodId { get; set; }
        [Required(ErrorMessage = "Subject is required.")] public long? SubjectId { get; set; }
        [Required(ErrorMessage = "Teacher is required."), StringLength(20)] public string? EmployeeId { get; set; }
        [StringLength(50, ErrorMessage = "The room can be at most 50 characters.")] public string? RoomNo { get; set; }
    }

    public class UnassignTimetableRequest
    {
        [Required(ErrorMessage = "Academic year is required.")] public long? AcademicYearId { get; set; }
        [Required(ErrorMessage = "Section is required.")] public long? SectionId { get; set; }
        [Required(ErrorMessage = "Day of week is required.")] public int? DayOfWeek { get; set; }
        [Required(ErrorMessage = "Period is required.")] public long? PeriodId { get; set; }
    }

    public class TimetableEntryDto
    {
        public long TimetableEntryId { get; set; }
        public long AcademicYearId { get; set; }
        public long ClassId { get; set; }
        public string ClassName { get; set; } = null!;
        public long SectionId { get; set; }
        public string SectionName { get; set; } = null!;
        public int DayOfWeek { get; set; }
        public long PeriodId { get; set; }
        public int PeriodNumber { get; set; }
        public long SubjectId { get; set; }
        public string SubjectName { get; set; } = null!;
        public string? SubjectCode { get; set; }
        public string EmployeeId { get; set; } = null!;
        public string EmployeeName { get; set; } = null!;
        public string? RoomNo { get; set; }
        /// <summary>S6: the slot was copied without a teacher and still needs one (EmployeeId is empty).</summary>
        public bool NeedsTeacher { get; set; }
        /// <summary>S6: the timetable (version) this slot belongs to.</summary>
        public long TimetableId { get; set; }
    }

    public class TimetablePeriodDto
    {
        public long PeriodId { get; set; }
        /// <summary>0 for a break.</summary>
        public int PeriodNumber { get; set; }
        /// <summary>PERIOD or BREAK. A break can never hold a lesson.</summary>
        public string SlotType { get; set; } = "PERIOD";
        public string? Label { get; set; }
        public long ScheduleId { get; set; }
        /// <summary>Shown when the grid mixes more than one schedule.</summary>
        public string? ScheduleName { get; set; }
        /// <summary>The days (1 = Monday .. 6 = Saturday) this slot applies to for the class; a class that follows another schedule on some day has no slot there.</summary>
        public List<int> Days { get; set; } = new() { 1, 2, 3, 4, 5, 6 };
        public TimeOnly StartTime { get; set; }
        public TimeOnly EndTime { get; set; }
    }

    public class TimetableDayDto
    {
        public int DayOfWeek { get; set; }
        public string Name { get; set; } = null!;
    }

    public class TimetableCellDto
    {
        public int DayOfWeek { get; set; }
        /// <summary>null = nothing scheduled in this period on this day.</summary>
        public TimetableEntryDto? Entry { get; set; }
        /// <summary>False when this slot is not part of the schedule the class follows on this day (nothing can be assigned there).</summary>
        public bool Applies { get; set; } = true;
    }

    public class TimetableRowDto
    {
        public TimetablePeriodDto Period { get; set; } = null!;
        /// <summary>Always one cell per day, Monday to Saturday.</summary>
        public List<TimetableCellDto> Cells { get; set; } = new();
    }

    /// <summary>A weekly grid: every active period x every day (Monday to Saturday), for one section or for one teacher.</summary>
    public class TimetableGridDto
    {
        public long AcademicYearId { get; set; }
        public string AcademicYearName { get; set; } = null!;
        /// <summary>"section" or "teacher".</summary>
        public string Scope { get; set; } = null!;
        public long? SectionId { get; set; }
        public long? ClassId { get; set; }
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        public string? EmployeeId { get; set; }
        public string? EmployeeName { get; set; }
        /// <summary>S6: which timetable this grid shows (a section's grid is its ACTIVE one unless a version was asked for).</summary>
        public long? TimetableId { get; set; }
        public string? TimetableName { get; set; }
        /// <summary>DRAFT, ACTIVE or ARCHIVED; null for a teacher grid or a section with no timetable yet.</summary>
        public string? TimetableState { get; set; }
        public List<TimetableDayDto> Days { get; set; } = new();
        public List<TimetableRowDto> Rows { get; set; } = new();
        public int EntryCount { get; set; }
    }

    public class TimetableSubjectOptionDto
    {
        public long SubjectId { get; set; }
        public string SubjectName { get; set; } = null!;
        public string? SubjectCode { get; set; }
    }

    public class TimetableTeacherOptionDto
    {
        public string EmployeeId { get; set; } = null!;
        public string FullName { get; set; } = null!;
        public string DesignationName { get; set; } = null!;
    }

    /// <summary>What the assign dialog chooses from for one section: the subjects its class studies, and the people who can teach.</summary>
    public class TimetableLookupsDto
    {
        public List<TimetableSubjectOptionDto> Subjects { get; set; } = new();
        public List<TimetableTeacherOptionDto> Teachers { get; set; } = new();
    }
}
