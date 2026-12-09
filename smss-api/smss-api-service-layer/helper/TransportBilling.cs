using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_service_layer.helper
{
    /// <summary>
    /// How a student's transport assignment becomes a fee line for the shared generator (StudentFeeBillingService.SyncAsync). Pure functions, no database.
    /// The amount is the one LOCKED on the assignment (the override when there is one, else the area fee copied when the student was assigned), never the area's current fee.
    /// </summary>
    public static class TransportBilling
    {
        /// <summary>The synthetic source line of the assignment: optional, the school's transport frequency and due day, charged from the assignment's start date.</summary>
        public static SourceLineRow ToLine(TransportBillingInfo info) => new()
        {
            FeeTypeId = info.FeeTypeId, FeeTypeName = info.FeeTypeName, FeeTypeCode = info.FeeTypeCode, IsOptional = true,
            Amount = info.Assignment.EffectiveFee,
            FrequencyId = info.FrequencyId, FrequencyName = info.FrequencyName, FrequencyCode = info.FrequencyCode, DueDay = info.DueDay,
            EffectiveFrom = info.Assignment.StartDate,
            IsSystemTransport = true, IsTransport = true, Plan = info.Plan, AreaName = info.AreaName
        };

        /// <summary>The structure lines the generator may use for this student: when the student has a transport assignment row for the year, a structure line of the protected Transport type is ignored (the assignment is the only source of that fee).
        /// A student without an assignment row keeps every structure line exactly as before.</summary>
        public static List<SourceLineRow> StructureLines(IEnumerable<SourceLineRow> structure, TransportBillingInfo? info) =>
            info == null ? structure.ToList() : structure.Where(l => !l.IsSystemTransport).ToList();
    }
}
