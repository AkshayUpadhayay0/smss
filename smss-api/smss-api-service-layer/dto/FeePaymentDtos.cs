using System.ComponentModel.DataAnnotations;

namespace smss_api_service_layer.dto
{
    // None of these carry a school id or the collector: both come from the token.

    /// <summary>One active concession the person collecting a payment may choose.</summary>
    public class ConcessionChoiceDto
    {
        public long ConcessionId { get; set; }
        public string ConcessionName { get; set; } = null!;
        public string ConcessionCode { get; set; } = null!;
        /// <summary>PERCENTAGE or FIXED.</summary>
        public string ConcessionType { get; set; } = null!;
        public decimal Value { get; set; }
        /// <summary>When set, the concession applies only to installments of this fee type.</summary>
        public long? ApplicableFeeTypeId { get; set; }
        public string? ApplicableFeeTypeName { get; set; }
    }

    public class PaymentAllocationRequest
    {
        [Required(ErrorMessage = "Installment is required."), Range(1, long.MaxValue, ErrorMessage = "Installment is required.")]
        public long? FeeDueId { get; set; }

        [Required(ErrorMessage = "Allocated amount is required.")]
        [Range(typeof(decimal), "0.01", "9999999999.99", ErrorMessage = "Allocated amount must be greater than 0.")]
        public decimal? Amount { get; set; }
    }

    public class RecordPaymentRequest
    {
        /// <summary>The amount to put against the dues: GROSS, before any concession. With a <see cref="ConcessionId"/> the cash fee is this minus the discount, and tax (when a
        /// <see cref="TaxTypeId"/> is given) is added on top of that net fee; with neither, the payment is exactly this amount.</summary>
        [Required(ErrorMessage = "Amount is required.")]
        [Range(typeof(decimal), "0.01", "9999999999.99", ErrorMessage = "Amount must be greater than 0.")]
        public decimal? Amount { get; set; }

        /// <summary>Optional. One of the school's ACTIVE concessions: ONE per payment, chosen by whoever collects it. The discount is computed by the server from the allocations;
        /// there is deliberately no discount, tax or total amount in this request (a client-sent one is never read). Needs <see cref="ConcessionReason"/>.</summary>
        [Range(1, long.MaxValue, ErrorMessage = "Concession is not valid.")]
        public long? ConcessionId { get; set; }

        /// <summary>Why the concession is given: required (1-500 characters) whenever <see cref="ConcessionId"/> is sent; ignored otherwise.</summary>
        [StringLength(500, ErrorMessage = "The concession reason can be at most 500 characters.")]
        public string? ConcessionReason { get; set; }

        /// <summary>Optional. One of the school's ACTIVE tax types. There is deliberately no tax amount in this request: a client-sent one is never read.</summary>
        [Range(1, long.MaxValue, ErrorMessage = "Tax type is not valid.")]
        public long? TaxTypeId { get; set; }

        [Required(ErrorMessage = "Payment mode is required."), StringLength(30)]
        public string PaymentMode { get; set; } = null!;

        /// <summary>
        /// How the payment is split over installments. Omit it (or send none) and the payment is allocated automatically,
        /// oldest installment first. When sent, the amounts must add up to <see cref="Amount"/> exactly.
        /// </summary>
        [MaxLength(200)]
        public List<PaymentAllocationRequest>? Allocations { get; set; }

        [StringLength(500, ErrorMessage = "Remarks can be at most 500 characters.")]
        public string? Remarks { get; set; }

        /// <summary>Whether to charge the late fee the server works out (true, the default) or waive it (false: then <see cref="LateFeeNote"/> is required when a late fee would have been charged).
        /// There is deliberately no late fee amount in this request: a client-sent one is never read.</summary>
        public bool ApplyLateFee { get; set; } = true;

        /// <summary>Why the late fee is waived (at least 5 characters, only needed when it is waived and one would have been charged).</summary>
        [StringLength(500, ErrorMessage = "The late fee note can be at most 500 characters.")]
        public string? LateFeeNote { get; set; }
    }

