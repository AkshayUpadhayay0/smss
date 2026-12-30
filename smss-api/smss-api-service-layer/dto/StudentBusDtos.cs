namespace smss_api_service_layer.dto
{
    // Vehicle earnings V1: which bus each transport student uses in the current year.

    public class StudentBusVehicleDto
    {
        public long VehicleId { get; set; }
        public string VehicleLabel { get; set; } = null!;
        public string RegistrationNumber { get; set; } = null!;
    }

    public class StudentBusRowDto
    {
        public string StudentId { get; set; } = null!;
        public string StudentName { get; set; } = null!;
        public long AreaId { get; set; }
        public string AreaName { get; set; } = null!;
        /// <summary>Null = no bus recorded.</summary>
        public long? VehicleId { get; set; }
        public string? VehicleLabel { get; set; }
        /// <summary>The buses whose Active drivers cover the student's area (suggestions; any Active bus may be chosen).</summary>
        public List<long> AreaVehicleIds { get; set; } = new();
    }

    public class StudentBusListDto
    {
        public string AcademicYearName { get; set; } = null!;
        public bool IsClosedYear { get; set; }
        public int WithoutBus { get; set; }
        public List<StudentBusVehicleDto> Vehicles { get; set; } = new();
        public List<StudentBusRowDto> Students { get; set; } = new();
    }

    public class SetStudentBusRequest
    {
        public List<string>? StudentIds { get; set; }
        public long? VehicleId { get; set; }
    }

    public class SetStudentBusResultDto
    {
        public int Changed { get; set; }
    }
}
