using Microsoft.EntityFrameworkCore;

namespace smss_api_db_layer.context
{
    public static class SchoolFinanceLock
    {
        /// <summary>One finance write per school at a time, until the transaction ends. A different key from the fee receipt lock: finance never queues fee collection.</summary>
        public static Task LockSchoolFinanceAsync(this dbContext db, string schoolId, CancellationToken ct)
        {
            var key = "finance-voucher:" + schoolId;
            return db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
        }
    }
}
