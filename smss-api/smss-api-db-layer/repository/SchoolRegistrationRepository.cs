using Microsoft.EntityFrameworkCore;
using smss_api_db_layer.helper;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using System;
using System.Collections.Generic;
using System.Text;

namespace smss_api_db_layer.repository
{
    public class SchoolRegistrationRepository: ISchoolRegistrationRepository
    {
        private readonly dbContext _dbContext;
        public SchoolRegistrationRepository(dbContext dbContext) => _dbContext = dbContext;

        public async Task<List<TbSchools>> GetSchoolsAsync()
        {
            return await _dbContext.Schools
                .AsNoTracking()
                .OrderBy(x => x.SchoolName)
                .ToListAsync();
        }

        public async Task<TbSchools?> GetSchoolByIdAsync(string schoolId, bool track = false)
        {
            IQueryable<TbSchools> query = _dbContext.Schools
                .Include(s => s.Contacts)
                .Where(s => s.SchoolId == schoolId);

            if (!track) query = query.AsNoTracking();
            return await query.FirstOrDefaultAsync();
        }

        // Uses the school_no_seq sequence from Step 2 (needs EF Core 7+)
        public async Task<long> GetNextSchoolNumberAsync()
        {
            return await _dbContext.Database
                .SqlQuery<long>($"SELECT nextval('public.school_no_seq') AS \"Value\"")
                .SingleAsync();
        }

        // An explicit UTC range, not `created_at::date`: the ::date cast uses the database session time zone
        // (Asia/Calcutta here), which would disagree with the UTC date that goes into the school id for 5.5 hours a day.
        // "DPS" must not count "DPSX001", so the digits-only remainder is checked after the prefix match
        public async Task<int> GetSchoolCountForShortCodePrefixAsync(string prefix, CancellationToken ct)
        {
            var codes = await _dbContext.Schools.AsNoTracking()
                .Where(s => s.SchoolShortCode != null && s.SchoolShortCode.StartsWith(prefix))
                .Select(s => s.SchoolShortCode!)
                .ToListAsync(ct);
            return codes.Count(c => c.Length > prefix.Length && c.Skip(prefix.Length).All(char.IsAsciiDigit));
        }

        public Task<int> GetSchoolCountForDateAsync(DateOnly date, CancellationToken ct)
        {
            var start = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
            var end = start.AddDays(1);
            return _dbContext.Schools.AsNoTracking().CountAsync(s => s.CreatedAt >= start && s.CreatedAt < end, ct);
        }

        public async Task<long?> GetRoleIdByNameAsync(string roleName)
        {
            return await _dbContext.LutRoles
                .AsNoTracking()
                .Where(r => r.RoleName == roleName)
                .Select(r => (long?)r.RoleId)
                .FirstOrDefaultAsync();
        }

        public async Task<List<string>> GetDuplicateFieldsAsync(
            string? schoolCode, string? gstin, string? pan, string? excludeSchoolId = null, string? email = null, string? mobile = null)
        {
            var duplicates = new List<string>();
            var q = _dbContext.Schools.AsNoTracking()
                .Where(s => excludeSchoolId == null || s.SchoolId != excludeSchoolId);

            if (schoolCode != null && await q.AnyAsync(s => s.SchoolCode == schoolCode)) duplicates.Add("School code");
            if (gstin != null && await q.AnyAsync(s => s.SchoolGstin == gstin)) duplicates.Add("GSTIN");
            if (pan != null && await q.AnyAsync(s => s.SchoolPan == pan)) duplicates.Add("PAN");
            // the school's own email (case-insensitive) and mobile number; contacts are NOT compared (one owner may run several schools)
            if (email != null && await q.AnyAsync(s => s.Email != null && s.Email.ToLower() == email.ToLower())) duplicates.Add("Email");
            if (mobile != null && await q.AnyAsync(s => s.MobileNumber == mobile)) duplicates.Add("Mobile number");

            return duplicates;
        }

