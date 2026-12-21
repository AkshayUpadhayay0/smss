using smss_api_service_layer.helper;
using Xunit;

namespace smss_api_tests
{
    /// <summary>Period numbers must follow the clock among a schedule's active numbered periods (pure rule: no database).</summary>
    public class PeriodOrderRuleTests
    {
        private static (short, TimeOnly, TimeOnly) P(short n, string start, string end) => (n, TimeOnly.Parse(start), TimeOnly.Parse(end));

        [Fact]
        public void A_period_that_continues_the_day_in_number_order_is_fine()
        {
            var others = new[] { P(1, "08:00", "08:45"), P(2, "08:45", "09:30") };
            Assert.Null(PeriodOrderRule.Check(others, 3, TimeOnly.Parse("09:30")));
            Assert.Null(PeriodOrderRule.Check(Array.Empty<(short, TimeOnly, TimeOnly)>(), 1, TimeOnly.Parse("07:00")));
        }

        [Fact]
        public void A_higher_number_starting_before_a_lower_one_is_refused_and_names_the_period()
        {
            var others = new[] { P(1, "09:00", "09:30") };
            var message = PeriodOrderRule.Check(others, 2, TimeOnly.Parse("07:30"));
            Assert.NotNull(message);
            Assert.Contains("Period 2 must start after period 1", message);
        }

        [Fact]
        public void A_lower_number_starting_after_a_higher_one_is_refused()
        {
            var others = new[] { P(2, "08:45", "09:30") };
            var message = PeriodOrderRule.Check(others, 1, TimeOnly.Parse("10:00"));
            Assert.NotNull(message);
            Assert.Contains("Period 1 must start before period 2", message);
        }

        [Fact]
        public void A_gap_in_the_numbers_is_allowed_while_the_order_holds()
        {
            var others = new[] { P(1, "08:00", "08:45"), P(5, "11:00", "11:45") };
            Assert.Null(PeriodOrderRule.Check(others, 3, TimeOnly.Parse("09:00")));
        }
    }
}
