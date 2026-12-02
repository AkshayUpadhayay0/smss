using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>The year a school is registered with, or the reason it cannot be.</summary>
    public record RegistrationYear(DateOnly Start, DateOnly End, string Name, List<string> Warnings, string? Error)
    {
        public static RegistrationYear Fail(string error) => new(default, default, "", new List<string>(), error);
    }

    /// <summary>
    /// The one place that decides what an academic year is called and which dates a new school's first year may have.
    /// The NAME is always derived from the dates, never typed: "YYYY-YY" when the year spans two calendar years ("2026-27"), "YYYY" when it sits inside one ("2027").
    /// </summary>
    public static class AcademicYearRules
    {
        public const int MinDays = 300, MaxDays = 400;

        /// <summary>The name a year with these dates must have, or null when the dates span more than two calendar years (no name exists for that).</summary>
        public static string? NameFor(DateOnly start, DateOnly end)
        {
            if (end.Year == start.Year) return start.Year.ToString();
            if (end.Year == start.Year + 1) return $"{start.Year}-{(start.Year + 1) % 100:D2}";
            return null;
        }

        /// <summary>Null when <paramref name="name"/> is right for the dates, else a clear message (used by create and edit of a year).</summary>
        public static string? CheckName(string? name, DateOnly start, DateOnly end)
        {
            var expected = NameFor(start, end);
            if (expected == null) return "An academic year can span at most two calendar years.";
            return string.Equals(name?.Trim(), expected, StringComparison.Ordinal)
                ? null
                : $"The year name must be \"{expected}\" for these dates (YYYY-YY when the year spans two calendar years, YYYY when it sits inside one).";
        }

        /// <summary>The year a school is registered with: its dates, its derived name and any warnings, or an error message (the client never sends the name).</summary>
        public static RegistrationYear ForRegistration(CurrentAcademicYearRequest? req, DateOnly today)
        {
            if (req == null) return RegistrationYear.Fail("The school's current academic year is required.");
            if (req.StartYear is null) return RegistrationYear.Fail("The start year of the current academic year is required.");
            var startYear = req.StartYear.Value;
            if (startYear < today.Year - 1 || startYear > today.Year + 1)
                return RegistrationYear.Fail($"The start year must be between {today.Year - 1} and {today.Year + 1}.");
            if (req.StartDate.HasValue != req.EndDate.HasValue && !req.StartDate.HasValue)
                return RegistrationYear.Fail("Send the start date as well as the end date, or neither.");

            // 1 April to 31 March unless dates are given; a start date alone means "one year from it"
            var start = req.StartDate ?? new DateOnly(startYear, 4, 1);
            var end = req.EndDate ?? (req.StartDate.HasValue ? req.StartDate.Value.AddYears(1).AddDays(-1) : new DateOnly(startYear + 1, 3, 31));
            if (start.Year != startYear) return RegistrationYear.Fail("The start date must fall in the start year.");
            if (end <= start) return RegistrationYear.Fail("The end date must be after the start date.");
            var days = end.DayNumber - start.DayNumber + 1;
            if (days < MinDays || days > MaxDays) return RegistrationYear.Fail($"An academic year must be between {MinDays} and {MaxDays} days long (this one is {days}).");
            var name = NameFor(start, end);
            if (name == null) return RegistrationYear.Fail("An academic year can span at most two calendar years.");

            var warnings = new List<string>();
            if (today < start || today > end)
                warnings.Add($"Today is not inside {name} ({start:dd MMM yyyy} to {end:dd MMM yyyy}). The school was registered with it as its current year anyway.");
            return new RegistrationYear(start, end, name, warnings, null);
        }
    }
}
