using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.repository
{
    internal static class WorkingEmployeeQuery
    {
        /// <summary>
        /// Employees who are working: the record is Active and the employment status does not block sign-in (Resigned, Terminated, Retired).
        /// A driver drives, appears on the live map and can sign in only while this holds AND the driver record itself is Active.
        /// </summary>
        public static IQueryable<TbEmployee> WorkingEmployees(this dbContext db) =>
            db.Employees.AsNoTracking().Where(e =>
                db.LutStatus.Any(s => s.Sid == e.StatusId && s.Sname == "Active" && s.Stype == "general status")
                && !db.LutEmploymentStatuses.Any(es => es.EmploymentStatusId == e.EmploymentStatusId && es.BlocksLogin));
    }
}
