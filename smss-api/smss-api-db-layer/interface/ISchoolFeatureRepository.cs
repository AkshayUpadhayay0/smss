using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    public record SchoolFeatureRow(LutFeature Feature, TbSchoolFeature? Grant);

    public interface ISchoolFeatureRepository
    {
        /// <summary>Every feature, in display order, with this school's row for it (or none). One query.</summary>
        Task<List<SchoolFeatureRow>> GetAsync(string schoolId, CancellationToken ct);
        Task<bool> SchoolExistsAsync(string schoolId, CancellationToken ct);
        /// <summary>Creates or updates the school's row and writes the UNLOCK audit row, in one save.</summary>
        Task UnlockAsync(string schoolId, long featureId, DateOnly? enabledUntil, long userId, CancellationToken ct);
        /// <summary>Deletes the school's row and writes the LOCK audit row, in one save. False when there was no row (nothing written).</summary>
        Task<bool> LockAsync(string schoolId, long featureId, long userId, CancellationToken ct);
    }
}
