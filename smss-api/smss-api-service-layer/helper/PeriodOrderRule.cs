namespace smss_api_service_layer.helper
{
    /// <summary>
    /// Period numbers must follow the clock: among the ACTIVE numbered periods of one bell schedule, a higher number never starts earlier than a lower one.
    /// (Breaks have no number and are not part of this rule.) Used by the classic Periods screen and the schedule slot editor so both refuse the same thing.
    /// </summary>
    public static class PeriodOrderRule
    {
        /// <summary>Null when the candidate fits; otherwise a message naming the period it contradicts.</summary>
        public static string? Check(IEnumerable<(short Number, TimeOnly Start, TimeOnly End)> otherActivePeriods, short number, TimeOnly start)
        {
            foreach (var o in otherActivePeriods.OrderBy(x => x.Number))
            {
                if (o.Number < number && o.Start >= start)
                    return $"Period {number} must start after period {o.Number}, which starts at {o.Start:HH\\:mm}. Periods run in number order through the day: change the times or the number.";
                if (o.Number > number && o.Start <= start)
                    return $"Period {number} must start before period {o.Number}, which starts at {o.Start:HH\\:mm}. Periods run in number order through the day: change the times or the number.";
            }
            return null;
        }
    }
}
