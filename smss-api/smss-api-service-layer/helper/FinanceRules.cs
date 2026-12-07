using smss_api_db_layer.entity;

namespace smss_api_service_layer.helper
{
    /// <summary>Rules shared by the school's expenses, other income and cash entries.</summary>
    public static class FinanceRules
    {
        public const string Expense = "EXPENSE", Income = "INCOME";
        public const decimal MaxAmount = SalaryRules.MaxAmount;
        public const string EarlierMonthVoidMessage = "This entry is dated in an earlier month: only a School Admin can void it.";
        public const string SalaryCategoryMessage = "Salaries are paid through Payroll. Use another category name.";

        public static readonly IReadOnlyList<string> SuggestedExpense = new[]
        {
            "Electricity", "Water", "Rent", "Repairs and maintenance", "Stationery and printing", "Transport and fuel",
            "Internet and phone", "Cleaning", "Furniture and equipment", "Events and functions", "Other expense"
        };

        public static readonly IReadOnlyList<string> SuggestedIncome = new[]
        {
            "Donation", "Grant", "Admission form sale", "Event income", "Rent received", "Interest", "Other income"
        };

        public static string? CanonicalKind(string? kind) =>
            kind?.Trim().ToUpperInvariant() switch { Expense => Expense, Income => Income, _ => null };

        /// <summary>The suggested categories of one kind for a school (both kinds at registration).</summary>
        public static List<TbFinanceCategory> Suggested(string schoolId, string kind, DateTime now) =>
            (kind == Expense ? SuggestedExpense : SuggestedIncome)
                .Select(name => new TbFinanceCategory { SchoolId = schoolId, Kind = kind, CategoryName = name, IsActive = true, CreatedAt = now, UpdatedAt = now })
                .ToList();

        public static bool IsSalaryName(string name) =>
            name.Trim().Equals("salary", StringComparison.OrdinalIgnoreCase) || name.Trim().Equals("salaries", StringComparison.OrdinalIgnoreCase);

        public static string? CheckAmount(decimal amount) =>
            amount <= 0 || amount > MaxAmount || decimal.Round(amount, 2) != amount ? "Amount must be greater than 0, with at most 2 decimal places." : null;

        /// <summary>An India date that has happened: not in the future, back-dating allowed.</summary>
        public static string? CheckDate(DateOnly? date, DateOnly today) =>
            date == null ? "The date is required."
            : date > today ? "The date can't be in the future."
            : date.Value.Year < 2000 ? "The date is too far in the past."
            : null;

        public static DateOnly MonthOf(DateOnly d) => new(d.Year, d.Month, 1);

        /// <summary>Voiding an entry dated in an earlier month changes figures already reported: School Admin only.</summary>
        public static bool MayVoid(DateOnly entryDate, bool isSchoolAdmin, DateOnly today) => isSchoolAdmin || MonthOf(entryDate) >= MonthOf(today);
    }
}
