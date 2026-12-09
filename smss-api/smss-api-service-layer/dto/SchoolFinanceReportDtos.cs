namespace smss_api_service_layer.dto
{
    // School finance reports (Docs/school-finance-design.md). The summary carries no person, voucher or single payment, so it is safe for the Principal;
    // the month and category breakdowns, the salary register and the dashboard are for the School Admin and the Accountant only.

    public class FinanceTotalsDto
    {
        public decimal Fees { get; set; }
        public decimal LateFees { get; set; }
        /// <summary>Tax collected on fees: money owed onward, shown apart from the fees.</summary>
        public decimal FeeTax { get; set; }
        public decimal OtherIncome { get; set; }
        public decimal TotalIncome { get; set; }
        /// <summary>Salaries, TotalExpense and Net are null ONLY for a totals-only reader when the period has too few salary payments (the three go together, or one gives the others away).</summary>
        public decimal? Salaries { get; set; } = 0;
        public decimal Expenses { get; set; }
        /// <summary>Fee money paid back (money out). Part of TotalExpense and so of Net; shown to a totals-only reader too (it holds no salary).</summary>
        public decimal Refunds { get; set; }
        public decimal? TotalExpense { get; set; } = 0;
        /// <summary>Net cash movement (not profit: it ignores dues, unpaid salaries and tax owed).</summary>
        public decimal? Net { get; set; } = 0;
    }

    public class SchoolFinanceMonthDto : FinanceTotalsDto
    {
        /// <summary>The first day of the month.</summary>
        public DateOnly Month { get; set; }
    }

    public class FinanceCategoryTotalDto
    {
        /// <summary>FEE, LATE_FEE, FEE_TAX, INCOME, SALARY, EXPENSE or REFUND.</summary>
        public string SourceType { get; set; } = null!;
        /// <summary>IN or OUT.</summary>
        public string Direction { get; set; } = null!;
        public string CategoryName { get; set; } = null!;
        public decimal Amount { get; set; }
        public int Count { get; set; }
    }

    public class FinancePeriodDto
    {
        /// <summary>financial or academic.</summary>
        public string View { get; set; } = null!;
        public string Label { get; set; } = null!;
        public long? AcademicYearId { get; set; }
        public DateOnly From { get; set; }
        public DateOnly To { get; set; }
        /// <summary>Entries dated in this period that were voided in a later month than their date: figures reported earlier have changed.</summary>
        public int VoidedLaterCount { get; set; }
        /// <summary>The months those entries are dated in.</summary>
        public List<DateOnly> VoidedLaterMonths { get; set; } = new();
    }

    public class FinanceSummaryDto : FinancePeriodDto
    {
        /// <summary>False for a caller who sees totals only (the Principal): Months and Categories are then null.</summary>
        public bool Detailed { get; set; }
        /// <summary>False when no money was recorded in the period.</summary>
        public bool HasData { get; set; }
        public FinanceTotalsDto Totals { get; set; } = new();
        public List<SchoolFinanceMonthDto>? Months { get; set; }
        public List<FinanceCategoryTotalDto>? Categories { get; set; }
    }

    public class SalaryRegisterRowDto
    {
        public long SalaryPaymentId { get; set; }
        public DateOnly PaymentDate { get; set; }
        public string VoucherNumber { get; set; } = null!;
        public string EmployeeId { get; set; } = null!;
        public string EmployeeName { get; set; } = null!;
        public string DesignationName { get; set; } = null!;
        public int Month { get; set; }
        public int Year { get; set; }
        public decimal SalaryAmount { get; set; }
        public decimal Amount { get; set; }
        public string? DifferenceNote { get; set; }
        public string PaymentMode { get; set; } = null!;
        public string? Reference { get; set; }
    }

    public class SalaryRegisterDto : FinancePeriodDto
    {
        public List<SalaryRegisterRowDto> Rows { get; set; } = new();
        public decimal TotalAmount { get; set; }
    }

    public class FinanceDashboardDto
    {
        public DateOnly Today { get; set; }
        public decimal? TodayIn { get; set; }
        public decimal? TodayOut { get; set; }
        public decimal? MonthIn { get; set; }
        public decimal? MonthOut { get; set; }
        public decimal? MonthNet { get; set; }
        /// <summary>Null when no opening balance is set (or it could not be read: see PartsUnavailable).</summary>
        public decimal? CashInHand { get; set; }
        public int? UnpaidSalaryCount { get; set; }
        public decimal? UnpaidSalaryAmount { get; set; }
        public int? SalaryNotSetCount { get; set; }
        /// <summary>money, cash, salaries: a part that could not be read is named here, never shown as 0.</summary>
        public List<string> PartsUnavailable { get; set; } = new();
    }
}
