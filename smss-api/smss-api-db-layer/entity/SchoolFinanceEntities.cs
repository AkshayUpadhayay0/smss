using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    // School finance (a school's OWN money), Docs/school-finance-design.md. Separate from Company Finance (the Super Admin's).
    // Salary is deliberately NOT a column of TbEmployee: only the school finance code may read these two tables (SchoolSalaryLeakTests enforces it).

    /// <summary>One salary revision. Never edited: a mistake is voided with a reason. The salary for a date is the Active row with the latest EffectiveFrom on or before it.</summary>
    [Table("tb_employee_salaries", Schema = "public")]
    public class TbEmployeeSalary
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("salary_id")] public long SalaryId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("employee_id")][StringLength(20)] public string EmployeeId { get; set; } = null!;
        [Column("monthly_amount", TypeName = "numeric(12,2)")] public decimal MonthlyAmount { get; set; }
        [Column("effective_from", TypeName = "date")] public DateOnly EffectiveFrom { get; set; }
        [Column("note")][StringLength(500)] public string? Note { get; set; }
        [Column("status")][StringLength(20)] public string Status { get; set; } = "Active";
        [Column("voided_by")] public long? VoidedBy { get; set; }
        [Column("voided_at")] public DateTime? VoidedAt { get; set; }
        [Column("void_reason")][StringLength(500)] public string? VoidReason { get; set; }
        [Column("recorded_by")] public long RecordedBy { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }

    /// <summary>One salary paid for one month. Amount and SalaryAmount are copies locked at recording time. Never deleted: voided.</summary>
    [Table("tb_salary_payments", Schema = "public")]
    public class TbSalaryPayment
    {
        [Key][DatabaseGenerated(DatabaseGeneratedOption.Identity)][Column("salary_payment_id")] public long SalaryPaymentId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("employee_id")][StringLength(20)] public string EmployeeId { get; set; } = null!;
        /// <summary>A driver's bus when the salary was recorded, so moving the driver does not rewrite past months (script 46).</summary>
        [Column("vehicle_id")] public long? VehicleId { get; set; }
        [Column("period_month")] public int PeriodMonth { get; set; }
        [Column("period_year")] public int PeriodYear { get; set; }
        [Column("salary_id")] public long SalaryId { get; set; }
        [Column("salary_amount", TypeName = "numeric(12,2)")] public decimal SalaryAmount { get; set; }
        [Column("amount", TypeName = "numeric(12,2)")] public decimal Amount { get; set; }
        [Column("difference_note")][StringLength(500)] public string? DifferenceNote { get; set; }
        [Column("payment_date", TypeName = "date")] public DateOnly PaymentDate { get; set; }
        [Column("payment_mode")][StringLength(30)] public string PaymentMode { get; set; } = null!;
        [Column("reference")][StringLength(100)] public string? Reference { get; set; }
        [Column("voucher_number")][StringLength(30)] public string VoucherNumber { get; set; } = null!;
        [Column("remarks")][StringLength(500)] public string? Remarks { get; set; }
        /// <summary>The employee's name and designation AT THE TIME of payment (salary slips print from these). Null only on a row paid before script 36 was run on a database that has not been backfilled.</summary>
        [Column("employee_name_snapshot")][StringLength(300)] public string? EmployeeNameSnapshot { get; set; }
        [Column("designation_snapshot")][StringLength(100)] public string? DesignationSnapshot { get; set; }
        [Column("status")][StringLength(20)] public string Status { get; set; } = "Active";
        [Column("voided_by")] public long? VoidedBy { get; set; }
        [Column("voided_at")] public DateTime? VoidedAt { get; set; }
        [Column("void_reason")][StringLength(500)] public string? VoidReason { get; set; }
        [Column("recorded_by")] public long RecordedBy { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }
}
