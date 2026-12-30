using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using System.Globalization;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// What each vehicle earns and costs (Docs/vehicle-earnings-design.md). A read over the source records: nothing is stored.
    /// Money of a transport installment belongs to the bus the student was on when it fell due. Late fees and tax are not counted.
    /// </summary>
    public class VehicleEarningsService : IVehicleEarningsService
    {
        public const string NotAssigned = "Not assigned to a vehicle";
        private static readonly TimeSpan India = new(5, 30, 0);

        private readonly IVehicleEarningsRepository _repo;
        private readonly ISchoolFinanceBookRepository _books;
        private readonly ILogger<VehicleEarningsService> _logger;

        public VehicleEarningsService(IVehicleEarningsRepository repo, ISchoolFinanceBookRepository books, ILogger<VehicleEarningsService> logger)
        {
            _repo = repo; _books = books; _logger = logger;
        }

        private enum Kind { Billed, Collected, Expense, Salary }
        private record Money(long? Vehicle, DateOnly Month, Kind Kind, decimal Amount, string? StudentId = null);
        private record Period(string Label, DateOnly From, DateOnly To);
        private record Facts(Period Period, List<DateOnly> Months, List<Money> Money, HashSet<(long? Vehicle, DateOnly Month, string Student)> Riders,
            List<EarningExpenseRow> Expenses, List<EarningSalaryRow> Salaries);

        public async Task<ApiResponse<VehicleEarningsDto>> GetAsync(string? schoolId, VehicleEarningsQuery query, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<VehicleEarningsDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var (period, error, code) = await PeriodAsync(schoolId, query, ct);
                if (period == null) return Result<VehicleEarningsDto>(code, error!, null);
                var facts = await ReadAsync(schoolId, period, ct);
                var vehicles = await _books.GetVehiclesAsync(schoolId, ct);

                var used = facts.Money.Select(m => m.Vehicle).Concat(facts.Riders.Select(r => r.Vehicle)).Where(v => v != null).Select(v => v!.Value).ToHashSet();
                var rows = vehicles.Where(v => v.IsActive || used.Contains(v.VehicleId))
                    .Select(v => Fill(new VehicleEarningRowDto { VehicleId = v.VehicleId, VehicleName = Name(v) }, facts.Money.Where(m => m.Vehicle == v.VehicleId), facts.Riders.Where(r => r.Vehicle == v.VehicleId)))
                    .ToList();
                rows.Add(Fill(new VehicleEarningRowDto { VehicleName = NotAssigned }, facts.Money.Where(m => m.Vehicle == null), facts.Riders.Where(r => r.Vehicle == null)));

                return Result(200, "Successfully fetched", new VehicleEarningsDto
                {
                    Label = period.Label, From = period.From, To = period.To, Rows = rows,
                    Total = Fill(new VehicleFiguresDto(), facts.Money, facts.Riders),
                    Months = facts.Months.Select(month => Fill(new VehicleEarningMonthDto { Month = month }, facts.Money.Where(m => m.Month == month), facts.Riders.Where(r => r.Month == month))).ToList()
                });
            }
            catch (Exception ex) { return Error<VehicleEarningsDto>(ex, "building the vehicle earnings report"); }
        }

        public async Task<ApiResponse<VehicleEarningDetailsDto>> GetDetailsAsync(string? schoolId, VehicleEarningsQuery query, long? vehicleId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<VehicleEarningDetailsDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var (period, error, code) = await PeriodAsync(schoolId, query, ct);
                if (period == null) return Result<VehicleEarningDetailsDto>(code, error!, null);
                var name = NotAssigned;
                if (vehicleId != null)
                {
                    var vehicle = (await _books.GetVehiclesAsync(schoolId, ct)).FirstOrDefault(v => v.VehicleId == vehicleId);
                    if (vehicle == null) return Result<VehicleEarningDetailsDto>(404, "Vehicle not found.", null);
                    name = Name(vehicle);
                }
                var facts = await ReadAsync(schoolId, period, ct);
                var money = facts.Money.Where(m => m.Vehicle == vehicleId && m.StudentId != null).ToLookup(m => m.StudentId!);
                var students = facts.Riders.Where(r => r.Vehicle == vehicleId).Select(r => r.Student).Concat(money.Select(g => g.Key)).Distinct().ToList();
                var names = await _repo.GetStudentNamesAsync(schoolId, students, ct);

                return Result(200, "Successfully fetched", new VehicleEarningDetailsDto
                {
                    VehicleId = vehicleId, VehicleName = name, Label = period.Label,
                    Students = students.Select(id => new VehicleStudentDto
                    {
                        StudentId = id, Name = names.GetValueOrDefault(id, id),
                        Billed = money[id].Where(m => m.Kind == Kind.Billed).Sum(m => m.Amount), Collected = money[id].Where(m => m.Kind == Kind.Collected).Sum(m => m.Amount)
                    }).OrderBy(s => s.Name).ThenBy(s => s.StudentId).ToList(),
                    Expenses = facts.Expenses.Where(x => x.VehicleId == vehicleId)
                        .Select(x => new VehicleExpenseDto { Date = x.Date, VoucherNumber = x.VoucherNumber, CategoryName = x.CategoryName, Description = x.Description, Amount = x.Amount }).ToList(),
                    DriverPay = facts.Salaries.Where(s => s.VehicleId == vehicleId)
                        .Select(s => new VehicleDriverPayDto { EmployeeId = s.EmployeeId, Name = s.Name, Month = new DateOnly(s.Year, s.Month, 1), Amount = s.Amount }).ToList()
                });
            }
            catch (Exception ex) { return Error<VehicleEarningDetailsDto>(ex, "fetching the details of a vehicle"); }
        }

        // ---------------------------------------------------------------- the period: one month, or the months of an academic year
        private async Task<(Period? Period, string? Error, int Code)> PeriodAsync(string schoolId, VehicleEarningsQuery q, CancellationToken ct)
        {
            if (string.Equals(q.View, "month", StringComparison.OrdinalIgnoreCase))
            {
                if (q.Month is not (>= 1 and <= 12) || q.Year is not (>= 2000 and <= 2100)) return (null, "Choose a month.", 400);
                var first = new DateOnly(q.Year.Value, q.Month.Value, 1);
                return (new Period(first.ToString("MMMM yyyy", CultureInfo.InvariantCulture), first, first.AddMonths(1).AddDays(-1)), null, 200);
            }
            if (!string.Equals(q.View, "academic", StringComparison.OrdinalIgnoreCase)) return (null, "View must be month or academic.", 400);
            var year = await _repo.GetAcademicYearAsync(schoolId, q.AcademicYearId, ct);
            if (year == null) return (null, "Academic year not found.", 404);
            var start = new DateOnly(year.StartDate.Year, year.StartDate.Month, 1);
            var end = new DateOnly(year.EndDate.Year, year.EndDate.Month, 1).AddMonths(1).AddDays(-1);
            return (new Period(year.YearName, start, end), null, 200);
        }

        private async Task<Facts> ReadAsync(string schoolId, Period period, CancellationToken ct)
        {
            var (assignments, history) = await _repo.GetAssignmentsAsync(schoolId, ct);
            var buses = history.OrderByDescending(h => h.FromDate).ToLookup(h => h.StudentTransportId);
            var byStudent = assignments.ToLookup(a => (a.StudentId, a.AcademicYearId));
            long? BusOn(long assignment, DateOnly date) => buses[assignment].FirstOrDefault(h => h.FromDate <= date)?.VehicleId;
            long? BusOf(string student, long year, DateOnly date) => byStudent[(student, year)].FirstOrDefault() is { } a ? BusOn(a.StudentTransportId, date) : null;
            static DateOnly MonthOf(DateOnly d) => new(d.Year, d.Month, 1);

            var months = new List<DateOnly>();
            for (var m = period.From; m <= period.To; m = m.AddMonths(1)) months.Add(m);
            var money = new List<Money>();
            var riders = new HashSet<(long?, DateOnly, string)>();

            // a student is on the bus they were on at the end of the month (or on their last day of transport in it)
            foreach (var a in assignments)
            {
                if (a.EndDate == null && !a.Active) continue;
                var start = a.StartDate > a.YearStart ? a.StartDate : a.YearStart;
                var end = a.EndDate is { } stopped && stopped < a.YearEnd ? stopped : a.YearEnd;
                foreach (var month in months)
                {
                    var monthEnd = month.AddMonths(1).AddDays(-1);
                    if (start > monthEnd || end < month || start > end) continue;
                    riders.Add((BusOn(a.StudentTransportId, end < monthEnd ? end : monthEnd), month, a.StudentId));
                }
            }

            foreach (var d in await _repo.GetTransportDuesAsync(schoolId, period.From, period.To, ct))
            {
                money.Add(new Money(BusOf(d.StudentId, d.AcademicYearId, d.DueDate), MonthOf(d.DueDate), Kind.Billed, d.AmountDue - d.Concession, d.StudentId));
                // billed a transport fee without an assignment (a class fee structure line): counted on the "not assigned" line
                if (!byStudent[(d.StudentId, d.AcademicYearId)].Any()) riders.Add((null, MonthOf(d.DueDate), d.StudentId));
            }

            var refunds = await _repo.GetRefundsAsync(schoolId, period.From, period.To, ct);
            var fromUtc = DateTime.SpecifyKind(period.From.ToDateTime(TimeOnly.MinValue) - India, DateTimeKind.Utc);
            var toUtc = DateTime.SpecifyKind(period.To.AddDays(1).ToDateTime(TimeOnly.MinValue) - India, DateTimeKind.Utc);
            var allocations = await _repo.GetTransportAllocationsAsync(schoolId, fromUtc, toUtc, refunds.Select(r => r.PaymentId).Distinct().ToList(), ct);
            foreach (var a in allocations)
            {
                var paidOn = DateOnly.FromDateTime(a.PaidAtUtc + India);
                if (paidOn >= period.From && paidOn <= period.To)
                    money.Add(new Money(BusOf(a.StudentId, a.AcademicYearId, a.DueDate), MonthOf(paidOn), Kind.Collected, a.Cash, a.StudentId));
            }

            // a refund takes back from transport the same share of it that transport was of the payment
            var byPayment = allocations.ToLookup(a => a.PaymentId);
            foreach (var r in refunds)
                foreach (var part in byPayment[r.PaymentId].GroupBy(a => (Bus: BusOf(a.StudentId, a.AcademicYearId, a.DueDate), a.StudentId)))
                {
                    var share = Math.Round(r.Amount * part.Sum(a => a.Cash) / r.PaymentTotal, 2, MidpointRounding.AwayFromZero);
                    if (share != 0) money.Add(new Money(part.Key.Bus, MonthOf(r.Date), Kind.Collected, -share, part.Key.StudentId));
                }

            var expenses = await _repo.GetExpensesAsync(schoolId, period.From, period.To, ct);
            money.AddRange(expenses.Select(x => new Money(x.VehicleId, MonthOf(x.Date), Kind.Expense, x.Amount)));
            var salaries = await _repo.GetDriverSalariesAsync(schoolId, period.From, period.To, ct);
            money.AddRange(salaries.Select(s => new Money(s.VehicleId, new DateOnly(s.Year, s.Month, 1), Kind.Salary, s.Amount)));

            return new Facts(period, months, money, riders, expenses, salaries);
        }

        private static T Fill<T>(T figures, IEnumerable<Money> money, IEnumerable<(long? Vehicle, DateOnly Month, string Student)> riders) where T : VehicleFiguresDto
        {
            var sums = money.GroupBy(m => m.Kind).ToDictionary(g => g.Key, g => g.Sum(m => m.Amount));
            figures.Students = riders.Select(r => r.Student).Distinct().Count();
            figures.Billed = sums.GetValueOrDefault(Kind.Billed);
            figures.Collected = sums.GetValueOrDefault(Kind.Collected);
            figures.Expenses = sums.GetValueOrDefault(Kind.Expense);
            figures.DriverSalary = sums.GetValueOrDefault(Kind.Salary);
            return figures;
        }

        private static string Name(FinanceVehicleRef v) => $"{v.VehicleLabel} ({v.RegistrationNumber})";

        private static ApiResponse<T> Result<T>(int code, string message, T? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
