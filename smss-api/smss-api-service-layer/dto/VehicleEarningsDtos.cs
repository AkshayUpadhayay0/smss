namespace smss_api_service_layer.dto
{
    // Vehicle earnings (Docs/vehicle-earnings-design.md). School Admin and Accountant only: these carry driver salaries.

    /// <summary>view = month (month and year) or academic (academicYearId; none = the current year).</summary>
    public record VehicleEarningsQuery(string? View, int? Month, int? Year, long? AcademicYearId);

    public class VehicleFiguresDto
    {
        public int Students { get; set; }
        public decimal Billed { get; set; }
        public decimal Collected { get; set; }
        public decimal Expenses { get; set; }
        public decimal DriverSalary { get; set; }
        /// <summary>Collected less expenses and driver salary.</summary>
        public decimal Profit => Collected - Expenses - DriverSalary;
    }

    public class VehicleEarningRowDto : VehicleFiguresDto
    {
        /// <summary>Null = the "Not assigned to a vehicle" line.</summary>
        public long? VehicleId { get; set; }
        public string VehicleName { get; set; } = null!;
    }

    public class VehicleEarningMonthDto : VehicleFiguresDto
    {
        public DateOnly Month { get; set; }
    }

    public class VehicleEarningsDto
    {
        public string Label { get; set; } = null!;
        public DateOnly From { get; set; }
        public DateOnly To { get; set; }
        /// <summary>One per vehicle, then "Not assigned to a vehicle".</summary>
        public List<VehicleEarningRowDto> Rows { get; set; } = new();
        public VehicleFiguresDto Total { get; set; } = new();
        public List<VehicleEarningMonthDto> Months { get; set; } = new();
    }

    public class VehicleStudentDto
    {
        public string StudentId { get; set; } = null!;
        public string Name { get; set; } = null!;
        public decimal Billed { get; set; }
        public decimal Collected { get; set; }
    }

    public class VehicleExpenseDto
    {
        public DateOnly Date { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public string CategoryName { get; set; } = null!;
        public string Description { get; set; } = null!;
        public decimal Amount { get; set; }
    }

    public class VehicleDriverPayDto
    {
        public string EmployeeId { get; set; } = null!;
        public string Name { get; set; } = null!;
        public DateOnly Month { get; set; }
        public decimal Amount { get; set; }
    }

    /// <summary>What makes up one line of the report.</summary>
    public class VehicleEarningDetailsDto
    {
        public long? VehicleId { get; set; }
        public string VehicleName { get; set; } = null!;
        public string Label { get; set; } = null!;
        public List<VehicleStudentDto> Students { get; set; } = new();
        public List<VehicleExpenseDto> Expenses { get; set; } = new();
        public List<VehicleDriverPayDto> DriverPay { get; set; } = new();
    }
}