    public class VoidPaymentRequest
    {
        [Required(ErrorMessage = "A reason is required to void a payment."), StringLength(500, ErrorMessage = "The reason can be at most 500 characters.")]
        public string VoidReason { get; set; } = null!;
    }

    /// <summary>The fee / tax / total split of one payment, on the history row, the receipt and the "payment recorded" answer. For a payment without tax: TaxAmount 0, tax fields null, TotalAmount = FeeAmount = Amount.</summary>
    public class PaymentTaxFields
    {
        /// <summary>The CASH fee (= <see cref="NetFeeAmount"/>): gross applied to installments minus the concession. For a payment without a concession this is exactly what went against the installments.</summary>
        public decimal FeeAmount { get; set; }
        /// <summary>What was put against the installments before any concession (= FeeAmount + ConcessionAmount).</summary>
        public decimal GrossAmount { get; set; }
        /// <summary>Same value as <see cref="FeeAmount"/>, named for the receipt line "Net fee".</summary>
        public decimal NetFeeAmount { get; set; }
        /// <summary>Name, code, type (PERCENTAGE / FIXED) and value as they were when the payment was taken (a later edit never changes them). Null without a concession.</summary>
        public string? ConcessionName { get; set; }
        public string? ConcessionCode { get; set; }
        public string? ConcessionType { get; set; }
        public decimal? ConcessionValue { get; set; }
        public decimal ConcessionAmount { get; set; }
        /// <summary>Name, code and rate as they were when the payment was taken (a later edit never changes them).</summary>
        public string? TaxName { get; set; }
        public string? TaxCode { get; set; }
        public decimal? TaxRatePercent { get; set; }
        public decimal TaxAmount { get; set; }
        /// <summary>Fee + late fee + tax: what the payer handed over.</summary>
        public decimal TotalAmount { get; set; }
        /// <summary>The late fee of this payment (charged, or waived: staff only). Absent (not even null in the JSON) when no late fee was due, so a receipt without one is exactly what it always was.</summary>
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        public PaymentLateFeeDto? LateFee { get; set; }
    }

    public class PaymentSummaryDto : PaymentTaxFields
    {
        public long PaymentId { get; set; }
        public string ReceiptNumber { get; set; } = null!;
        public DateTime PaymentDate { get; set; }
        /// <summary>The TOTAL paid (= TotalAmount). Kept under its old name so existing readers still show what was handed over.</summary>
        public decimal Amount { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? CollectedByName { get; set; }
        public string? Remarks { get; set; }
        /// <summary>How many installments this payment went to.</summary>
        public int DueCount { get; set; }
        /// <summary>Active or Voided.</summary>
        public string Status { get; set; } = "Active";
        public DateTime? VoidedAt { get; set; }
        public string? VoidedByName { get; set; }
        public string? VoidReason { get; set; }
        /// <summary>Why the concession was given, and who applied it. Staff views only: null on a student's own views.</summary>
        public string? ConcessionReason { get; set; }
        public string? ConcessionAppliedByName { get; set; }
    }

    public class ReceiptLineDto
    {
        public long FeeDueId { get; set; }
        /// <summary>The fee type's name when the payment was taken (a later rename does not change it).</summary>
        public string FeeTypeName { get; set; } = null!;
        /// <summary>The academic year the installment belongs to (a payment can pay installments of more than one year).</summary>
        public string AcademicYearName { get; set; } = "";
        public string FrequencyName { get; set; } = null!;
        public DateOnly DueDate { get; set; }
        /// <summary>The installment's full amount.</summary>
        public decimal AmountDue { get; set; }
        /// <summary>What THIS payment put towards it.</summary>
        public decimal AllocatedAmount { get; set; }
        /// <summary>The part of AllocatedAmount that was discounted (0 when the concession did not apply to this line).</summary>
        public decimal ConcessionAmount { get; set; }
        /// <summary>What the student's standing concessions (given at admission) already took off the part of the installment this payment covers. 0 when none; absent in receipts made before this was recorded.</summary>
        public decimal StandingDiscount { get; set; }
        /// <summary>Everything paid against the installment so far (this payment included).</summary>
        public decimal PaidToDate { get; set; }
    }

