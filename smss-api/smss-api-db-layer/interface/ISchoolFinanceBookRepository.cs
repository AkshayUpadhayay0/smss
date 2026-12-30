using Microsoft.EntityFrameworkCore.Storage;
using smss_api_db_layer.entity;

namespace smss_api_db_layer.@interface
{
    public record FinanceEntryFilter(DateOnly? From, DateOnly? To, long? CategoryId, string? PaymentMode, string? Status, string? Search);

    public record FinanceVehicleRef(long VehicleId, string VehicleLabel, string RegistrationNumber, bool IsActive);

    /// <summary>Categories, expenses, other income and bill files. Every method takes the school (from the token) and filters by it.</summary>
    public interface ISchoolFinanceBookRepository
    {
        Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct);
        Task LockFinanceAsync(string schoolId, CancellationToken ct);

        Task<List<TbFinanceCategory>> GetCategoriesAsync(string schoolId, string kind, CancellationToken ct);
        Task<TbFinanceCategory?> GetCategoryAsync(string schoolId, long categoryId, CancellationToken ct);
        Task<bool> CategoryNameExistsAsync(string schoolId, string kind, string name, long? exceptId, CancellationToken ct);
        Task AddCategoriesAsync(IEnumerable<TbFinanceCategory> categories, CancellationToken ct);

        Task<TEntry?> GetEntryAsync<TEntry>(string schoolId, long entryId, CancellationToken ct) where TEntry : TbFinanceEntry;
        Task<TEntry?> GetEntryByRequestAsync<TEntry>(string schoolId, Guid requestId, CancellationToken ct) where TEntry : TbFinanceEntry;
        Task<(List<TEntry> Items, int Count, decimal ActiveTotal)> GetEntriesAsync<TEntry>(string schoolId, FinanceEntryFilter filter, int skip, int take, CancellationToken ct) where TEntry : TbFinanceEntry;
        Task<int> GetMaxVoucherSequenceAsync<TEntry>(string schoolId, string prefix, CancellationToken ct) where TEntry : TbFinanceEntry;
        Task AddEntryAsync<TEntry>(TEntry entry, CancellationToken ct) where TEntry : TbFinanceEntry;

        Task<List<TbFinanceAttachment>> GetAttachmentsAsync(string schoolId, IReadOnlyCollection<long> expenseIds, CancellationToken ct);
        Task<TbFinanceAttachment?> GetAttachmentAsync(string schoolId, long expenseId, long attachmentId, CancellationToken ct);
        Task AddAttachmentAsync(TbFinanceAttachment attachment, CancellationToken ct);

        /// <summary>The school's vehicles, retired ones too: an old bill may be for one.</summary>
        Task<List<FinanceVehicleRef>> GetVehiclesAsync(string schoolId, CancellationToken ct);

        Task<string?> GetSchoolCodeAsync(string schoolId, CancellationToken ct);
        Task<Dictionary<long, string>> GetUserNamesAsync(IReadOnlyCollection<long> userIds, CancellationToken ct);
        Task<int> SaveChangesAsync(CancellationToken ct);
    }
}
