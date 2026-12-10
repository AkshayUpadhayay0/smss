using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    // Per-school feature lock (scripts 38 and 39, Docs/feature-lock-design.md).

    [Table("lut_features", Schema = "public")]
    public class LutFeature
    {
        [Key][Column("feature_id")] public long FeatureId { get; set; }
        [Column("feature_code")][StringLength(50)] public string FeatureCode { get; set; } = null!;
        [Column("feature_name")][StringLength(100)] public string FeatureName { get; set; } = null!;
        /// <summary>Open for a school that has no row of its own in tb_school_features.</summary>
        [Column("is_default")] public bool IsDefault { get; set; }
        [Column("display_order")] public short DisplayOrder { get; set; }
        [Column("feature_area")][StringLength(30)] public string FeatureArea { get; set; } = null!;
    }

    [Table("tb_school_features", Schema = "public")]
    public class TbSchoolFeature
    {
        [Key][Column("school_feature_id")] public long SchoolFeatureId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("feature_id")] public long FeatureId { get; set; }
        /// <summary>The school's own setting, which overrides the default: true = open, false = locked.</summary>
        [Column("is_enabled")] public bool IsEnabled { get; set; } = true;
        /// <summary>The last India date of a trial (inclusive); null = no end date.</summary>
        [Column("enabled_until")] public DateOnly? EnabledUntil { get; set; }
        [Column("updated_by")] public long? UpdatedBy { get; set; }
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }

    [Table("tb_school_feature_audit", Schema = "public")]
    public class TbSchoolFeatureAudit
    {
        [Key][Column("audit_id")] public long AuditId { get; set; }
        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("feature_id")] public long FeatureId { get; set; }
        [Column("action")][StringLength(10)] public string Action { get; set; } = null!;
        [Column("enabled_until")] public DateOnly? EnabledUntil { get; set; }
        [Column("changed_by")] public long ChangedBy { get; set; }
        [Column("changed_at")] public DateTime ChangedAt { get; set; }
    }
}
