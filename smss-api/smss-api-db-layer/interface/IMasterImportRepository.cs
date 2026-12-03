using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    /// <summary>The school's existing master rows, for the one-shot "Import Masters" page. Every method takes the school id.</summary>
    public interface IMasterImportRepository
    {
        Task<Dictionary<string, long>> GetClassIdsByNameAsync(string schoolId, CancellationToken ct);
        /// <summary>Ids of this school's classes that already have at least one section.</summary>
        Task<HashSet<long>> GetClassIdsWithSectionsAsync(string schoolId, CancellationToken ct);
        Task<List<string>> GetSubjectNamesAsync(string schoolId, CancellationToken ct);
        Task<List<string>> GetDesignationNamesAsync(string schoolId, CancellationToken ct);
        Task<List<string>> GetDepartmentNamesAsync(string schoolId, CancellationToken ct);
        Task<List<string>> GetDocumentCodesAsync(string schoolId, CancellationToken ct);
        Task<int?> GetActiveStatusIdAsync(CancellationToken ct);

        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        /// <summary>Sets next_class_id from -> to for each pair of class NAMES of the school, only where it is still NULL and no other class already moves up to the target. Returns how many were set.</summary>
        Task<int> LinkNextClassesAsync(string schoolId, IReadOnlyList<(string From, string To)> pairs, CancellationToken ct);
        Task AddRangeAsync<T>(IEnumerable<T> entities, CancellationToken ct) where T : class;
        Task SaveChangesAsync(CancellationToken ct);
        /// <summary>Offers these classes and all their sections in the given academic year of the school (open years only).</summary>
        Task OfferInYearAsync(string schoolId, long[] classIds, long academicYearId, CancellationToken ct);
        /// <summary>The school's own year, or null (another school's year is the same null).</summary>
        Task<TbAcademicYears?> GetYearAsync(string schoolId, long academicYearId, CancellationToken ct);
    }
}
