using System.Text.Json;
using smss_api_service_layer.helper;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The Late fee settings page shows an example worked out in the browser by a TypeScript mirror of LateFeeMath. The shared cases (smss-web/.../fee-setup/utils/late-fee-cases.ts, between the BEGIN JSON / END JSON markers)
    /// are run here through the REAL server arithmetic and in the web spec through the mirror, so the example agrees with the charge for each type, grace period and cap.
    /// </summary>
    public class LateFeeMathWebMirrorTests
    {
        private sealed class Expected { public decimal Amount { get; set; } public int DaysCharged { get; set; } public decimal Total { get; set; } }
        private sealed class Case
        {
            public string Name { get; set; } = ""; public string Type { get; set; } = ""; public decimal? Amount { get; set; } public decimal? Percent { get; set; }
            public int GraceDays { get; set; } public decimal? CapPerDue { get; set; } public int DaysLate { get; set; } public decimal Applied { get; set; } public decimal AlreadyCollected { get; set; }
            public Expected? Expected { get; set; }
        }

        private static List<Case> Load()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null && !File.Exists(Path.Combine(dir.FullName, "smss-web", "src", "app", "features", "fee-setup", "utils", "late-fee-cases.ts"))) dir = dir.Parent;
            Assert.NotNull(dir);   // the repository root (the web folder sits beside smss-api)
            var text = File.ReadAllText(Path.Combine(dir!.FullName, "smss-web", "src", "app", "features", "fee-setup", "utils", "late-fee-cases.ts"));
            var begin = text.IndexOf("= [", text.IndexOf("// BEGIN JSON", StringComparison.Ordinal), StringComparison.Ordinal) + 2;
            var end = text.IndexOf("// END JSON", StringComparison.Ordinal);
            var json = text[begin..end].Trim().TrimEnd(';');
            // the case list is typed in TypeScript: drop the "export const ... =" prefix (begin already points at the array) and read it as JSON
            return JsonSerializer.Deserialize<List<Case>>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;
        }

        [Fact]
        public void Every_shared_case_gives_the_servers_own_answer()
        {
            var cases = Load();
            Assert.True(cases.Count >= 12);
            Assert.Contains(cases, c => c.Type == "FLAT"); Assert.Contains(cases, c => c.Type == "PER_DAY"); Assert.Contains(cases, c => c.Type == "PERCENT");
            Assert.Contains(cases, c => c.GraceDays > 0); Assert.Contains(cases, c => c.CapPerDue != null);
            var due = new DateOnly(2026, 4, 10);
            foreach (var c in cases)
            {
                var rule = new LateFeeRuleValues(c.Type, c.Amount, c.Percent, c.GraceDays, c.CapPerDue);
                var r = LateFeeMath.Charge(rule, due, due.AddDays(c.DaysLate), c.Applied, c.AlreadyCollected);
                if (c.Expected == null) { Assert.True(r == null, $"{c.Name}: the server charges nothing"); continue; }
                Assert.True(r != null, $"{c.Name}: the server charges something");
                Assert.Equal((c.Expected.Amount, c.Expected.DaysCharged, c.Expected.Total), (r!.Amount, r.DaysCharged, r.ComputedTotal));
            }
        }
    }
}
