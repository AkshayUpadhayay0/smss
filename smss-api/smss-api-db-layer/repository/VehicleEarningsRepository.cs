using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class VehicleEarningsRepository : IVehicleEarningsRepository
    {
        private const string Active = "Active";
        private readonly dbContext _db;
        public VehicleEarningsRepository(dbContext db) => _db = db;

        public Task<TbAcademicYears?> GetAcademicYearAsync(string schoolId, long? academicYearId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().FirstOrDefaultAsync(y => y.SchoolId == schoolId && (academicYearId == null ? y.IsCurrent : y.AcademicYearId == academicYearId), ct);

        private IQueryable<TbStudentFeeDue> Dues(string schoolId) =>
            from d in _db.StudentFeeDues.AsNoTracking()
            where d.SchoolId == schoolId
            join i in _db.StudentFeeItems.AsNoTracking() on d.StudentFeeItemId equals i.StudentFeeItemId
            join f in _db.FeeTypes.AsNoTracking() on i.FeeTypeId equals f.FeeTypeId
            where i.SchoolId == schoolId && f.SchoolId == schoolId && f.SystemKey == FeeTypeSystemKeys.Transport
            select d;

        public async Task<List<EarningDueRow>> GetTransportDuesAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct) =>
            await (from d in Dues(schoolId)
                   where d.DueDate >= @from && d.DueDate <= to
                   join i in _db.StudentFeeItems.AsNoTracking() on d.StudentFeeItemId equals i.StudentFeeItemId
                   select new EarningDueRow(d.StudentId, i.AcademicYearId, d.DueDate, d.AmountDue,
                       _db.FeePaymentAllocations.Where(a => a.FeeDueId == d.FeeDueId && a.Payment!.SchoolId == schoolId && a.Payment.Status == Active)
                           .Sum(a => (decimal?)a.ConcessionAmount) ?? 0)).ToListAsync(ct);

        public async Task<List<EarningAllocationRow>> GetTransportAllocationsAsync(string schoolId, DateTime fromUtc, DateTime toUtc, IReadOnlyCollection<long> alsoPayments, CancellationToken ct) =>
            await (from a in _db.FeePaymentAllocations.AsNoTracking()
                   join p in _db.FeePayments.AsNoTracking() on a.PaymentId equals p.PaymentId
                   where p.SchoolId == schoolId && p.Status == Active && ((p.PaymentDate >= fromUtc && p.PaymentDate < toUtc) || alsoPayments.Contains(p.PaymentId))
                   join d in Dues(schoolId) on a.FeeDueId equals d.FeeDueId
                   join i in _db.StudentFeeItems.AsNoTracking() on d.StudentFeeItemId equals i.StudentFeeItemId
                   select new EarningAllocationRow(p.PaymentId, d.StudentId, i.AcademicYearId, d.DueDate, p.PaymentDate, a.AllocatedAmount - a.ConcessionAmount)).ToListAsync(ct);

        public async Task<List<EarningRefundRow>> GetRefundsAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct) =>
            await (from r in _db.FeeRefunds.AsNoTracking()
                   where r.SchoolId == schoolId && r.Status == Active && r.RefundDate >= @from && r.RefundDate <= to
                   join p in _db.FeePayments.AsNoTracking() on r.PaymentId equals p.PaymentId
                   where p.SchoolId == schoolId
                   select new EarningRefundRow(r.PaymentId, r.RefundDate, r.Amount, p.Amount)).ToListAsync(ct);

        public async Task<(List<EarningAssignmentRow> Assignments, List<EarningBusRow> Buses)> GetAssignmentsAsync(string schoolId, CancellationToken ct)
        {
            var assignments = await (from t in _db.StudentTransports.AsNoTracking()
                                     where t.SchoolId == schoolId
                                     join y in _db.AcademicYears.AsNoTracking() on t.AcademicYearId equals y.AcademicYearId
                                     select new EarningAssignmentRow(t.StudentTransportId, t.StudentId, t.AcademicYearId, t.StartDate, t.EndDate,
                                         _db.LutStatus.Any(s => s.Sid == t.StatusId && s.Sname == Active), y.StartDate, y.EndDate)).ToListAsync(ct);
            var buses = await _db.StudentTransportVehicles.AsNoTracking().Where(h => h.SchoolId == schoolId)
                .Select(h => new EarningBusRow(h.StudentTransportId, h.FromDate, h.VehicleId)).ToListAsync(ct);
            return (assignments, buses);
        }

        public async Task<List<EarningExpenseRow>> GetExpensesAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct) =>
            await (from x in _db.SchoolExpenses.AsNoTracking()
                   where x.SchoolId == schoolId && x.Status == Active && x.EntryDate >= @from && x.EntryDate <= to
                   join c in _db.FinanceCategories.AsNoTracking() on x.CategoryId equals c.CategoryId
                   where c.SchoolId == schoolId && (x.VehicleId != null || c.IsTransport)
                   orderby x.EntryDate, x.EntryId
                   select new EarningExpenseRow(x.VehicleId, x.EntryDate, x.VoucherNumber, c.CategoryName, x.Description, x.Amount)).ToListAsync(ct);

        public async Task<List<EarningSalaryRow>> GetDriverSalariesAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct)
        {
            int first = from.Year * 12 + from.Month, last = to.Year * 12 + to.Month;
            var rows = await (from p in _db.SalaryPayments.AsNoTracking()
                              where p.SchoolId == schoolId && p.Status == Active && p.PeriodYear * 12 + p.PeriodMonth >= first && p.PeriodYear * 12 + p.PeriodMonth <= last
                                    && (p.VehicleId != null || _db.Drivers.Any(d => d.SchoolId == schoolId && d.DriverId == p.EmployeeId))
                              orderby p.PeriodYear, p.PeriodMonth, p.SalaryPaymentId
                              select new { p.VehicleId, p.EmployeeId, p.EmployeeNameSnapshot, p.PeriodMonth, p.PeriodYear, p.Amount }).ToListAsync(ct);
            return rows.Select(p => new EarningSalaryRow(p.VehicleId, p.EmployeeId, p.EmployeeNameSnapshot ?? p.EmployeeId, p.PeriodMonth, p.PeriodYear, p.Amount)).ToList();
        }

        public async Task<Dictionary<string, string>> GetStudentNamesAsync(string schoolId, IReadOnlyCollection<string> studentIds, CancellationToken ct) =>
            (await _db.Students.AsNoTracking().Where(s => s.SchoolId == schoolId && studentIds.Contains(s.StudentId))
                .Select(s => new { s.StudentId, s.FirstName, s.MiddleName, s.LastName }).ToListAsync(ct))
                .ToDictionary(s => s.StudentId, s => string.Join(' ', new[] { s.FirstName, s.MiddleName, s.LastName }.Where(p => !string.IsNullOrWhiteSpace(p))));
    }
}