    /// <summary>A concession that is saved on the student (not chosen at this payment), as the receipt names it.</summary>
    public class ReceiptStandingConcessionDto
    {
        public string Name { get; set; } = null!;
        public string Type { get; set; } = null!;
        public decimal Value { get; set; }
        /// <summary>The fee head it is aimed at; null = every fee head.</summary>
        public string? FeeTypeName { get; set; }
    }

    public class ReceiptSchoolDto
    {
        public string Name { get; set; } = null!;
        public string? Address { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? LogoUrl { get; set; }
        /// <summary>The school's GSTIN. Filled ONLY on a receipt that carries tax, and only when the school has one; null otherwise.</summary>
        public string? Gstin { get; set; }
    }

    public class ReceiptStudentDto
    {
        public string StudentId { get; set; } = null!;
        public string Name { get; set; } = null!;
        public string? ClassName { get; set; }
        /// <summary>The year of the payment's installments (the latest one when a payment spans years): the class below is the student's class IN that year.</summary>
        public string? AcademicYearName { get; set; }
        /// <summary>Every academic year the payment's installments belong to, oldest first. More than one means a payment that spans years: the receipt then shows a year on each line.</summary>
        public List<string> AcademicYearNames { get; set; } = new();
    }

    /// <summary>Everything needed to show or print a receipt.</summary>
    public class FeeReceiptDto : PaymentTaxFields
    {
        public long PaymentId { get; set; }
        public string ReceiptNumber { get; set; } = null!;
        public DateTime PaymentDate { get; set; }
        public decimal Amount { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? Remarks { get; set; }
        public string? CollectedByName { get; set; }
        /// <summary>Active or Voided: a voided receipt can still be opened and printed, marked VOID.</summary>
        public string Status { get; set; } = "Active";
        public DateTime? VoidedAt { get; set; }
        public string? VoidedByName { get; set; }
        public string? VoidReason { get; set; }
        /// <summary>Why the concession was given, and who applied it. Staff only: both are null on a student's own receipt.</summary>
        public string? ConcessionReason { get; set; }
        public string? ConcessionAppliedByName { get; set; }
        public ReceiptSchoolDto School { get; set; } = new();
        public ReceiptStudentDto Student { get; set; } = new();
        /// <summary>The concessions saved on the student for the year(s) of this payment. An EMPTY list = the student has none (the receipt says so); null = a receipt made before this was recorded (the receipt says nothing).</summary>
        public List<ReceiptStandingConcessionDto>? StandingConcessions { get; set; }
        public List<ReceiptLineDto> Lines { get; set; } = new();
    }

    public class PaymentLateFeeLineDto
    {
        public string FeeType { get; set; } = null!;
        public DateOnly DueDate { get; set; }
        public int DaysLate { get; set; }
        /// <summary>The days beyond the grace days: the ones that were charged.</summary>
        public int DaysCharged { get; set; }
        /// <summary>What this payment applied to the due.</summary>
        public decimal BaseAmount { get; set; }
        /// <summary>What this payment charged on the due (for a waiver: what it would have charged).</summary>
        public decimal Amount { get; set; }
    }

    /// <summary>The late fee line of a receipt. A late fee is not an allocation against a due: the installments in the receipt are exactly what they were.</summary>
    public class PaymentLateFeeDto
    {
        /// <summary>APPLIED or WAIVED. A student sees only APPLIED.</summary>
        public string Decision { get; set; } = "APPLIED";
        /// <summary>The late fee charged (0 when waived), without tax.</summary>
        public decimal Amount { get; set; }
        /// <summary>The tax charged on the late fee (0 unless the school's setting says tax applies to it).</summary>
        public decimal TaxAmount { get; set; }
        /// <summary>The rule as it was when the payment was taken, in words.</summary>
        public string RuleText { get; set; } = "";
        public List<PaymentLateFeeLineDto> Lines { get; set; } = new();
        /// <summary>Staff only: who decided, and for a waiver the note and what would have been charged.</summary>
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public string? DecidedByName { get; set; }
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public string? Note { get; set; }
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public decimal? WaivedAmount { get; set; }
    }
}
