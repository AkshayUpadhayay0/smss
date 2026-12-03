using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class LateFeeRepository : ILateFeeRepository
    {
        private readonly dbContext _db;
        public LateFeeRepository(dbContext db) => _db = db;

        private static NpgsqlParameter P(string n, NpgsqlDbType t, object? v) => new(n, t) { Value = v ?? DBNull.Value };

        public async Task<List<LateFeeVersionRow>> GetVersionsAsync(string schoolId, CancellationToken ct)
        {
            var versions = await _db.Database.SqlQueryRaw<LateFeeVersionRow>(@"
SELECT v.version_id AS ""VersionId"", v.effective_from AS ""EffectiveFrom"", v.is_enabled AS ""IsEnabled"", v.rule_type AS ""RuleType"", v.amount AS ""Amount"", v.percent AS ""Percent"", v.grace_days AS ""GraceDays"",
       v.cap_per_due AS ""CapPerDue"", v.tax_applies AS ""TaxApplies"", v.created_at AS ""CreatedAt"", u.org_user_id AS ""CreatedByName""
  FROM public.tb_school_late_fee_rule_versions v LEFT JOIN public.tb_users u ON u.user_id = v.created_by
 WHERE v.school_id = @school ORDER BY v.effective_from, v.version_id", P("school", NpgsqlDbType.Varchar, schoolId)).ToListAsync(ct);
            var types = await _db.Database.SqlQueryRaw<LateFeeVersionTypeRow>(@"SELECT version_id AS ""VersionId"", fee_type_id AS ""FeeTypeId"" FROM public.tb_school_late_fee_rule_version_types WHERE school_id = @school",
                P("school", NpgsqlDbType.Varchar, schoolId)).ToListAsync(ct);
            var byVersion = types.ToLookup(t => t.VersionId, t => t.FeeTypeId);
            foreach (var v in versions) v.FeeTypeIds = byVersion[v.VersionId].ToHashSet();
            return versions;
        }

        public async Task<long> AddVersionAsync(string schoolId, long userId, LateFeeVersionRow v, CancellationToken ct)
        {
            await using var tx = await _db.Database.BeginTransactionAsync(ct);
            var id = (await _db.Database.SqlQueryRaw<long>(@"
INSERT INTO public.tb_school_late_fee_rule_versions (school_id, effective_from, is_enabled, rule_type, amount, percent, grace_days, cap_per_due, tax_applies, created_by)
VALUES (@school, @from, @enabled, @type, @amount, @percent, @grace, @cap, @tax, @by) RETURNING version_id AS ""Value""",
                P("school", NpgsqlDbType.Varchar, schoolId), P("from", NpgsqlDbType.Date, v.EffectiveFrom), P("enabled", NpgsqlDbType.Boolean, v.IsEnabled), P("type", NpgsqlDbType.Varchar, v.RuleType),
                P("amount", NpgsqlDbType.Numeric, v.Amount), P("percent", NpgsqlDbType.Numeric, v.Percent), P("grace", NpgsqlDbType.Integer, v.GraceDays), P("cap", NpgsqlDbType.Numeric, v.CapPerDue),
                P("tax", NpgsqlDbType.Boolean, v.TaxApplies), P("by", NpgsqlDbType.Bigint, userId)).ToListAsync(ct)).Single();
            // only this school's fee types can ever be attached (the service has already refused any other id)
            await _db.Database.ExecuteSqlRawAsync(@"INSERT INTO public.tb_school_late_fee_rule_version_types (version_id, school_id, fee_type_id)
SELECT @version, @school, fee_type_id FROM public.tb_fee_types WHERE school_id = @school AND fee_type_id = ANY(@ids)",
                new object[] { P("version", NpgsqlDbType.Bigint, id), P("school", NpgsqlDbType.Varchar, schoolId), new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Bigint) { Value = v.FeeTypeIds.ToArray() } }, ct);
            await tx.CommitAsync(ct);
            return id;
        }

        public async Task<LateFeeVersionDelete> DeleteFutureVersionAsync(string schoolId, long userId, long versionId, DateOnly today, CancellationToken ct)
        {
            await using var tx = await _db.Database.BeginTransactionAsync(ct);
            var from = await _db.Database.SqlQueryRaw<DateOnly>(@"SELECT effective_from AS ""Value"" FROM public.tb_school_late_fee_rule_versions WHERE school_id = @school AND version_id = @id FOR UPDATE",
                P("school", NpgsqlDbType.Varchar, schoolId), P("id", NpgsqlDbType.Bigint, versionId)).ToListAsync(ct);
            if (from.Count == 0) return LateFeeVersionDelete.NotFound;
            if (from[0] <= today) return LateFeeVersionDelete.AlreadyEffective;
            await _db.Database.ExecuteSqlRawAsync(@"
INSERT INTO public.tb_school_late_fee_rule_version_audit (school_id, version_id, action, details, done_by)
SELECT v.school_id, v.version_id, 'DELETED',
       to_jsonb(v) || jsonb_build_object('fee_type_ids', (SELECT coalesce(jsonb_agg(t.fee_type_id ORDER BY t.fee_type_id), jsonb_build_array()) FROM public.tb_school_late_fee_rule_version_types t WHERE t.version_id = v.version_id)), @by
  FROM public.tb_school_late_fee_rule_versions v WHERE v.school_id = @school AND v.version_id = @id;
DELETE FROM public.tb_school_late_fee_rule_versions WHERE school_id = @school AND version_id = @id",
                new object[] { P("school", NpgsqlDbType.Varchar, schoolId), P("id", NpgsqlDbType.Bigint, versionId), P("by", NpgsqlDbType.Bigint, userId) }, ct);
            await tx.CommitAsync(ct);
            return LateFeeVersionDelete.Deleted;
        }

        public async Task<LateFeeYearLimits> GetYearLimitsAsync(string schoolId, DateOnly date, CancellationToken ct) =>
            (await _db.Database.SqlQueryRaw<LateFeeYearLimits>(@"
SELECT (SELECT min(y.start_date) FROM public.tb_academic_years y JOIN public.lut_status s ON s.sid = y.status_id AND s.sname = 'Active' WHERE y.school_id = @school AND y.closed_at IS NULL) AS ""OldestOpenStart"",
       (SELECT y.year_name FROM public.tb_academic_years y WHERE y.school_id = @school AND y.closed_at IS NOT NULL AND @date BETWEEN y.start_date AND y.end_date ORDER BY y.start_date LIMIT 1) AS ""ClosedYearName""",
                P("school", NpgsqlDbType.Varchar, schoolId), P("date", NpgsqlDbType.Date, date)).ToListAsync(ct)).Single();

        public Task<List<LateFeeOverdueRow>> ListOverdueAsync(string schoolId, DateOnly from, DateOnly today, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LateFeeOverdueRow>(@"
SELECT d.fee_due_id AS ""FeeDueId"", d.student_id AS ""StudentId"", d.due_date AS ""DueDate"", d.amount_due - d.amount_paid AS ""Outstanding"", i.fee_type_id AS ""FeeTypeId""
  FROM public.tb_student_fee_dues d
  JOIN public.tb_student_fee_items i ON i.student_fee_item_id = d.student_fee_item_id AND i.school_id = @school
 WHERE d.school_id = @school AND d.amount_due > d.amount_paid AND d.due_date >= @from AND d.due_date < @today",
                P("school", NpgsqlDbType.Varchar, schoolId), P("from", NpgsqlDbType.Date, from), P("today", NpgsqlDbType.Date, today)).ToListAsync(ct);

        public Task<List<LateFeeTypeRow>> ListFeeTypesAsync(string schoolId, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LateFeeTypeRow>(@"SELECT fee_type_id AS ""FeeTypeId"", fee_type_name AS ""Name"", isactive AS ""IsActive"" FROM public.tb_fee_types WHERE school_id = @school ORDER BY fee_type_name",
                P("school", NpgsqlDbType.Varchar, schoolId)).ToListAsync(ct);

        public async Task<bool> StudentExistsAsync(string schoolId, string studentId, CancellationToken ct) =>
            (await _db.Database.SqlQueryRaw<int>(@"SELECT count(*)::int AS ""Value"" FROM public.tb_students WHERE school_id = @school AND student_id = @student",
                P("school", NpgsqlDbType.Varchar, schoolId), P("student", NpgsqlDbType.Varchar, studentId)).ToListAsync(ct)).Single() > 0;

        private const string DueSelect = @"
SELECT d.fee_due_id AS ""FeeDueId"", d.due_date AS ""DueDate"", d.amount_due AS ""AmountDue"", d.amount_paid AS ""AmountPaid"", ft.fee_type_name AS ""FeeTypeName"", ft.fee_type_id AS ""FeeTypeId""
  FROM public.tb_student_fee_dues d
  JOIN public.tb_student_fee_items i ON i.student_fee_item_id = d.student_fee_item_id AND i.school_id = @school
  JOIN public.tb_fee_types ft ON ft.fee_type_id = i.fee_type_id AND ft.school_id = @school
 WHERE d.school_id = @school AND d.student_id = @student";

        public Task<List<LateFeeDueRow>> ListOutstandingDuesAsync(string schoolId, string studentId, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LateFeeDueRow>(DueSelect + " AND d.amount_due > d.amount_paid ORDER BY d.due_date, d.fee_due_id", P("school", NpgsqlDbType.Varchar, schoolId), P("student", NpgsqlDbType.Varchar, studentId)).ToListAsync(ct);

        public Task<List<LateFeeDueRow>> GetDuesAsync(string schoolId, string studentId, IReadOnlyCollection<long> dueIds, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<LateFeeDueRow>(DueSelect + " AND d.fee_due_id = ANY(@ids) ORDER BY d.due_date, d.fee_due_id", P("school", NpgsqlDbType.Varchar, schoolId), P("student", NpgsqlDbType.Varchar, studentId),
                new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Bigint) { Value = dueIds.ToArray() }).ToListAsync(ct);

        public Task<List<LateFeeCollectedRow>> GetCollectedAsync(string schoolId, IReadOnlyCollection<long> dueIds, CancellationToken ct) =>
            dueIds.Count == 0 ? Task.FromResult(new List<LateFeeCollectedRow>()) :
            _db.Database.SqlQueryRaw<LateFeeCollectedRow>(@"
SELECT l.fee_due_id AS ""FeeDueId"", sum(l.amount) AS ""Amount""
  FROM public.tb_fee_payment_late_fees l JOIN public.tb_fee_payments p ON p.payment_id = l.payment_id AND p.school_id = l.school_id
 WHERE l.school_id = @school AND l.fee_due_id = ANY(@ids) AND p.status = 'Active' GROUP BY l.fee_due_id",
                P("school", NpgsqlDbType.Varchar, schoolId), new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Bigint) { Value = dueIds.ToArray() }).ToListAsync(ct);

        public async Task InsertPaymentLateFeesAsync(string schoolId, long paymentId, IReadOnlyList<LateFeeRowWrite> rows, CancellationToken ct)
        {
            foreach (var r in rows)
                await _db.Database.ExecuteSqlRawAsync(@"
INSERT INTO public.tb_fee_payment_late_fees (school_id, payment_id, fee_due_id, amount, days_late, days_charged, base_amount, computed_total, already_collected, rule_type, rule_amount, rule_percent, grace_days, cap_per_due, rule_version_id)
VALUES (@school, @payment, @due, @amount, @late, @charged, @base, @total, @already, @type, @ramount, @rpercent, @grace, @cap, @version)",
                    new object[]
                    {
                        P("school", NpgsqlDbType.Varchar, schoolId), P("payment", NpgsqlDbType.Bigint, paymentId), P("due", NpgsqlDbType.Bigint, r.FeeDueId), P("amount", NpgsqlDbType.Numeric, r.Amount),
                        P("late", NpgsqlDbType.Integer, r.DaysLate), P("charged", NpgsqlDbType.Integer, r.DaysCharged), P("base", NpgsqlDbType.Numeric, r.BaseAmount), P("total", NpgsqlDbType.Numeric, r.ComputedTotal),
                        P("already", NpgsqlDbType.Numeric, r.AlreadyCollected), P("type", NpgsqlDbType.Varchar, r.RuleType), P("ramount", NpgsqlDbType.Numeric, r.RuleAmount), P("rpercent", NpgsqlDbType.Numeric, r.RulePercent),
                        P("grace", NpgsqlDbType.Integer, r.GraceDays), P("cap", NpgsqlDbType.Numeric, r.CapPerDue), P("version", NpgsqlDbType.Bigint, r.RuleVersionId),
                    }, ct);
        }

        public Task<List<PaymentLateFeeLineRow>> GetPaymentLateFeeLinesAsync(string schoolId, IReadOnlyCollection<long> paymentIds, CancellationToken ct) =>
            paymentIds.Count == 0 ? Task.FromResult(new List<PaymentLateFeeLineRow>()) :
            _db.Database.SqlQueryRaw<PaymentLateFeeLineRow>(@"
SELECT l.payment_id AS ""PaymentId"", l.fee_due_id AS ""FeeDueId"", COALESCE(NULLIF(btrim(a.fee_type_name_snapshot), ''), ft.fee_type_name) AS ""FeeTypeName"", d.due_date AS ""DueDate"",
       l.days_late AS ""DaysLate"", l.days_charged AS ""DaysCharged"", l.base_amount AS ""BaseAmount"", l.amount AS ""Amount""
  FROM public.tb_fee_payment_late_fees l
  JOIN public.tb_student_fee_dues d ON d.fee_due_id = l.fee_due_id AND d.school_id = l.school_id
  JOIN public.tb_student_fee_items i ON i.student_fee_item_id = d.student_fee_item_id
  JOIN public.tb_fee_types ft ON ft.fee_type_id = i.fee_type_id
  LEFT JOIN public.tb_fee_payment_allocations a ON a.payment_id = l.payment_id AND a.fee_due_id = l.fee_due_id
 WHERE l.school_id = @school AND l.payment_id = ANY(@ids) ORDER BY l.payment_id, d.due_date, l.fee_due_id",
                P("school", NpgsqlDbType.Varchar, schoolId), new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Bigint) { Value = paymentIds.ToArray() }).ToListAsync(ct);

        public async Task<LateFeeTaxRow?> GetTaxTypeAsync(string schoolId, long taxTypeId, CancellationToken ct) =>
            (await _db.Database.SqlQueryRaw<LateFeeTaxRow>(@"SELECT tax_name AS ""Name"", rate_percent AS ""RatePercent"", is_active AS ""IsActive"" FROM public.tb_tax_types WHERE school_id = @school AND tax_type_id = @id",
                P("school", NpgsqlDbType.Varchar, schoolId), P("id", NpgsqlDbType.Bigint, taxTypeId)).ToListAsync(ct)).FirstOrDefault();
    }
}
