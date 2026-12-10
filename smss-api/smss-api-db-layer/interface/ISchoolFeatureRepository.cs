using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>A school's own row for a feature is its override; null = it follows the default.</summary>
    public record SchoolFeatureRow(LutFeature Feature, TbSchoolFeature? Override);

    /// <summary>One change for a school: IsEnabled true = open (until EnabledUntil, if set), false = locked, null = remove the override.</summary>
    public record FeatureChange(long FeatureId, bool? IsEnabled, DateOnly? EnabledUntil);

    public interface ISchoolFeatureRepository
    {
        /// <summary>Every feature, in display order, with this school's row for it (or none). One query.</summary>
        Task<List<SchoolFeatureRow>> GetAsync(string schoolId, CancellationToken ct);
        /// <summary>One feature with this school's row for it, or null for an unknown code. One indexed query: this is the check on every gated request.</summary>
        Task<SchoolFeatureRow?> GetOneAsync(string schoolId, string featureCode, CancellationToken ct);
        Task<bool> SchoolExistsAsync(string schoolId, CancellationToken ct);
        /// <summary>Applies all the changes and writes one audit row (UNLOCK, LOCK or RESET) per change, in one save.</summary>
        Task ApplyAsync(string schoolId, IReadOnlyList<FeatureChange> changes, long userId, CancellationToken ct);
    }
}
