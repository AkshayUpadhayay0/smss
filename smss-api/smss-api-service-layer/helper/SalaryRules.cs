using smss_api_db_layer.entity;

namespace smss_api_service_layer.helper
{
    /// <summary>The one place the salary rules live (used by the employee form, the revision endpoints and payroll).</summary>
    public static class SalaryRules
    {
        public const decimal MaxAmount = 99_999_999.99m;
        public const string Active = "Active", Voided = "Voided";
        public static readonly IReadOnlyList<string> PaymentModes = new[] { "Cash", "UPI", "Bank Transfer", "Cheque" };

        /// <summary>A new salary revision (the employee and driver forms and the salary screen never edit one).</summary>
        public static TbEmployeeSalary NewRevision(string schoolId, string employeeId, decimal amount, DateOnly effectiveFrom, long actorUserId, DateTime now) => new()
        {
            SchoolId = schoolId, EmployeeId = employeeId, MonthlyAmount = amount, EffectiveFrom = effectiveFrom,
            Status = Active, RecordedBy = actorUserId, CreatedAt = now, UpdatedAt = now
        };

        public static string? CanonicalMode(string? value) =>
            PaymentModes.FirstOrDefault(m => string.Equals(m, value?.Trim(), StringComparison.OrdinalIgnoreCase));

        public static string? CheckAmount(decimal amount) =>
            amount <= 0 ? "Salary must be greater than 0. Leave it blank if there is none."
            : amount > MaxAmount ? "Salary is too large."
            : decimal.Round(amount, 2) != amount ? "Salary can have at most 2 decimal places."
            : null;

        public static string? CheckEffectiveFrom(DateOnly effectiveFrom, DateOnly dateOfJoining) =>
            effectiveFrom < dateOfJoining ? "Salary can't be effective before the date of joining."
            : effectiveFrom.Year > 2100 ? "The effective-from date is too far in the future."
            : null;

        public static string SameDateMessage(DateOnly effectiveFrom) =>
            $"A salary effective from {effectiveFrom:dd MMM yyyy} already exists. Void it first, then enter the right one.";

        /// <summary>The salary in force on a date: the Active revision with the latest effective-from on or before it; null = salary not set.</summary>
        public static TbEmployeeSalary? InForceOn(IEnumerable<TbEmployeeSalary> salaries, DateOnly date) =>
            salaries.Where(s => s.Status == Active && s.EffectiveFrom <= date).OrderByDescending(s => s.EffectiveFrom).FirstOrDefault();
    }
}
