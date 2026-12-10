namespace smss_api_service_layer.dto
{
    // Stage 3: which transport area a student uses, and the student's own "Where is my bus" answer.

    /// <summary>PUT api/StudentTransport/{studentId}. Validated in the service AFTER the role check. AcademicYearId defaults to the school's current year.</summary>
    public class StudentTransportRequest
    {
        public long? AreaId { get; set; }
        public long? AcademicYearId { get; set; }
        /// <summary>A new (or reactivated) assignment is charged from this date (inside the academic year). Default: today. Ignored when the student keeps running in the same area or moves to another one (a change takes effect today).</summary>
        public DateOnly? StartDate { get; set; }
        /// <summary>A School Admin's own amount per billing cycle for THIS student instead of the area's fee. Needs <see cref="OverrideReason"/> (at least 10 characters). Moving the student to another area clears it.</summary>
        public decimal? OverrideAmount { get; set; }
        public string? OverrideReason { get; set; }
        /// <summary>True removes an existing override (the area's fee applies again from the next unpaid, not-yet-due installment).</summary>
        public bool ClearOverride { get; set; }
    }

    public class StudentTransportAssignmentDto
    {
        public long AreaId { get; set; }
        public string AreaName { get; set; } = null!;
        /// <summary>False when the area was deactivated after the student was assigned: the school should move the student.</summary>
        public bool AreaIsActive { get; set; }
        /// <summary>The fee side is returned to the School Admin only (null for the Principal).</summary>
        public DateOnly? StartDate { get; set; }
        /// <summary>The area's fee per billing cycle as it was when the student was assigned or moved (locked: a later change of the area's fee does not change it).</summary>
        public decimal? FeeAmount { get; set; }
        public decimal? OverrideAmount { get; set; }
        public string? OverrideReason { get; set; }
        /// <summary>What a billing cycle costs before concessions: the override when there is one, else the locked fee.</summary>
        public decimal? EffectiveFee { get; set; }
    }

    /// <summary>For the School Admin / Principal (the Transport card on the student profile). Assignment is null when the student has none (or it was removed).</summary>
    public class StudentTransportDto
    {
        public string StudentId { get; set; } = null!;
        public string StudentName { get; set; } = null!;
        public long AcademicYearId { get; set; }
        public string AcademicYearName { get; set; } = null!;
        public bool IsCurrentYear { get; set; }
        /// <summary>A closed year refuses every transport change.</summary>
        public bool IsClosedYear { get; set; }
        /// <summary>The year's first and last day: the screen defaults a start date to today clamped into this range.</summary>
        public DateOnly AcademicYearStart { get; set; }
        public DateOnly AcademicYearEnd { get; set; }
        public StudentTransportAssignmentDto? Assignment { get; set; }
    }

    // ---------------------------------------------------------------- the student's own view
    // THIS IS WHAT A STUDENT (a child) SEES. It is deliberately tiny and a field-exposure test pins the exact property names: adding a field here must be a conscious,
    // reviewed decision. NEVER add: the driver's phone, id, photo, address, licence, login, the vehicle's owner or id, another student's anything.

    public class MyBusAreaDto
    {
        public string AreaName { get; set; } = null!;
    }

    public class MyBusItemDto
    {
        public string DriverName { get; set; } = null!;
        public string VehicleLabel { get; set; } = null!;
        public string VehiclePlate { get; set; } = null!;
        /// <summary>LIVE | STALE | OFFLINE.</summary>
        public string Status { get; set; } = null!;
        /// <summary>Only for LIVE and STALE (a STALE position is the last one received: the app marks it clearly). Never for OFFLINE.</summary>
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
        /// <summary>Seconds since the last location arrived, for "updated X ago". Null for OFFLINE.</summary>
        public int? AgeSeconds { get; set; }
        /// <summary>This driver's approximate morning time for the STUDENT'S OWN area, "HH:mm", or null when not set.</summary>
        public string? MorningPickupTime { get; set; }
        /// <summary>This driver's approximate afternoon time for the student's own area, "HH:mm", or null when not set.</summary>
        public string? AfternoonDropTime { get; set; }
    }

    /// <summary>A driver of the student's area who is NOT on duty now but has approximate times there. No status, no position.</summary>
    public class MyBusScheduledDto
    {
        public string DriverName { get; set; } = null!;
        public string VehicleLabel { get; set; } = null!;
        public string VehiclePlate { get; set; } = null!;
        public string? MorningPickupTime { get; set; }
        public string? AfternoonDropTime { get; set; }
    }

    public class MyBusDto
    {
        /// <summary>False when the student has no active transport assignment this year (that is a 200, not an error).</summary>
        public bool Assigned { get; set; }
        public MyBusAreaDto? Area { get; set; }
        /// <summary>Drivers of the student's area who are on duty now. A driver appears here or in <see cref="Scheduled"/>, never in both.</summary>
        public List<MyBusItemDto> Buses { get; set; } = new();
        /// <summary>Active drivers of the student's area with at least one time who are not on duty now.</summary>
        public List<MyBusScheduledDto> Scheduled { get; set; } = new();
        public DateTime ServerTime { get; set; }
        public string? Message { get; set; }
    }
}

