using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The finance reports and the finance figures of the Accountant's dashboard. Money comes from the ONE ledger query (so a report cannot disagree with the
    /// transactions list); voided entries are in no figure. Cash basis: an entry counts on the date the money moved, whatever academic year it was for.
    /// A report covers one whole financial or academic year: there is no free date range, so a totals-only caller cannot narrow it down to one payment.
    /// </summary>
    public class SchoolFinanceReportService : ISchoolFinanceReportService
    {
        public const string Financial = "financial", Academic = "academic";
        /// <summary>A totals-only reader gets a salary total only when the period has at least this many salary payments.</summary>
        public const int MinSalaryPaymentsForTotal = 3;

        private readonly ISchoolLedgerRepository _ledger;
        private readonly ISchoolPayrollRepository _payroll;
        private readonly ISchoolLedgerService _ledgerService;
        private readonly IPayrollService _payrollService;
        private readonly ILogger<SchoolFinanceReportService> _logger;

        public SchoolFinanceReportService(ISchoolLedgerRepository ledger, ISchoolPayrollRepository payroll, ISchoolLedgerService ledgerService,
            IPayrollService payrollService, ILogger<SchoolFinanceReportService> logger)
        {
            _ledger = ledger; _payroll = payroll; _ledgerService = ledgerService; _payrollService = payrollService; _logger = logger;
        }

        public async Task<ApiResponse<FinanceSummaryDto>> GetSummaryAsync(string? schoolId, FinanceReportQuery query, bool detailed, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceSummaryDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var dto = new FinanceSummaryDto { Detailed = detailed };
                if (await PeriodAsync(schoolId, query, dto, ct) is { } bad) return Result<FinanceSummaryDto>(bad.Code, bad.Message, null);

                var filter = Filter(dto, null);
                var rows = await _ledger.GetMonthlyTotalsAsync(schoolId, filter, ct);
                await VoidedAsync(schoolId, filter, dto, ct);
                dto.HasData = rows.Count > 0;
                dto.Totals = Totals(rows, new FinanceTotalsDto());
                // with one or two payments the total is (nearly) a person's salary. Total expense and net go too: either is one subtraction from it (refunds and expenses are shown, so they do not hide it).
                if (!detailed && rows.Where(r => r.SourceType == "SALARY").Sum(r => r.Count) < MinSalaryPaymentsForTotal)
                    dto.Totals.Salaries = dto.Totals.TotalExpense = dto.Totals.Net = null;
                if (detailed)
                {
                    // every month of the period that has started, so a quiet month reads as zero rather than disappearing
                    var last = FinanceRules.MonthOf(dto.To < SchoolClock.Today() ? dto.To : SchoolClock.Today());
                    var months = new List<DateOnly>();
                    for (var m = FinanceRules.MonthOf(dto.From); m <= last; m = m.AddMonths(1)) months.Add(m);
                    dto.Months = months.Union(rows.Select(r => r.Month)).Order()
                        .Select(m => (SchoolFinanceMonthDto)Totals(rows.Where(r => r.Month == m), new SchoolFinanceMonthDto { Month = m })).ToList();
                    dto.Categories = rows.GroupBy(r => (r.SourceType, r.CategoryName))
                        .Select(g => new FinanceCategoryTotalDto
                        {
                            SourceType = g.Key.SourceType, CategoryName = g.Key.CategoryName, Direction = IsIncome(g.Key.SourceType) ? "IN" : "OUT",
                            Amount = g.Sum(x => x.Amount), Count = g.Sum(x => x.Count)
                        })
                        .OrderBy(c => c.Direction).ThenByDescending(c => c.Amount).ThenBy(c => c.CategoryName).ToList();
                }
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<FinanceSummaryDto>(ex, "building the finance summary"); }
        }

        public async Task<ApiResponse<SalaryRegisterDto>> GetSalaryRegisterAsync(string? schoolId, FinanceReportQuery query, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<SalaryRegisterDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var dto = new SalaryRegisterDto();
                if (await PeriodAsync(schoolId, query, dto, ct) is { } bad) return Result<SalaryRegisterDto>(bad.Code, bad.Message, null);

                dto.Rows = (await _payroll.GetPaidBetweenAsync(schoolId, dto.From, dto.To, ct)).Select(r => new SalaryRegisterRowDto
                {
                    SalaryPaymentId = r.Payment.SalaryPaymentId, PaymentDate = r.Payment.PaymentDate, VoucherNumber = r.Payment.VoucherNumber,
                    EmployeeId = r.Employee.EmployeeId, DesignationName = r.Employee.DesignationName,
                    EmployeeName = string.Join(' ', new[] { r.Employee.FirstName, r.Employee.MiddleName, r.Employee.LastName }.Where(p => !string.IsNullOrWhiteSpace(p))),
                    Month = r.Payment.PeriodMonth, Year = r.Payment.PeriodYear, SalaryAmount = r.Payment.SalaryAmount, Amount = r.Payment.Amount,
                    DifferenceNote = r.Payment.DifferenceNote, PaymentMode = r.Payment.PaymentMode, Reference = r.Payment.Reference
                }).ToList();
                dto.TotalAmount = dto.Rows.Sum(r => r.Amount);
                await VoidedAsync(schoolId, Filter(dto, "SALARY"), dto, ct);
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<SalaryRegisterDto>(ex, "building the salary register"); }
        }

        public async Task<ApiResponse<FinanceDashboardDto>> GetDashboardAsync(string? schoolId, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceDashboardDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            var dto = new FinanceDashboardDto { Today = today };

            await PartAsync(dto, "money", async () =>
            {
                var day = await _ledger.GetTotalsAsync(schoolId, new LedgerFilter(today, today, null, null, null, null, null, false), ct);
                var month = await _ledger.GetTotalsAsync(schoolId, new LedgerFilter(FinanceRules.MonthOf(today), today, null, null, null, null, null, false), ct);
                dto.TodayIn = day.Where(t => t.Direction == "IN").Sum(t => t.Amount);
                dto.TodayOut = day.Where(t => t.Direction == "OUT").Sum(t => t.Amount);
                dto.MonthIn = month.Where(t => t.Direction == "IN").Sum(t => t.Amount);
                dto.MonthOut = month.Where(t => t.Direction == "OUT").Sum(t => t.Amount);
                dto.MonthNet = dto.MonthIn - dto.MonthOut;
                return true;
            });
            await PartAsync(dto, "cash", async () =>
            {
                var book = await _ledgerService.GetCashBookAsync(schoolId, today, isSchoolAdmin, ct);
                dto.CashInHand = book.Data?.ClosingBalance;
                return book.Status;
            });
            await PartAsync(dto, "salaries", async () =>
            {
                var payroll = await _payrollService.GetMonthAsync(schoolId, today.Month, today.Year, userId, isSchoolAdmin, ct);
                dto.UnpaidSalaryCount = payroll.Data?.UnpaidCount;
                dto.UnpaidSalaryAmount = payroll.Data?.UnpaidAmount;
                dto.SalaryNotSetCount = payroll.Data?.SalaryNotSetCount;
                return payroll.Status;
            });
            return Result(200, "Successfully fetched", dto);
        }

        private async Task PartAsync(FinanceDashboardDto dto, string name, Func<Task<bool>> load)
        {
            try { if (await load()) return; }
            catch (Exception ex) { _logger.LogError(ex, "Finance dashboard: the {Part} part failed", name); }
            dto.PartsUnavailable.Add(name);
        }

        private async Task<(int Code, string Message)?> PeriodAsync(string schoolId, FinanceReportQuery query, FinancePeriodDto period, CancellationToken ct)
        {
            var view = string.IsNullOrWhiteSpace(query.View) ? Financial : query.View.Trim().ToLowerInvariant();
            if (view == Financial)
            {
                var today = SchoolClock.Today();
                var year = query.Year ?? (today.Month >= 4 ? today.Year : today.Year - 1);
                if (year is < 2000 or > 2099) return (400, "Choose a valid financial year.");
                period.From = new DateOnly(year, 4, 1);
                period.To = new DateOnly(year + 1, 3, 31);
                period.Label = $"FY {year}-{(year + 1) % 100:D2}";
            }
            else if (view == Academic)
            {
                var year = await _ledger.GetAcademicYearAsync(schoolId, query.AcademicYearId, ct);
                if (year == null) return (404, query.AcademicYearId == null ? "This school has no current academic year." : "Academic year not found.");
                period.AcademicYearId = year.AcademicYearId;
                period.From = year.StartDate;
                period.To = year.EndDate;
                period.Label = year.YearName;
            }
            else return (400, "The view must be financial or academic.");
            period.View = view;
            return null;
        }

        private static LedgerFilter Filter(FinancePeriodDto p, string? type) => new(p.From, p.To, type, null, null, null, null, true);

        private async Task VoidedAsync(string schoolId, LedgerFilter filter, FinancePeriodDto period, CancellationToken ct)
        {
            var voided = await _ledger.GetVoidedInLaterMonthAsync(schoolId, filter, ct);
            period.VoidedLaterCount = voided.Count;
            period.VoidedLaterMonths = voided.Distinct().Order().ToList();
        }

        private static bool IsIncome(string sourceType) => sourceType is "FEE" or "LATE_FEE" or "FEE_TAX" or "INCOME";

        private static FinanceTotalsDto Totals(IEnumerable<LedgerMonthTotal> rows, FinanceTotalsDto t)
        {
            foreach (var r in rows)
                switch (r.SourceType)
                {
                    case "FEE": t.Fees += r.Amount; break;
                    case "LATE_FEE": t.LateFees += r.Amount; break;
                    case "FEE_TAX": t.FeeTax += r.Amount; break;
                    case "INCOME": t.OtherIncome += r.Amount; break;
                    case "SALARY": t.Salaries += r.Amount; break;
                    case "EXPENSE": t.Expenses += r.Amount; break;
                    case "REFUND": t.Refunds += r.Amount; break;
                    default: throw new InvalidOperationException($"The finance reports do not know the ledger type {r.SourceType}.");   // a new kind of money must be given its line
                }
            t.TotalIncome = t.Fees + t.LateFees + t.FeeTax + t.OtherIncome;
            t.TotalExpense = t.Salaries + t.Expenses + t.Refunds;
            t.Net = t.TotalIncome - t.TotalExpense;
            return t;
        }

        private static ApiResponse<T> Result<T>(int code, string message, T? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
