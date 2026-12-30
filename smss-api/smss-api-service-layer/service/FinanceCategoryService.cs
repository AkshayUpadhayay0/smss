using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// A school's own expense and income categories. A new school gets the suggested names at registration; a school that has none of a kind
    /// (registered before this existed) gets them the first time the kind is asked for. Categories are renamed or switched off, never deleted.
    /// </summary>
    public class FinanceCategoryService : IFinanceCategoryService
    {
        private const string DuplicateMessage = "A category with this name already exists.";
        private readonly ISchoolFinanceBookRepository _repo;
        private readonly ILogger<FinanceCategoryService> _logger;

        public FinanceCategoryService(ISchoolFinanceBookRepository repo, ILogger<FinanceCategoryService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<List<FinanceCategoryDto>>> GetAsync(string? schoolId, string? kind, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<FinanceCategoryDto>>(400, TenantMessages.NoSchool, null);
            if (FinanceRules.CanonicalKind(kind) is not { } k) return Result<List<FinanceCategoryDto>>(400, "Kind must be EXPENSE or INCOME.", null);
            try
            {
                if ((await _repo.GetCategoriesAsync(schoolId, k, ct)).Count == 0) await AddSuggestedAsync(schoolId, k, ct);
                return Result(200, "Successfully fetched", (await _repo.GetCategoriesAsync(schoolId, k, ct)).Select(Map).ToList());
            }
            catch (Exception ex) { return Error<List<FinanceCategoryDto>>(ex, "fetching finance categories"); }
        }

        public async Task<ApiResponse<FinanceCategoryDto>> CreateAsync(string? schoolId, FinanceCategoryRequest request, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceCategoryDto>(400, TenantMessages.NoSchool, null);
            if (FinanceRules.CanonicalKind(request.Kind) is not { } kind) return Result<FinanceCategoryDto>(400, "Kind must be EXPENSE or INCOME.", null);
            var name = request.CategoryName?.Trim() ?? "";
            if (name.Length == 0) return Result<FinanceCategoryDto>(400, "Category name is required.", null);
            if (kind == FinanceRules.Expense && FinanceRules.IsSalaryName(name)) return Result<FinanceCategoryDto>(400, FinanceRules.SalaryCategoryMessage, null);
            try
            {
                // a school that adds its own category first still gets the suggestions
                if ((await _repo.GetCategoriesAsync(schoolId, kind, ct)).Count == 0) await AddSuggestedAsync(schoolId, kind, ct);
                if (await _repo.CategoryNameExistsAsync(schoolId, kind, name, null, ct)) return Result<FinanceCategoryDto>(409, DuplicateMessage, null);
                var now = DateTime.UtcNow;
                var category = new TbFinanceCategory { SchoolId = schoolId, Kind = kind, CategoryName = name, IsActive = true, CreatedAt = now, UpdatedAt = now };
                await _repo.AddCategoriesAsync(new[] { category }, ct);
                await _repo.SaveChangesAsync(ct);
                return Result(201, "Category added.", Map(category));
            }
            catch (DbUpdateException ex) when ((ex.InnerException as PostgresException)?.SqlState == PostgresErrorCodes.UniqueViolation) { return Result<FinanceCategoryDto>(409, DuplicateMessage, null); }
            catch (Exception ex) { return Error<FinanceCategoryDto>(ex, "adding a finance category"); }
        }

        public async Task<ApiResponse<FinanceCategoryDto>> RenameAsync(string? schoolId, long categoryId, FinanceCategoryRequest request, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceCategoryDto>(400, TenantMessages.NoSchool, null);
            var name = request.CategoryName?.Trim() ?? "";
            if (name.Length == 0) return Result<FinanceCategoryDto>(400, "Category name is required.", null);
            try
            {
                var category = await _repo.GetCategoryAsync(schoolId, categoryId, ct);
                if (category == null) return Result<FinanceCategoryDto>(404, "Category not found.", null);
                if (category.Kind == FinanceRules.Expense && FinanceRules.IsSalaryName(name)) return Result<FinanceCategoryDto>(400, FinanceRules.SalaryCategoryMessage, null);
                if (await _repo.CategoryNameExistsAsync(schoolId, category.Kind, name, categoryId, ct)) return Result<FinanceCategoryDto>(409, DuplicateMessage, null);
                category.CategoryName = name;
                category.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                return Result(200, "Category saved.", Map(category));
            }
            catch (DbUpdateException ex) when ((ex.InnerException as PostgresException)?.SqlState == PostgresErrorCodes.UniqueViolation) { return Result<FinanceCategoryDto>(409, DuplicateMessage, null); }
            catch (Exception ex) { return Error<FinanceCategoryDto>(ex, "renaming a finance category"); }
        }

        public async Task<ApiResponse<FinanceCategoryDto>> ToggleStatusAsync(string? schoolId, long categoryId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceCategoryDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var category = await _repo.GetCategoryAsync(schoolId, categoryId, ct);
                if (category == null) return Result<FinanceCategoryDto>(404, "Category not found.", null);
                category.IsActive = !category.IsActive;
                category.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                return Result(200, category.IsActive ? "Category activated." : "Category deactivated.", Map(category));
            }
            catch (Exception ex) { return Error<FinanceCategoryDto>(ex, "changing a finance category"); }
        }

        public async Task<ApiResponse<FinanceCategoryDto>> ToggleTransportAsync(string? schoolId, long categoryId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceCategoryDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var category = await _repo.GetCategoryAsync(schoolId, categoryId, ct);
                if (category == null) return Result<FinanceCategoryDto>(404, "Category not found.", null);
                if (category.Kind != FinanceRules.Expense) return Result<FinanceCategoryDto>(400, "Only an expense category can be a transport category.", null);
                category.IsTransport = !category.IsTransport;
                category.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                return Result(200, category.IsTransport ? "Marked as a transport category." : "No longer a transport category.", Map(category));
            }
            catch (Exception ex) { return Error<FinanceCategoryDto>(ex, "changing a finance category"); }
        }

        private async Task AddSuggestedAsync(string schoolId, string kind, CancellationToken ct)
        {
            await using var tx = await _repo.BeginTransactionAsync(ct);
            await _repo.LockFinanceAsync(schoolId, ct);   // two first visits at once add them once
            if ((await _repo.GetCategoriesAsync(schoolId, kind, ct)).Count > 0) return;
            await _repo.AddCategoriesAsync(FinanceRules.Suggested(schoolId, kind, DateTime.UtcNow), ct);
            await _repo.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }

        private static FinanceCategoryDto Map(TbFinanceCategory c) => new() { CategoryId = c.CategoryId, Kind = c.Kind, CategoryName = c.CategoryName, IsActive = c.IsActive, IsTransport = c.IsTransport };

        private static ApiResponse<T> Result<T>(int code, string message, T? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
