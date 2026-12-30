using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The school's expenses and other income. No approval step. Amount, date, mode and category are locked once saved: a mistake is voided with a
    /// reason (an entry dated in an earlier month: School Admin only) and entered again. Closed academic years play no part.
    /// </summary>
    public class FinanceEntryService : IFinanceEntryService
    {
        public const int MaxAttachments = 3;
        private readonly ISchoolFinanceBookRepository _repo;
        private readonly IFileStorageService _storage;
        private readonly ILogger<FinanceEntryService> _logger;

        public FinanceEntryService(ISchoolFinanceBookRepository repo, IFileStorageService storage, ILogger<FinanceEntryService> logger)
        {
            _repo = repo; _storage = storage; _logger = logger;
        }

        private static bool IsExpense(string kind) => kind == FinanceRules.Expense;
        private static string Noun(string kind) => IsExpense(kind) ? "Expense" : "Income";
        private static string NotFound(string kind) => Noun(kind) + " not found.";
        private const string VehicleNotFound = "The selected vehicle was not found for your school.";
        private const string VehicleOnIncome = "A vehicle can be chosen for an expense only.";

        public async Task<ApiResponse<List<FinanceVehicleDto>>> VehiclesAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<List<FinanceVehicleDto>>(400, TenantMessages.NoSchool, null);
            try
            {
                return Result(200, "Successfully fetched", (await _repo.GetVehiclesAsync(schoolId, ct))
                    .Select(v => new FinanceVehicleDto { VehicleId = v.VehicleId, VehicleLabel = v.VehicleLabel, RegistrationNumber = v.RegistrationNumber, IsActive = v.IsActive }).ToList());
            }
            catch (Exception ex) { return Error<List<FinanceVehicleDto>>(ex, "listing vehicles for finance"); }
        }

        public Task<ApiResponse<FinanceEntryPageDto>> ListAsync(string? schoolId, string kind, FinanceEntryFilter filter, int page, int pageSize, bool isSchoolAdmin, CancellationToken ct) =>
            IsExpense(kind) ? List<TbSchoolExpense>(schoolId, kind, filter, page, pageSize, isSchoolAdmin, ct) : List<TbSchoolIncome>(schoolId, kind, filter, page, pageSize, isSchoolAdmin, ct);

        public Task<ApiResponse<FinanceEntryDto>> GetAsync(string? schoolId, string kind, long entryId, bool isSchoolAdmin, CancellationToken ct) =>
            IsExpense(kind) ? Get<TbSchoolExpense>(schoolId, kind, entryId, isSchoolAdmin, ct) : Get<TbSchoolIncome>(schoolId, kind, entryId, isSchoolAdmin, ct);

        public Task<ApiResponse<FinanceEntryDto>> CreateAsync(string? schoolId, string kind, FinanceEntryRequest request, long userId, bool isSchoolAdmin, CancellationToken ct) =>
            IsExpense(kind) ? Create<TbSchoolExpense>(schoolId, kind, "EXP", request, userId, isSchoolAdmin, ct) : Create<TbSchoolIncome>(schoolId, kind, "INC", request, userId, isSchoolAdmin, ct);

        public Task<ApiResponse<FinanceEntryDto>> UpdateAsync(string? schoolId, string kind, long entryId, FinanceEntryUpdateRequest request, long userId, bool isSchoolAdmin, CancellationToken ct) =>
            IsExpense(kind) ? Update<TbSchoolExpense>(schoolId, kind, entryId, request, userId, isSchoolAdmin, ct) : Update<TbSchoolIncome>(schoolId, kind, entryId, request, userId, isSchoolAdmin, ct);

        public Task<ApiResponse<FinanceEntryDto>> VoidAsync(string? schoolId, string kind, long entryId, FinanceVoidRequest request, long userId, bool isSchoolAdmin, CancellationToken ct) =>
            IsExpense(kind) ? Void<TbSchoolExpense>(schoolId, kind, entryId, request, userId, isSchoolAdmin, ct) : Void<TbSchoolIncome>(schoolId, kind, entryId, request, userId, isSchoolAdmin, ct);

        private async Task<ApiResponse<FinanceEntryPageDto>> List<T>(string? schoolId, string kind, FinanceEntryFilter filter, int page, int pageSize, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryPageDto>(400, TenantMessages.NoSchool, null);
            if (filter.From is { } f && filter.To is { } t && f > t) return Result<FinanceEntryPageDto>(400, "The start date is after the end date.", null);
            page = Math.Clamp(page, 1, 100_000);
            pageSize = Math.Clamp(pageSize, 1, 100);
            try
            {
                var (items, count, total) = await _repo.GetEntriesAsync<T>(schoolId, filter, (page - 1) * pageSize, pageSize, ct);
                return Result(200, "Successfully fetched", new FinanceEntryPageDto
                {
                    Items = await MapAsync(schoolId, kind, items, isSchoolAdmin, ct), TotalCount = count, Page = page, PageSize = pageSize, ActiveTotal = total
                });
            }
            catch (Exception ex) { return Error<FinanceEntryPageDto>(ex, "listing finance entries"); }
        }

        private async Task<ApiResponse<FinanceEntryDto>> Get<T>(string? schoolId, string kind, long entryId, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var entry = await _repo.GetEntryAsync<T>(schoolId, entryId, ct);
                return entry == null ? Result<FinanceEntryDto>(404, NotFound(kind), null) : Result(200, "Successfully fetched", await OneAsync(schoolId, kind, entry, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<FinanceEntryDto>(ex, "fetching a finance entry"); }
        }

        private async Task<ApiResponse<FinanceEntryDto>> Create<T>(string? schoolId, string kind, string voucherType, FinanceEntryRequest req, long userId, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry, new()
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            if (FinanceRules.CheckDate(req.Date, today) is { } badDate) return Result<FinanceEntryDto>(400, badDate, null);
            if (FinanceRules.CheckAmount(req.Amount ?? 0) is { } badAmount) return Result<FinanceEntryDto>(400, badAmount, null);
            if (PaymentModes.Canonical(req.PaymentMode) is not { } mode) return Result<FinanceEntryDto>(400, $"Payment mode must be one of: {string.Join(", ", PaymentModes.All)}.", null);
            if (Clean(req.Description) is not { } description) return Result<FinanceEntryDto>(400, "Description is required.", null);
            if (req.RequestId is not { } requestId || requestId == Guid.Empty) return Result<FinanceEntryDto>(400, "Request id is required.", null);
            if (req.VehicleId != null && !IsExpense(kind)) return Result<FinanceEntryDto>(400, VehicleOnIncome, null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);

                // the same submit sent twice (double click, retry) is one entry
                if (await _repo.GetEntryByRequestAsync<T>(schoolId, requestId, ct) is { } saved)
                    return Result(200, $"{saved.VoucherNumber} is already saved.", await OneAsync(schoolId, kind, saved, isSchoolAdmin, ct));

                var category = await _repo.GetCategoryAsync(schoolId, req.CategoryId ?? 0, ct);
                if (category == null || category.Kind != kind) return Result<FinanceEntryDto>(400, "The selected category was not found for your school.", null);
                if (!category.IsActive) return Result<FinanceEntryDto>(400, "This category is inactive. Choose another one.", null);

                if (req.VehicleId is { } vehicleId && !await IsOwnVehicleAsync(schoolId, vehicleId, ct)) return Result<FinanceEntryDto>(400, VehicleNotFound, null);

                var prefix = $"{voucherType}-{today.Year}-";
                var now = DateTime.UtcNow;
                var entry = new T
                {
                    SchoolId = schoolId, EntryDate = req.Date!.Value, CategoryId = category.CategoryId, CategoryKind = kind, Amount = req.Amount!.Value,
                    Party = Clean(req.Party), Description = description, PaymentMode = mode, Reference = Clean(req.Reference), RequestId = requestId,
                    VoucherNumber = $"{prefix}{await _repo.GetMaxVoucherSequenceAsync<T>(schoolId, prefix, ct) + 1:D4}",
                    Status = SalaryRules.Active, RecordedBy = userId, CreatedAt = now, UpdatedAt = now
                };
                if (entry is TbSchoolExpense spent) spent.VehicleId = req.VehicleId;
                await _repo.AddEntryAsync(entry, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(201, $"{Noun(kind)} saved: {entry.VoucherNumber}.", await OneAsync(schoolId, kind, entry, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<FinanceEntryDto>(ex, "saving a finance entry"); }
        }

        private async Task<ApiResponse<FinanceEntryDto>> Update<T>(string? schoolId, string kind, long entryId, FinanceEntryUpdateRequest req, long userId, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryDto>(400, TenantMessages.NoSchool, null);
            if (Clean(req.Description) is not { } description) return Result<FinanceEntryDto>(400, "Description is required.", null);
            if (req.VehicleId != null && !IsExpense(kind)) return Result<FinanceEntryDto>(400, VehicleOnIncome, null);
            try
            {
                var entry = await _repo.GetEntryAsync<T>(schoolId, entryId, ct);
                if (entry == null) return Result<FinanceEntryDto>(404, NotFound(kind), null);
                if (entry.Status == SalaryRules.Voided) return Result<FinanceEntryDto>(409, "A voided entry can't be changed.", null);

                var reference = Clean(req.Reference);
                if (description != entry.Description || reference != entry.Reference)
                    _logger.LogInformation("{Voucher} of school {SchoolId} edited by user {UserId}: description \"{OldDescription}\" -> \"{NewDescription}\", reference \"{OldReference}\" -> \"{NewReference}\"",
                        entry.VoucherNumber, schoolId, userId, entry.Description, description, entry.Reference, reference);
                if (entry is TbSchoolExpense expense && expense.VehicleId != req.VehicleId)
                {
                    if (req.VehicleId is { } vehicleId && !await IsOwnVehicleAsync(schoolId, vehicleId, ct)) return Result<FinanceEntryDto>(400, VehicleNotFound, null);
                    _logger.LogInformation("{Voucher} of school {SchoolId} edited by user {UserId}: vehicle {OldVehicle} -> {NewVehicle}",
                        entry.VoucherNumber, schoolId, userId, expense.VehicleId, req.VehicleId);
                    expense.VehicleId = req.VehicleId;
                }
                entry.Description = description;
                entry.Reference = reference;
                entry.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                return Result(200, "Saved.", await OneAsync(schoolId, kind, entry, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<FinanceEntryDto>(ex, "updating a finance entry"); }
        }

        private async Task<ApiResponse<FinanceEntryDto>> Void<T>(string? schoolId, string kind, long entryId, FinanceVoidRequest req, long userId, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryDto>(400, TenantMessages.NoSchool, null);
            if (Clean(req.Reason) is not { } reason) return Result<FinanceEntryDto>(400, "A reason is required to void an entry.", null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);

                var entry = await _repo.GetEntryAsync<T>(schoolId, entryId, ct);
                if (entry == null) return Result<FinanceEntryDto>(404, NotFound(kind), null);
                if (entry.Status == SalaryRules.Voided) return Result<FinanceEntryDto>(404, $"{entry.VoucherNumber} has already been voided.", null);
                if (!FinanceRules.MayVoid(entry.EntryDate, isSchoolAdmin, SchoolClock.Today())) return Result<FinanceEntryDto>(403, FinanceRules.EarlierMonthVoidMessage, null);

                entry.Status = SalaryRules.Voided;
                entry.VoidedBy = userId;
                entry.UpdatedAt = DateTime.UtcNow;
                entry.VoidedAt = entry.UpdatedAt;
                entry.VoidReason = reason;
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(200, $"{entry.VoucherNumber} voided.", await OneAsync(schoolId, kind, entry, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<FinanceEntryDto>(ex, "voiding a finance entry"); }
        }

        // ---------------------------------------------------------------- bills (expenses only)
        public async Task<ApiResponse<FinanceEntryDto>> AddAttachmentAsync(string? schoolId, long expenseId, Stream content, string fileName, long length, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryDto>(400, TenantMessages.NoSchool, null);
            string? key = null;
            try
            {
                var (document, error) = await DocumentUploadValidator.ValidateAsync(content, fileName, length, ct);
                if (document == null) return Result<FinanceEntryDto>(400, error!, null);
                using var file = document;

                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);
                var expense = await _repo.GetEntryAsync<TbSchoolExpense>(schoolId, expenseId, ct);
                if (expense == null) return Result<FinanceEntryDto>(404, NotFound(FinanceRules.Expense), null);
                if (expense.Status == SalaryRules.Voided) return Result<FinanceEntryDto>(409, "A voided entry can't be changed.", null);
                if ((await _repo.GetAttachmentsAsync(schoolId, new[] { expenseId }, ct)).Count >= MaxAttachments)
                    return Result<FinanceEntryDto>(409, $"An expense can have at most {MaxAttachments} files.", null);
                var code = await _repo.GetSchoolCodeAsync(schoolId, ct) ?? throw new InvalidOperationException("School not found");

                key = await _storage.SaveFinanceAttachmentAsync(code, expenseId, file.Content, file.Extension, ct);
                var name = Path.GetFileName(fileName.Replace('\\', '/')).Trim();
                await _repo.AddAttachmentAsync(new TbFinanceAttachment
                {
                    SchoolId = schoolId, ExpenseId = expenseId, StorageKey = key, FileName = name.Length > 255 ? name[^255..] : name,
                    ContentType = DocumentRules.ContentTypeOf(file.Extension), FileSize = file.Length, UploadedBy = userId, UploadedAt = DateTime.UtcNow
                }, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                key = null;
                return Result(201, "File attached.", await OneAsync(schoolId, FinanceRules.Expense, expense, isSchoolAdmin, ct));
            }
            catch (Exception ex)
            {
                if (key != null) _storage.DeletePrivate(key);   // the row was not saved: don't leave the file behind
                return Error<FinanceEntryDto>(ex, "attaching a bill");
            }
        }

        public async Task<(FinanceFile? File, string? Error)> OpenAttachmentAsync(string? schoolId, long expenseId, long attachmentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return (null, TenantMessages.NoSchool);
            var attachment = await _repo.GetAttachmentAsync(schoolId, expenseId, attachmentId, ct);
            var stream = attachment == null ? null : _storage.OpenPrivate(attachment.StorageKey);
            return stream == null ? (null, "File not found.") : (new FinanceFile(stream, attachment!.ContentType, attachment.FileName), null);
        }

        public async Task<ApiResponse<FinanceEntryDto>> RemoveAttachmentAsync(string? schoolId, long expenseId, long attachmentId, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceEntryDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var expense = await _repo.GetEntryAsync<TbSchoolExpense>(schoolId, expenseId, ct);
                var attachment = expense == null ? null : await _repo.GetAttachmentAsync(schoolId, expenseId, attachmentId, ct);
                if (attachment == null) return Result<FinanceEntryDto>(404, "File not found.", null);
                if (expense!.Status == SalaryRules.Voided) return Result<FinanceEntryDto>(409, "A voided entry can't be changed.", null);
                attachment.RemovedBy = userId;
                attachment.RemovedAt = DateTime.UtcNow;   // the file is kept
                await _repo.SaveChangesAsync(ct);
                return Result(200, "File removed.", await OneAsync(schoolId, FinanceRules.Expense, expense, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<FinanceEntryDto>(ex, "removing a bill"); }
        }

        // ---------------------------------------------------------------- helpers
        private async Task<bool> IsOwnVehicleAsync(string schoolId, long vehicleId, CancellationToken ct) =>
            (await _repo.GetVehiclesAsync(schoolId, ct)).Any(v => v.VehicleId == vehicleId);

        private async Task<FinanceEntryDto> OneAsync<T>(string schoolId, string kind, T entry, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry =>
            (await MapAsync(schoolId, kind, new List<T> { entry }, isSchoolAdmin, ct))[0];

        private async Task<List<FinanceEntryDto>> MapAsync<T>(string schoolId, string kind, List<T> entries, bool isSchoolAdmin, CancellationToken ct) where T : TbFinanceEntry
        {
            var categories = (await _repo.GetCategoriesAsync(schoolId, kind, ct)).ToDictionary(c => c.CategoryId, c => c.CategoryName);
            var names = await _repo.GetUserNamesAsync(entries.Select(e => e.RecordedBy).Concat(entries.Where(e => e.VoidedBy != null).Select(e => e.VoidedBy!.Value)).Distinct().ToList(), ct);
            var files = IsExpense(kind)
                ? (await _repo.GetAttachmentsAsync(schoolId, entries.Select(e => e.EntryId).ToList(), ct)).ToLookup(a => a.ExpenseId)
                : Enumerable.Empty<TbFinanceAttachment>().ToLookup(a => a.ExpenseId);
            var vehicles = entries.OfType<TbSchoolExpense>().Any(x => x.VehicleId != null)
                ? (await _repo.GetVehiclesAsync(schoolId, ct)).ToDictionary(v => v.VehicleId, v => $"{v.VehicleLabel} ({v.RegistrationNumber})")
                : new Dictionary<long, string>();
            var today = SchoolClock.Today();
            return entries.Select(e => new FinanceEntryDto
            {
                EntryId = e.EntryId, VoucherNumber = e.VoucherNumber, Date = e.EntryDate, CategoryId = e.CategoryId, CategoryName = categories.GetValueOrDefault(e.CategoryId, ""),
                VehicleId = (e as TbSchoolExpense)?.VehicleId, VehicleName = (e as TbSchoolExpense)?.VehicleId is long bus ? vehicles.GetValueOrDefault(bus) : null,
                Amount = e.Amount, Party = e.Party, Description = e.Description, PaymentMode = e.PaymentMode, Reference = e.Reference, Status = e.Status,
                RecordedByName = names.GetValueOrDefault(e.RecordedBy), CreatedAt = e.CreatedAt, VoidedByName = e.VoidedBy is long v ? names.GetValueOrDefault(v) : null,
                VoidedAt = e.VoidedAt, VoidReason = e.VoidReason, CanVoid = e.Status == SalaryRules.Active && FinanceRules.MayVoid(e.EntryDate, isSchoolAdmin, today),
                Attachments = files[e.EntryId].Select(a => new FinanceAttachmentDto { AttachmentId = a.AttachmentId, FileName = a.FileName, ContentType = a.ContentType, FileSize = a.FileSize, UploadedAt = a.UploadedAt }).ToList()
            }).ToList();
        }

        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static ApiResponse<TData> Result<TData>(int code, string message, TData? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<TData> Error<TData>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<TData>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
