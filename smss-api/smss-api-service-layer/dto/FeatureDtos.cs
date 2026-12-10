namespace smss_api_service_layer.dto
{
    public class SchoolFeatureDto
    {
        public string FeatureCode { get; set; } = null!;
        public string FeatureName { get; set; } = null!;
        /// <summary>Open to every school: it cannot be locked for one.</summary>
        public bool IsDefault { get; set; }
        public bool IsOpen { get; set; }
        /// <summary>DEFAULT (open to all), UNLOCKED, TRIAL (until EnabledUntil) or LOCKED (never granted, or the trial is over).</summary>
        public string State { get; set; } = null!;
        public DateOnly? EnabledUntil { get; set; }
    }

    public class ChangeSchoolFeatureRequest
    {
        public string? FeatureCode { get; set; }
        public bool Unlocked { get; set; }
        /// <summary>With Unlocked: the last day of a trial; empty = permanent.</summary>
        public DateOnly? EnabledUntil { get; set; }
    }
}
