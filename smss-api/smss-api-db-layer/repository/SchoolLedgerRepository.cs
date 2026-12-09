using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using NpgsqlTypes;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class SchoolLedgerRepository : ISchoolLedgerRepository
    {
        private readonly dbContext _db;
        public SchoolLedgerRepository(dbContext db) => _db = db;

        // The ONE definition of "a school's money in and out": a read over the source tables, nothing is copied.
        // A fee receipt gives up to three lines (fee, late fee, tax) which add up to its amount exactly (a database CHECK on tb_fee_payments).
        // A fee refund is money OUT of its own (RFD- voucher), never a negative fee line: the fee rows above are left exactly as they were. A fee's day is the India day of the receipt. Cash transfers are not here: they are neither money in nor money out.
        private const string Ledger = @"
WITH txn AS (
    SELECT l.source_type, p.payment_id AS source_id, p.receipt_number::text AS voucher_number, (p.payment_date AT TIME ZONE 'Asia/Kolkata')::date AS txn_date,
           'IN' AS direction, l.amount, p.payment_mode::text AS payment_mode, NULL::text AS reference, NULL::bigint AS category_id, l.category_name,
           concat_ws(' ', s.first_name, s.middle_name, s.last_name) AS party, p.remarks::text AS description,
           p.status::text AS status, p.voided_at, p.void_reason::text AS void_reason, p.collected_by AS recorded_by, p.created_at
    FROM public.tb_fee_payments p
    CROSS JOIN LATERAL (VALUES ('FEE', 'Fees', p.fee_amount), ('LATE_FEE', 'Late fee', p.late_fee_amount), ('FEE_TAX', 'Tax on fees', p.tax_amount)) AS l(source_type, category_name, amount)
    LEFT JOIN public.tb_students s ON s.student_id = p.student_id AND s.school_id = p.school_id
    WHERE p.school_id = @school AND l.amount > 0
    UNION ALL
    SELECT 'SALARY', y.salary_payment_id, y.voucher_number::text, y.payment_date, 'OUT', y.amount, y.payment_mode::text, y.reference::text, NULL::bigint, 'Salary',
           concat_ws(' ', e.first_name, e.middle_name, e.last_name), 'Salary for ' || to_char(make_date(y.period_year, y.period_month, 1), 'FMMonth YYYY'),
           y.status::text, y.voided_at, y.void_reason::text, y.recorded_by, y.created_at
    FROM public.tb_salary_payments y
    LEFT JOIN public.tb_employees e ON e.employee_id = y.employee_id AND e.school_id = y.school_id
    WHERE y.school_id = @school
    UNION ALL
    SELECT 'REFUND', r.refund_id, r.voucher_number::text, r.refund_date, 'OUT', r.amount, r.payment_mode::text, r.reference::text, NULL::bigint, 'Fee refund',
           concat_ws(' ', s.first_name, s.middle_name, s.last_name), r.reason::text, r.status::text, r.voided_at, r.void_reason::text, r.recorded_by, r.created_at
    FROM public.tb_fee_refunds r
    LEFT JOIN public.tb_students s ON s.student_id = r.student_id AND s.school_id = r.school_id
    WHERE r.school_id = @school
    UNION ALL
    SELECT 'EXPENSE', x.expense_id, x.voucher_number::text, x.expense_date, 'OUT', x.amount, x.payment_mode::text, x.reference::text, x.category_id, c.category_name::text,
           x.paid_to::text, x.description::text, x.status::text, x.voided_at, x.void_reason::text, x.recorded_by, x.created_at
    FROM public.tb_school_expenses x
    JOIN public.tb_finance_categories c ON c.category_id = x.category_id AND c.school_id = x.school_id
    WHERE x.school_id = @school
    UNION ALL
    SELECT 'INCOME', i.income_id, i.voucher_number::text, i.income_date, 'IN', i.amount, i.payment_mode::text, i.reference::text, i.category_id, c.category_name::text,
           i.received_from::text, i.description::text, i.status::text, i.voided_at, i.void_reason::text, i.recorded_by, i.created_at
    FROM public.tb_school_incomes i
    JOIN public.tb_finance_categories c ON c.category_id = i.category_id AND c.school_id = i.school_id
    WHERE i.school_id = @school
),
picked AS (
    SELECT * FROM txn
    WHERE txn_date BETWEEN @from AND @to
      AND (@type IS NULL OR source_type = @type)
      AND (@direction IS NULL OR direction = @direction)
      AND (@mode IS NULL OR payment_mode = @mode)
      AND (@category IS NULL OR category_id = @category)
      AND (@search IS NULL OR voucher_number ILIKE @search OR party ILIKE @search OR description ILIKE @search OR reference ILIKE @search OR category_name ILIKE @search)
)
";

        private static NpgsqlParameter P(string name, NpgsqlDbType type, object? value) => new(name, type) { Value = value ?? DBNull.Value };

        private static object[] Parameters(string schoolId, LedgerFilter f, params NpgsqlParameter[] more)
        {
            var like = f.Search == null ? null : "%" + f.Search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            var all = new List<object>
            {
                P("school", NpgsqlDbType.Varchar, schoolId), P("from", NpgsqlDbType.Date, f.From), P("to", NpgsqlDbType.Date, f.To), P("type", NpgsqlDbType.Text, f.Type),
                P("direction", NpgsqlDbType.Text, f.Direction), P("mode", NpgsqlDbType.Text, f.PaymentMode), P("category", NpgsqlDbType.Bigint, f.CategoryId), P("search", NpgsqlDbType.Text, like)
            };
            all.AddRange(more);
            return all.ToArray();
        }

        public Task<List<LedgerRow>> GetRowsAsync(string schoolId, LedgerFilter filter, int skip, int take, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LedgerRow>(Ledger + @"
SELECT source_type AS ""SourceType"", source_id AS ""SourceId"", voucher_number AS ""VoucherNumber"", txn_date AS ""TxnDate"", direction AS ""Direction"", amount AS ""Amount"",
       payment_mode AS ""PaymentMode"", reference AS ""Reference"", category_name AS ""CategoryName"", NULLIF(party, '') AS ""Party"", description AS ""Description"",
       status AS ""Status"", voided_at AS ""VoidedAt"", void_reason AS ""VoidReason"", recorded_by AS ""RecordedBy""
FROM picked
WHERE (@voided OR status = 'Active')
ORDER BY txn_date DESC, created_at DESC, source_type, source_id DESC
OFFSET @skip LIMIT @take",
                Parameters(schoolId, filter, P("voided", NpgsqlDbType.Boolean, filter.IncludeVoided), P("skip", NpgsqlDbType.Integer, skip), P("take", NpgsqlDbType.Integer, take))).ToListAsync(ct);

        public async Task<int> CountRowsAsync(string schoolId, LedgerFilter filter, CancellationToken ct) =>
            (await _db.Database.SqlQueryRaw<int>(Ledger + @"SELECT count(*)::int AS ""Value"" FROM picked WHERE (@voided OR status = 'Active')",
                Parameters(schoolId, filter, P("voided", NpgsqlDbType.Boolean, filter.IncludeVoided))).ToListAsync(ct))[0];

        public Task<List<LedgerTotal>> GetTotalsAsync(string schoolId, LedgerFilter filter, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LedgerTotal>(Ledger + @"
SELECT source_type AS ""SourceType"", direction AS ""Direction"", payment_mode AS ""PaymentMode"", SUM(amount) AS ""Amount"", count(*)::int AS ""Count""
FROM picked WHERE status = 'Active'
GROUP BY source_type, direction, payment_mode", Parameters(schoolId, filter)).ToListAsync(ct);

        public async Task<int> CountVoidedAfterAsync(string schoolId, LedgerFilter filter, CancellationToken ct) =>
            (await _db.Database.SqlQueryRaw<int>(Ledger + @"SELECT count(*)::int AS ""Value"" FROM picked WHERE status = 'Voided' AND (voided_at AT TIME ZONE 'Asia/Kolkata')::date > @to",
                Parameters(schoolId, filter)).ToListAsync(ct))[0];

        public Task<List<LedgerMonthTotal>> GetMonthlyTotalsAsync(string schoolId, LedgerFilter filter, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LedgerMonthTotal>(Ledger + @"
SELECT date_trunc('month', txn_date)::date AS ""Month"", source_type AS ""SourceType"", category_name AS ""CategoryName"", SUM(amount) AS ""Amount"", count(*)::int AS ""Count""
FROM picked WHERE status = 'Active'
GROUP BY 1, 2, 3", Parameters(schoolId, filter)).ToListAsync(ct);

        public Task<List<DateOnly>> GetVoidedInLaterMonthAsync(string schoolId, LedgerFilter filter, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<DateOnly>(Ledger + @"
SELECT date_trunc('month', txn_date)::date AS ""Value""
FROM picked
WHERE status = 'Voided' AND date_trunc('month', voided_at AT TIME ZONE 'Asia/Kolkata') > date_trunc('month', txn_date::timestamp)
GROUP BY CASE WHEN source_type IN ('LATE_FEE', 'FEE_TAX') THEN 'FEE' ELSE source_type END, source_id, txn_date", Parameters(schoolId, filter)).ToListAsync(ct);

        public Task<TbAcademicYears?> GetAcademicYearAsync(string schoolId, long? academicYearId, CancellationToken ct) =>
            _db.AcademicYears.AsNoTracking().FirstOrDefaultAsync(y => y.SchoolId == schoolId && (academicYearId == null ? y.IsCurrent : y.AcademicYearId == academicYearId), ct);

        public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct) => _db.Database.BeginTransactionAsync(ct);
        public Task LockFinanceAsync(string schoolId, CancellationToken ct) => _db.LockSchoolFinanceAsync(schoolId, ct);

        public Task<TbSchoolFinanceSettings?> GetSettingsAsync(string schoolId, CancellationToken ct) => _db.SchoolFinanceSettings.FirstOrDefaultAsync(s => s.SchoolId == schoolId, ct);
        public async Task AddSettingsAsync(TbSchoolFinanceSettings settings, CancellationToken ct) => await _db.SchoolFinanceSettings.AddAsync(settings, ct);

        public Task<TbCashTransfer?> GetTransferAsync(string schoolId, long transferId, CancellationToken ct) =>
            _db.CashTransfers.FirstOrDefaultAsync(t => t.SchoolId == schoolId && t.TransferId == transferId, ct);

        public Task<TbCashTransfer?> GetTransferByRequestAsync(string schoolId, Guid requestId, CancellationToken ct) =>
            _db.CashTransfers.AsNoTracking().FirstOrDefaultAsync(t => t.SchoolId == schoolId && t.RequestId == requestId, ct);

        public Task<List<TbCashTransfer>> GetTransfersAsync(string schoolId, DateOnly from, DateOnly to, CancellationToken ct) =>
            _db.CashTransfers.AsNoTracking().Where(t => t.SchoolId == schoolId && t.TransferDate >= from && t.TransferDate <= to)
                .OrderBy(t => t.TransferDate).ThenBy(t => t.TransferId).ToListAsync(ct);

        public async Task<int> GetMaxTransferSequenceAsync(string schoolId, string prefix, CancellationToken ct)
        {
            var last = await _db.CashTransfers.AsNoTracking().Where(t => t.SchoolId == schoolId && t.VoucherNumber.StartsWith(prefix))
                .OrderByDescending(t => t.VoucherNumber.Length).ThenByDescending(t => t.VoucherNumber).Select(t => t.VoucherNumber).FirstOrDefaultAsync(ct);
            return last != null && int.TryParse(last[prefix.Length..], out var n) ? n : 0;
        }

        public async Task AddTransferAsync(TbCashTransfer transfer, CancellationToken ct) => await _db.CashTransfers.AddAsync(transfer, ct);

        public Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct) =>
            _db.Users.AsNoTracking().Where(u => userIds.Contains(u.UserId)).ToDictionaryAsync(u => u.UserId, u => u.DisplayName ?? u.OrgUserId ?? "", ct);

        public Task<int> SaveChangesAsync(CancellationToken ct) => _db.SaveChangesAsync(ct);
    }
}