        // ONE transaction: school -> contacts -> user -> user role -> trial subscription, then the school's current academic year (its school_id FK needs the school row first).
        // If any step fails nothing is kept: no school without its year, no year without its school.
        public async Task AddSchoolWithAdminUserAsync(TbSchools school, TbUsers user, TbSchoolSubscription subscription, TbAcademicYears currentYear, IReadOnlyList<TbFinanceCategory> financeCategories)
        {
            await using var tx = await _dbContext.Database.BeginTransactionAsync();
            _dbContext.Schools.Add(school);   // includes school.Contacts
            _dbContext.Users.Add(user);       // includes user.UserRoles
            _dbContext.SchoolSubscriptions.Add(subscription);   // added last: its school_id FK needs the school row first
            await _dbContext.SaveChangesAsync();
            _dbContext.AcademicYears.Add(currentYear);
            _dbContext.FinanceCategories.AddRange(financeCategories);   // the school row is saved: their school_id exists
            // the school's protected Transport fee type (the one fee the transport assignment bills through); optional, so no class structure line is needed
            var stamp = DateTime.UtcNow;
            _dbContext.FeeTypes.Add(new TbFeeTypes
            {
                SchoolId = school.SchoolId, FeeTypeName = "Transport Fee", FeeTypeCode = "TRANSPORT", IsOptional = true, IsActive = true, SystemKey = FeeTypeSystemKeys.Transport,
                Description = "School bus fee, charged to each student assigned to a transport area. Managed by the system.", CreatedAt = stamp, UpdatedAt = stamp
            });
            // ordinary fee types every school charges: the school may rename, edit or deactivate them (no system key)
            _dbContext.FeeTypes.AddRange(
                new TbFeeTypes { SchoolId = school.SchoolId, FeeTypeName = "Admission Fee", FeeTypeCode = "ADMISSION", IsOptional = false, IsActive = true, CreatedAt = stamp, UpdatedAt = stamp },
                new TbFeeTypes { SchoolId = school.SchoolId, FeeTypeName = "Tuition Fee", FeeTypeCode = "TUITION", IsOptional = false, IsActive = true, CreatedAt = stamp, UpdatedAt = stamp });
            await _dbContext.SaveChangesAsync();
            await tx.CommitAsync();
        }

        // Trial length comes from the one Active row of the global pricing table
        public async Task<int?> GetActiveTrialDaysAsync()
        {
            return await _dbContext.SubscriptionPricing.AsNoTracking()
                .Where(p => p.IsActive)
                .Select(p => (int?)p.TrialDays)
                .FirstOrDefaultAsync();
        }

        // The school's admin login is the row whose login id IS the school id. Student logins carry the same school_id,
        // so filtering on school_id alone would pick an arbitrary one of them.
        public async Task<TbUsers?> GetUserBySchoolIdAsync(string schoolId, bool track = false)
        {
            IQueryable<TbUsers> query = _dbContext.Users.Where(u => u.SchoolId == schoolId && u.OrgUserId == schoolId);
            if (!track) query = query.AsNoTracking();
            return await query.FirstOrDefaultAsync();
        }

