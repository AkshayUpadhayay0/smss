using smss_api_db_layer.@interface;

namespace smss_api_service_layer.helper
{
    /// <summary>Which version of the late fee rule an installment uses: the one in force on its DUE date (latest effective date on or before it; on the same date, the one added last).</summary>
    public static class LateFeeVersions
    {
        /// <summary>The effective date of the rule that existed before versions: it covers every due date.</summary>
        public static readonly DateOnly Beginning = new(1900, 1, 1);

        public static LateFeeVersionRow? For(IEnumerable<LateFeeVersionRow> versions, DateOnly dueDate) =>
            versions.Where(v => v.EffectiveFrom <= dueDate).OrderByDescending(v => v.EffectiveFrom).ThenByDescending(v => v.VersionId).FirstOrDefault();

        /// <summary>The version that charges this installment, or null: none on its due date, switched off, or its fee type not ticked in it.</summary>
        public static LateFeeVersionRow? Charging(IEnumerable<LateFeeVersionRow> versions, DateOnly dueDate, long feeTypeId)
        {
            var v = For(versions, dueDate);
            return v is { IsEnabled: true, RuleType: not null } && v.FeeTypeIds.Contains(feeTypeId) ? v : null;
        }

        public static LateFeeRuleValues Values(LateFeeVersionRow v) => new(v.RuleType!, v.Amount, v.Percent, v.GraceDays, v.CapPerDue);
    }
}
