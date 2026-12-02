using smss_api_db_layer.entity;
using System;
using System.Collections.Generic;
using System.Text;

namespace smss_api_db_layer.@interface
{
    public record SchoolCounts(int Students, int Employees, int Classes, int Sections);

    /// <summary>The lookup choices a school save wants checked. A null id is skipped (nothing chosen, or unchanged on an edit).</summary>
    public record SchoolSelections(long? SchoolTypeId, long? SchoolLevelId, long? BoardTypeId, IReadOnlyList<int> ContactStatusIds);

    public interface ISchoolRegistrationRepository
    {
        Task<List<TbSchools>> GetSchoolsAsync();
        Task<TbSchools?> GetSchoolByIdAsync(string schoolId, bool track = false);
        Task<long> GetNextSchoolNumberAsync();
        /// <summary>How many schools were created on this UTC date (schools are never hard-deleted, so this only grows).</summary>
        Task<int> GetSchoolCountForDateAsync(DateOnly date, CancellationToken ct);
        /// <summary>How many schools already have a short code of the form {prefix}{digits} (not scoped by date).</summary>
        Task<int> GetSchoolCountForShortCodePrefixAsync(string prefix, CancellationToken ct);
        Task<long?> GetRoleIdByNameAsync(string roleName);
        Task<List<string>> GetDuplicateFieldsAsync(string? schoolCode, string? gstin, string? pan, string? excludeSchoolId = null);
        /// <summary>Saves the school, its contacts, its admin login, its trial subscription and its current academic year in ONE transaction (all or nothing).</summary>
        Task AddSchoolWithAdminUserAsync(TbSchools school, TbUsers user, TbSchoolSubscription subscription, TbAcademicYears currentYear);
        /// <summary>trial_days of the Active subscription pricing row, or null when there is none.</summary>
        Task<int?> GetActiveTrialDaysAsync();
        /// <summary>The school's own admin login (not its students' logins).</summary>
        Task<TbUsers?> GetUserBySchoolIdAsync(string schoolId, bool track = false);
        Task<int?> GetStatusIdByNameAsync(string statusName, string statusType);
        /// <summary>Head counts of the school's Active students, employees, classes and sections (read-only; Active = lut_status 'Active' of the general status type).</summary>
        Task<SchoolCounts> GetSchoolCountsAsync(string schoolId, CancellationToken ct);
        /// <summary>True when the school is the platform's own (the Super Admin's login belongs to it). Same rule as the partner-schools guard.</summary>
        Task<bool> IsPlatformSchoolAsync(string schoolId, CancellationToken ct = default);
        /// <summary>Names of the selections that cannot be used: a school type, level or board that is not Active, or a contact status that is not a general status. Empty when all are fine.</summary>
        Task<List<string>> FindUnusableSelectionsAsync(SchoolSelections selections, CancellationToken ct = default);
        Task<int> SaveChangesAsync();
    }
}