        // Matches lut_status by name + stype, e.g. ("Active", "general status") -> sid 1
        public async Task<SchoolCounts?> GetSchoolCountsAsync(string schoolId, CancellationToken ct, long? academicYearId = null)
        {
            var active = await _dbContext.LutStatus.AsNoTracking()
                .Where(x => x.Sname == "Active" && x.Stype == "general status").Select(x => (int?)x.Sid).FirstOrDefaultAsync(ct);
            if (active == null) return new SchoolCounts(0, 0, 0, 0);
            var a = active.Value;
            var employees = await _dbContext.Employees.AsNoTracking().CountAsync(x => x.SchoolId == schoolId && x.StatusId == a, ct);
            // students, classes and sections belong to the year shown (no id = the current year; no current year = none)
            var year = await _dbContext.AcademicYears.AsNoTracking()
                .Where(y => y.SchoolId == schoolId && (academicYearId == null ? y.IsCurrent : y.AcademicYearId == academicYearId))
                .Select(y => new { y.AcademicYearId, y.YearName }).FirstOrDefaultAsync(ct);
            if (year == null && academicYearId != null) return null;
            var yearId = year?.AcademicYearId;
            var students = yearId == null ? 0 : await (from e in _dbContext.StudentEnrollments.AsNoTracking().LiveForYear(_dbContext.AcademicYears)
                                                       join s in _dbContext.Students.AsNoTracking() on new { e.StudentId, e.SchoolId } equals new { s.StudentId, s.SchoolId }
                                                       where e.SchoolId == schoolId && e.AcademicYearId == yearId && e.StatusId == a && s.StatusId == a
                                                       select e.StudentId).Distinct().CountAsync(ct);
            var classes = yearId == null ? 0 : await (from c in _dbContext.Classes.AsNoTracking() join o in _dbContext.AcademicYearClasses.AsNoTracking() on c.ClassId equals o.ClassId
                                                      where c.SchoolId == schoolId && c.StatusId == a && o.AcademicYearId == yearId && o.StatusId == a select c.ClassId).CountAsync(ct);
            var sections = yearId == null ? 0 : await (from s in _dbContext.Sections.AsNoTracking() join o in _dbContext.AcademicYearSections.AsNoTracking() on s.SectionId equals o.SectionId
                                                       where s.SchoolId == schoolId && s.StatusId == a && o.AcademicYearId == yearId && o.StatusId == a select s.SectionId).CountAsync(ct);
            return new SchoolCounts(students, employees, classes, sections, year?.YearName);
        }

        public async Task<int?> GetStatusIdByNameAsync(string statusName, string statusType)
        {
            return await _dbContext.LutStatus
                .AsNoTracking()
                .Where(s => s.Sname == statusName && s.Stype == statusType)
                .Select(s => (int?)s.Sid)
                .FirstOrDefaultAsync();
        }

        // The platform's own school is the one the Super Admin's login belongs to (found by role code, like PartnerSchoolRepository.IsPlatformSchoolAsync)
        public Task<bool> IsPlatformSchoolAsync(string schoolId, CancellationToken ct = default) =>
            _dbContext.Users.AsNoTracking().AnyAsync(u => u.SchoolId == schoolId && u.UserRoles.Any(ur => _dbContext.LutRoles.Any(r => r.RoleId == ur.RoleId && r.RoleCode == "SUPER_ADMIN")), ct);

        public async Task<List<string>> FindUnusableSelectionsAsync(SchoolSelections sel, CancellationToken ct = default)
        {
            var bad = new List<string>();
            if (sel.SchoolTypeId != null && !await _dbContext.LutSchoolTypes.AsNoTracking().AnyAsync(x => x.SchoolTypeId == sel.SchoolTypeId && x.IsActive, ct)) bad.Add("School type");
            if (sel.SchoolLevelId != null && !await _dbContext.LutSchoolLevels.AsNoTracking().AnyAsync(x => x.SchoolLevelId == sel.SchoolLevelId && x.IsActive, ct)) bad.Add("School level");
            if (sel.BoardTypeId != null && !await _dbContext.LutBoardTypes.AsNoTracking().AnyAsync(x => x.BoardTypeId == sel.BoardTypeId && x.IsActive, ct)) bad.Add("Board");
            var ids = sel.ContactStatusIds.Distinct().ToList();
            if (ids.Count > 0)
            {
                var good = await _dbContext.LutStatus.AsNoTracking().Where(s => ids.Contains(s.Sid) && s.Stype == "general status").Select(s => s.Sid).ToListAsync(ct);
                if (ids.Any(i => !good.Contains(i))) bad.Add("Contact status");
            }
            return bad;
        }

        public Task<int> SaveChangesAsync() => _dbContext.SaveChangesAsync();
    }
}