namespace smss_api_service_layer.dto
{
    /// <summary>One installment in a preview. <see cref="Note"/> says why it is created, removed or kept ("Paid", "Already due", "Re-priced", ...).</summary>
    public class TransportDuePreviewDto
    {
        public DateOnly DueDate { get; set; }
        public decimal AmountDue { get; set; }
        public decimal AmountPaid { get; set; }
        public string Note { get; set; } = "";
    }

    /// <summary>What an assign / change area / override / stop would do (School Admin only; nothing is saved by asking).</summary>
    public class TransportChangePreviewDto
    {
        /// <summary>ASSIGN | REACTIVATE | CHANGE_AREA | OVERRIDE | STOP | NONE.</summary>
        public string Action { get; set; } = "NONE";
        public string StudentName { get; set; } = "";
        public string? AreaName { get; set; }
        public string? PreviousAreaName { get; set; }
        public decimal? FeeAmount { get; set; }
        public decimal? PreviousFeeAmount { get; set; }
        public decimal? OverrideAmount { get; set; }
        public decimal? EffectiveFee { get; set; }
        public DateOnly? StartDate { get; set; }
        public string Frequency { get; set; } = "";
        public int DueDay { get; set; }
        public List<TransportDuePreviewDto> Create { get; set; } = new();
        public List<TransportDuePreviewDto> Remove { get; set; } = new();
        public List<TransportDuePreviewDto> Keep { get; set; } = new();
        public decimal CreateTotal { get; set; }
        public decimal RemoveTotal { get; set; }
        public decimal KeepTotal { get; set; }
        public string? Message { get; set; }
    }

    // ---- an area fee change
    public class AreaFeeChangeRequest
    {
        public decimal NewFee { get; set; }
        /// <summary>The area fee the screen was showing: when it differs from the stored one the preview is stale (409).</summary>
        public decimal ExpectedCurrentFee { get; set; }
        /// <summary>False (the default) = the new fee applies to NEW assignments only. True = also re-price the unpaid, not-yet-due installments of students already assigned.</summary>
        public bool ApplyToExisting { get; set; }
        public bool Confirm { get; set; }
    }

    public class AreaFeeChangeStudentDto
    {
        public string StudentId { get; set; } = "";
        public string StudentName { get; set; } = "";
        public string AcademicYearName { get; set; } = "";
        public decimal OldFee { get; set; }
        public decimal NewFee { get; set; }
        /// <summary>WILL_CHANGE | OVERRIDE_KEPT (a School Admin amount override wins, nothing changes) | NOT_BILLED_YET (the fee is locked at the new amount, no installment exists) | NO_CHANGE.</summary>
        public string Status { get; set; } = "";
        public int DuesCreated { get; set; }
        public int DuesRemoved { get; set; }
        public int DuesKept { get; set; }
        public decimal AmountRemoved { get; set; }
        public decimal AmountCreated { get; set; }
    }

    public class AreaFeeChangePreviewDto
    {
        public long AreaId { get; set; }
        public string AreaName { get; set; } = "";
        public decimal CurrentFee { get; set; }
        public decimal NewFee { get; set; }
        public bool ApplyToExisting { get; set; }
        public List<AreaFeeChangeStudentDto> Students { get; set; } = new();
        public int StudentsAffected { get; set; }
        public int DuesAffected { get; set; }
    }

    public class AreaFeeChangeResultDto
    {
        public long ChangeId { get; set; }
        public string Mode { get; set; } = "";
        public decimal OldFee { get; set; }
        public decimal NewFee { get; set; }
        public int StudentsAffected { get; set; }
        public int DuesAffected { get; set; }
    }

    // ---- billing the assignments that existed before transport billing
    public class BillExistingStudentDto
    {
        public string StudentId { get; set; } = "";
        public string StudentName { get; set; } = "";
        public string AcademicYearName { get; set; } = "";
        public string AreaName { get; set; } = "";
        public decimal EffectiveFee { get; set; }
        public int DuesToCreate { get; set; }
        public decimal AmountToCreate { get; set; }
        /// <summary>Null when the student will be billed; otherwise why not (the student is listed, nothing is created).</summary>
        public string? SkipReason { get; set; }
    }

    public class BillExistingPreviewDto
    {
        public List<BillExistingStudentDto> Students { get; set; } = new();
        public int StudentsToBill { get; set; }
        public int Skipped { get; set; }
        public int DuesToCreate { get; set; }
        public decimal AmountToCreate { get; set; }
        public string Frequency { get; set; } = "";
        public int DueDay { get; set; }
    }

    public class BillExistingRequest { public bool Confirm { get; set; } }

    public class BillExistingResultDto
    {
        public int StudentsBilled { get; set; }
        public int DuesCreated { get; set; }
        public decimal AmountCreated { get; set; }
        public int Skipped { get; set; }
    }

    public class TransportBillingSettingDto
    {
        public string Frequency { get; set; } = "";
        public int DueDay { get; set; }
        public bool IsDefault { get; set; }
    }
}
