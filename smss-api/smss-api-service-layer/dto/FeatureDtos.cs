namespace smss_api_service_layer.dto
{
    public class SchoolFeatureDto
    {
        public string FeatureCode { get; set; } = null!;
        public string FeatureName { get; set; } = null!;
        /// <summary>The group it is shown under on the card (Students, Fees, Academics...).</summary>
        public string Area { get; set; } = null!;
        /// <summary>What a school with no setting of its own gets.</summary>
        public bool IsDefault { get; set; }
        public bool IsOpen { get; set; }
        /// <summary>The school has its own setting (it can be removed with "Use default").</summary>
        public bool HasOverride { get; set; }
        /// <summary>UNLOCKED (no end date), TRIAL (open until EnabledUntil) or LOCKED (including an ended trial).</summary>
        public string State { get; set; } = null!;
        public DateOnly? EnabledUntil { get; set; }
    }

    public class ChangeSchoolFeatureRequest
    {
        public string? FeatureCode { get; set; }
        public bool Unlocked { get; set; }
        /// <summary>With Unlocked: the last day of a trial; empty = no end date.</summary>
        public DateOnly? EnabledUntil { get; set; }
    }

    public class ResetSchoolFeatureRequest
    {
        public string? FeatureCode { get; set; }
    }

    public class ChangeAllSchoolFeaturesRequest
    {
        /// <summary>UNLOCK_ALL, LOCK_ALL or TRIAL_ALL.</summary>
        public string? Action { get; set; }
        /// <summary>TRIAL_ALL only: the last day of the trial.</summary>
        public DateOnly? EnabledUntil { get; set; }
    }
}
