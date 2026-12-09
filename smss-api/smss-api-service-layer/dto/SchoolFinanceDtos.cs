using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    // School finance DTOs: the ONLY shapes that carry a school employee's salary. They are returned by SchoolFinanceController alone (School Admin and Accountant).

    public class SalaryRevisionDto
    {
        public long SalaryId { get; set; }
        public decimal MonthlyAmount { get; set; }
        public DateOnly EffectiveFrom { get; set; }
        public string? Note { get; set; }
        public string Status { get; set; } = null!;
        public string? RecordedByName { get; set; }
        public DateTime CreatedAt { get; set; }
        public string? VoidedByName { get; set; }
        public DateTime? VoidedAt { get; set; }
        public string? VoidReason { get; set; }
    }

    public class EmployeeSalaryDto
    {
        public string EmployeeId { get; set; } = null!;
        public string EmployeeName { get; set; } = null!;
        public DateOnly DateOfJoining { get; set; }
        /// <summary>The salary in force today; null = "salary not set".</summary>
        public SalaryRevisionDto? Current { get; set; }
        /// <summary>The next revision that is not in force yet, if any.</summary>
        public SalaryRevisionDto? Upcoming { get; set; }
        /// <summary>Every revision, voided ones included, newest effective date first.</summary>
        public List<SalaryRevisionDto> History { get; set; } = new();
    }

    public class SalaryRevisionRequest
    {
        [Required(ErrorMessage = "Monthly salary is required.")] public decimal? MonthlyAmount { get; set; }
        /// <summary>Left out: the date of joining for the first salary, today for later ones.</summary>
        public DateOnly? EffectiveFrom { get; set; }
        [MaxLength(500)] public string? Note { get; set; }
    }

    public class FinanceVoidRequest
    {
        [MaxLength(500)] public string? Reason { get; set; }
    }

    public class SalaryPaymentDto
    {
        public long SalaryPaymentId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public decimal Amount { get; set; }
        public decimal SalaryAmount { get; set; }
        public string? DifferenceNote { get; set; }
        public DateOnly PaymentDate { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? Reference { get; set; }
        public string? Remarks { get; set; }
        public string Status { get; set; } = null!;
        public string? RecordedByName { get; set; }
        public string? VoidedByName { get; set; }
        public DateTime? VoidedAt { get; set; }
        public string? VoidReason { get; set; }
        /// <summary>Whether THIS caller may void it (dated in an earlier month: School Admin only).</summary>
        public bool CanVoid { get; set; }
    }

    public class PayrollRowDto
    {
        public string EmployeeId { get; set; } = null!;
        public string EmployeeName { get; set; } = null!;
        public string DesignationName { get; set; } = null!;
        /// <summary>Paid, Unpaid, NotSet (salary not set) or Blocked (left / inactive without a date of leaving).</summary>
        public string Status { get; set; } = null!;
        /// <summary>The salary in force at the end of the month (the default amount); null = not set.</summary>
        public decimal? SalaryAmount { get; set; }
        public bool CanPay { get; set; }
        public string? BlockedReason { get; set; }
        /// <summary>The caller's own employee record.</summary>
        public bool IsOwn { get; set; }
        /// <summary>Joined / left / salary changed during the month: there is no automatic pro-rating.</summary>
        public List<string> Notices { get; set; } = new();
        public SalaryPaymentDto? Payment { get; set; }
        public List<SalaryPaymentDto> VoidedPayments { get; set; } = new();
    }

    public class PayrollMonthDto
    {
        public int Month { get; set; }
        public int Year { get; set; }
        public List<PayrollRowDto> Rows { get; set; } = new();
        public int PaidCount { get; set; }
        public decimal PaidAmount { get; set; }
        public int UnpaidCount { get; set; }
        public decimal UnpaidAmount { get; set; }
        public int SalaryNotSetCount { get; set; }
        /// <summary>Payments of this month's salaries dated in one month and voided in a later one: totals of that earlier month have changed.</summary>
        public int VoidedAfterMonthCount { get; set; }
    }

    public class PaySalaryRequest
    {
        [Required(ErrorMessage = "Employee is required."), StringLength(20)] public string? EmployeeId { get; set; }
        [Required(ErrorMessage = "Month is required.")] public int? Month { get; set; }
        [Required(ErrorMessage = "Year is required.")] public int? Year { get; set; }
        [Required(ErrorMessage = "Amount is required.")] public decimal? Amount { get; set; }
        [Required(ErrorMessage = "Payment date is required.")] public DateOnly? PaymentDate { get; set; }
        [Required(ErrorMessage = "Payment mode is required."), MaxLength(30)] public string? PaymentMode { get; set; }
        [MaxLength(100)] public string? Reference { get; set; }
        [MaxLength(500)] public string? DifferenceNote { get; set; }
        [MaxLength(500)] public string? Remarks { get; set; }
    }

    public class BulkPayItemRequest
    {
        [Required(ErrorMessage = "Employee is required."), StringLength(20)] public string? EmployeeId { get; set; }
        [Required(ErrorMessage = "Amount is required.")] public decimal? Amount { get; set; }
        [MaxLength(500)] public string? DifferenceNote { get; set; }
    }

    public class BulkPaySalaryRequest
    {
        [Required(ErrorMessage = "Month is required.")] public int? Month { get; set; }
        [Required(ErrorMessage = "Year is required.")] public int? Year { get; set; }
        [Required(ErrorMessage = "Payment date is required.")] public DateOnly? PaymentDate { get; set; }
        [Required(ErrorMessage = "Payment mode is required."), MaxLength(30)] public string? PaymentMode { get; set; }
        [MaxLength(100)] public string? Reference { get; set; }
        [Required(ErrorMessage = "Choose at least one employee."), MinLength(1, ErrorMessage = "Choose at least one employee."), MaxLength(200, ErrorMessage = "At most 200 salaries at a time.")]
        public List<BulkPayItemRequest>? Items { get; set; }
    }

    /// <summary>The printable slip of one paid salary. The amounts and the employee name and designation are the ones locked on the payment at the time it was paid; the school header is the school's own record.</summary>
    public class SalarySlipDto
    {
        public long SalaryPaymentId { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public int Month { get; set; }
        public int Year { get; set; }
        public string SchoolName { get; set; } = null!;
        public string? SchoolAddress { get; set; }
        public string? SchoolPhone { get; set; }
        public string? SchoolEmail { get; set; }
        public string EmployeeId { get; set; } = null!;
        public string EmployeeName { get; set; } = null!;
        public string DesignationName { get; set; } = null!;
        public DateOnly DateOfJoining { get; set; }
        public decimal SalaryAmount { get; set; }
        public decimal Amount { get; set; }
        public string? DifferenceNote { get; set; }
        public DateOnly PaymentDate { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? Reference { get; set; }
    }

    public class BulkPayRowResultDto
    {
        public string EmployeeId { get; set; } = null!;
        public bool Paid { get; set; }
        public string Message { get; set; } = null!;
        public string? VoucherNumber { get; set; }
    }

    public class BulkPayResultDto
    {
        public int PaidCount { get; set; }
        public int FailedCount { get; set; }
        public List<BulkPayRowResultDto> Results { get; set; } = new();
    }
}
