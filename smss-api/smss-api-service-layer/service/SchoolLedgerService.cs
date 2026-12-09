using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>The school's transactions list and daily cash book (read from the source tables), the opening balance, and cash to / from the bank.</summary>
    public class SchoolLedgerService : ISchoolLedgerService
    {
        public const string CashToBank = "CASH_TO_BANK", BankToCash = "BANK_TO_CASH";
        public const int MaxMonths = 60;
        private const string Cash = "Cash";
        private static readonly string[] Types = { "FEE", "LATE_FEE", "FEE_TAX", "SALARY", "EXPENSE", "INCOME", "REFUND" };

        private readonly ISchoolLedgerRepository _repo;
        private readonly ILogger<SchoolLedgerService> _logger;

        public SchoolLedgerService(ISchoolLedgerRepository repo, ILogger<SchoolLedgerService> logger) { _repo = repo; _logger = logger; }

        public async Task<ApiResponse<LedgerPageDto>> GetTransactionsAsync(string? schoolId, LedgerQuery q, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<LedgerPageDto>(400, TenantMessages.NoSchool, null);
            var to = q.To ?? SchoolClock.Today();
            var from = q.From ?? FinanceRules.MonthOf(to);
            if (from > to) return Result<LedgerPageDto>(400, "The start date is after the end date.", null);
            if (from.Year < 2000 || to.Year > 2100 || from < to.AddMonths(-MaxMonths)) return Result<LedgerPageDto>(400, $"Choose a period of at most {MaxMonths} months.", null);

            string? type = Clean(q.Type)?.ToUpperInvariant(), direction = Clean(q.Direction)?.ToUpperInvariant(), mode = null;
            if (type != null && !Types.Contains(type)) return Result<LedgerPageDto>(400, "Unknown transaction type.", null);
            if (direction != null && direction is not ("IN" or "OUT")) return Result<LedgerPageDto>(400, "Direction must be IN or OUT.", null);
            if (Clean(q.Mode) is { } asked && (mode = PaymentModes.Canonical(asked)) == null) return Result<LedgerPageDto>(400, "Unknown payment mode.", null);

            var page = Math.Clamp(q.Page, 1, 100_000);
            var size = Math.Clamp(q.PageSize, 1, 100);
            var filter = new LedgerFilter(from, to, type, direction, mode, q.CategoryId, Clean(q.Search), q.IncludeVoided);
            try
            {
                var totals = await _repo.GetTotalsAsync(schoolId, filter, ct);
                var moneyIn = totals.Where(t => t.Direction == "IN").Sum(t => t.Amount);
                var moneyOut = totals.Where(t => t.Direction == "OUT").Sum(t => t.Amount);
                return Result(200, "Successfully fetched", new LedgerPageDto
                {
                    From = from, To = to, Page = page, PageSize = size,
                    Items = await LinesAsync(await _repo.GetRowsAsync(schoolId, filter, (page - 1) * size, size, ct), ct),
                    TotalCount = await _repo.CountRowsAsync(schoolId, filter, ct),
                    MoneyIn = moneyIn, MoneyOut = moneyOut, Net = moneyIn - moneyOut,
                    ByType = totals.GroupBy(t => (t.SourceType, t.Direction))
                        .Select(g => new LedgerTypeTotalDto { SourceType = g.Key.SourceType, Direction = g.Key.Direction, Amount = g.Sum(x => x.Amount), Count = g.Sum(x => x.Count) })
                        .OrderBy(t => Array.IndexOf(Types, t.SourceType)).ToList(),
                    VoidedAfterPeriodCount = await _repo.CountVoidedAfterAsync(schoolId, filter, ct)
                });
            }
            catch (Exception ex) { return Error<LedgerPageDto>(ex, "listing transactions"); }
        }

        public async Task<ApiResponse<CashBookDto>> GetCashBookAsync(string? schoolId, DateOnly? date, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<CashBookDto>(400, TenantMessages.NoSchool, null);
            var day = date ?? SchoolClock.Today();
            if (FinanceRules.CheckDate(day, SchoolClock.Today()) is { } bad) return Result<CashBookDto>(400, bad, null);
            try
            {
                var settings = await _repo.GetSettingsAsync(schoolId, ct);
                var onDay = new LedgerFilter(day, day, null, null, null, null, null, false);
                var rows = await _repo.GetRowsAsync(schoolId, onDay with { PaymentMode = Cash }, 0, int.MaxValue, ct);
                var totals = await _repo.GetTotalsAsync(schoolId, onDay, ct);
                var transfers = await _repo.GetTransfersAsync(schoolId, day, day, ct);

                var book = new CashBookDto
                {
                    Date = day, OpeningDate = settings?.OpeningDate,
                    CashReceived = rows.Where(r => r.Direction == "IN").Sum(r => r.Amount),
                    CashPaid = rows.Where(r => r.Direction == "OUT").Sum(r => r.Amount),
                    Deposited = transfers.Where(t => t.Status == SalaryRules.Active && t.Direction == CashToBank).Sum(t => t.Amount),
                    Withdrawn = transfers.Where(t => t.Status == SalaryRules.Active && t.Direction == BankToCash).Sum(t => t.Amount),
                    Entries = await LinesAsync(rows, ct),
                    Transfers = await TransfersAsync(transfers, isSchoolAdmin, ct),
                    OtherModes = totals.Where(t => t.PaymentMode != Cash).GroupBy(t => t.PaymentMode).OrderBy(g => g.Key)
                        .Select(g => new ModeTotalDto { PaymentMode = g.Key, Received = g.Where(x => x.Direction == "IN").Sum(x => x.Amount), Paid = g.Where(x => x.Direction == "OUT").Sum(x => x.Amount) }).ToList()
                };

                // the opening cash is what was in hand at the start of the opening date: everything from that day up to the day before is added to it
                if (settings != null && day >= settings.OpeningDate)
                {
                    var opening = settings.OpeningCash;
                    if (day > settings.OpeningDate)
                    {
                        var before = new LedgerFilter(settings.OpeningDate, day.AddDays(-1), null, null, Cash, null, null, false);
                        opening += (await _repo.GetTotalsAsync(schoolId, before, ct)).Sum(t => t.Direction == "IN" ? t.Amount : -t.Amount);
                        opening += (await _repo.GetTransfersAsync(schoolId, before.From, before.To, ct)).Where(t => t.Status == SalaryRules.Active)
                            .Sum(t => t.Direction == BankToCash ? t.Amount : -t.Amount);
                    }
                    book.OpeningBalance = opening;
                    book.ClosingBalance = opening + book.CashReceived - book.CashPaid - book.Deposited + book.Withdrawn;
                }
                return Result(200, "Successfully fetched", book);
            }
            catch (Exception ex) { return Error<CashBookDto>(ex, "building the cash book"); }
        }

        public async Task<ApiResponse<FinanceSettingsDto>> GetSettingsAsync(string? schoolId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceSettingsDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var s = await _repo.GetSettingsAsync(schoolId, ct);
                return Result(200, "Successfully fetched", new FinanceSettingsDto { OpeningCash = s?.OpeningCash, OpeningDate = s?.OpeningDate, CanEdit = isSchoolAdmin });
            }
            catch (Exception ex) { return Error<FinanceSettingsDto>(ex, "fetching finance settings"); }
        }

        public async Task<ApiResponse<FinanceSettingsDto>> SaveSettingsAsync(string? schoolId, FinanceSettingsRequest req, long userId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<FinanceSettingsDto>(400, TenantMessages.NoSchool, null);
            var cash = req.OpeningCash ?? -1;
            if (cash < 0 || cash > FinanceRules.MaxAmount || decimal.Round(cash, 2) != cash) return Result<FinanceSettingsDto>(400, "Opening cash must be 0 or more, with at most 2 decimal places.", null);
            if (FinanceRules.CheckDate(req.OpeningDate, SchoolClock.Today()) is { } bad) return Result<FinanceSettingsDto>(400, bad, null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);
                var now = DateTime.UtcNow;
                var s = await _repo.GetSettingsAsync(schoolId, ct);
                _logger.LogInformation("Opening cash of school {SchoolId} set by user {UserId}: {OldCash} from {OldDate} -> {NewCash} from {NewDate}",
                    schoolId, userId, s?.OpeningCash, s?.OpeningDate, cash, req.OpeningDate);
                if (s == null) await _repo.AddSettingsAsync(s = new TbSchoolFinanceSettings { SchoolId = schoolId, CreatedAt = now }, ct);
                s.OpeningCash = cash; s.OpeningDate = req.OpeningDate!.Value; s.RecordedBy = userId; s.UpdatedAt = now;
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(200, "Opening balance saved.", new FinanceSettingsDto { OpeningCash = s.OpeningCash, OpeningDate = s.OpeningDate, CanEdit = true });
            }
            catch (Exception ex) { return Error<FinanceSettingsDto>(ex, "saving finance settings"); }
        }

        public async Task<ApiResponse<CashTransferDto>> AddTransferAsync(string? schoolId, CashTransferRequest req, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<CashTransferDto>(400, TenantMessages.NoSchool, null);
            var today = SchoolClock.Today();
            var direction = req.Direction?.Trim().ToUpperInvariant();
            if (direction is not (CashToBank or BankToCash)) return Result<CashTransferDto>(400, "Choose deposited to bank or withdrawn from bank.", null);
            if (FinanceRules.CheckDate(req.Date, today) is { } badDate) return Result<CashTransferDto>(400, badDate, null);
            if (FinanceRules.CheckAmount(req.Amount ?? 0) is { } badAmount) return Result<CashTransferDto>(400, badAmount, null);
            if (req.RequestId is not { } requestId || requestId == Guid.Empty) return Result<CashTransferDto>(400, "Request id is required.", null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);
                if (await _repo.GetTransferByRequestAsync(schoolId, requestId, ct) is { } saved)
                    return Result(200, $"{saved.VoucherNumber} is already saved.", await OneAsync(saved, isSchoolAdmin, ct));

                var prefix = $"TRF-{today.Year}-";
                var now = DateTime.UtcNow;
                var transfer = new TbCashTransfer
                {
                    SchoolId = schoolId, TransferDate = req.Date!.Value, Direction = direction, Amount = req.Amount!.Value, Reference = Clean(req.Reference), Note = Clean(req.Note),
                    VoucherNumber = $"{prefix}{await _repo.GetMaxTransferSequenceAsync(schoolId, prefix, ct) + 1:D4}", RequestId = requestId,
                    Status = SalaryRules.Active, RecordedBy = userId, CreatedAt = now, UpdatedAt = now
                };
                await _repo.AddTransferAsync(transfer, ct);
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(201, $"Saved: {transfer.VoucherNumber}.", await OneAsync(transfer, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<CashTransferDto>(ex, "saving a cash transfer"); }
        }

        public async Task<ApiResponse<CashTransferDto>> VoidTransferAsync(string? schoolId, long transferId, FinanceVoidRequest req, long userId, bool isSchoolAdmin, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<CashTransferDto>(400, TenantMessages.NoSchool, null);
            if (Clean(req.Reason) is not { } reason) return Result<CashTransferDto>(400, "A reason is required to void an entry.", null);
            try
            {
                await using var tx = await _repo.BeginTransactionAsync(ct);
                await _repo.LockFinanceAsync(schoolId, ct);
                var transfer = await _repo.GetTransferAsync(schoolId, transferId, ct);
                if (transfer == null) return Result<CashTransferDto>(404, "Transfer not found.", null);
                if (transfer.Status == SalaryRules.Voided) return Result<CashTransferDto>(404, $"{transfer.VoucherNumber} has already been voided.", null);
                if (!FinanceRules.MayVoid(transfer.TransferDate, isSchoolAdmin, SchoolClock.Today())) return Result<CashTransferDto>(403, FinanceRules.EarlierMonthVoidMessage, null);

                transfer.Status = SalaryRules.Voided;
                transfer.VoidedBy = userId;
                transfer.UpdatedAt = DateTime.UtcNow;
                transfer.VoidedAt = transfer.UpdatedAt;
                transfer.VoidReason = reason;
                await _repo.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Result(200, $"{transfer.VoucherNumber} voided.", await OneAsync(transfer, isSchoolAdmin, ct));
            }
            catch (Exception ex) { return Error<CashTransferDto>(ex, "voiding a cash transfer"); }
        }

        private async Task<List<LedgerLineDto>> LinesAsync(List<LedgerRow> rows, CancellationToken ct)
        {
            var names = await _repo.GetUserNamesAsync(rows.Where(r => r.RecordedBy != null).Select(r => r.RecordedBy!.Value).Distinct().ToList(), ct);
            return rows.Select(r => new LedgerLineDto
            {
                SourceType = r.SourceType, SourceId = r.SourceId, VoucherNumber = r.VoucherNumber, Date = r.TxnDate, Direction = r.Direction, Amount = r.Amount,
                PaymentMode = r.PaymentMode, Reference = r.Reference, CategoryName = r.CategoryName, Party = r.Party, Description = r.Description, Status = r.Status,
                VoidedAt = r.VoidedAt, VoidReason = r.VoidReason, RecordedByName = r.RecordedBy is long u ? names.GetValueOrDefault(u) : null
            }).ToList();
        }

        private async Task<CashTransferDto> OneAsync(TbCashTransfer transfer, bool isSchoolAdmin, CancellationToken ct) => (await TransfersAsync(new() { transfer }, isSchoolAdmin, ct))[0];

        private async Task<List<CashTransferDto>> TransfersAsync(List<TbCashTransfer> transfers, bool isSchoolAdmin, CancellationToken ct)
        {
            var names = await _repo.GetUserNamesAsync(transfers.Select(t => t.RecordedBy).Concat(transfers.Where(t => t.VoidedBy != null).Select(t => t.VoidedBy!.Value)).Distinct().ToList(), ct);
            var today = SchoolClock.Today();
            return transfers.Select(t => new CashTransferDto
            {
                TransferId = t.TransferId, VoucherNumber = t.VoucherNumber, Date = t.TransferDate, Direction = t.Direction, Amount = t.Amount, Reference = t.Reference, Note = t.Note,
                Status = t.Status, RecordedByName = names.GetValueOrDefault(t.RecordedBy), VoidedByName = t.VoidedBy is long v ? names.GetValueOrDefault(v) : null, VoidReason = t.VoidReason,
                CanVoid = t.Status == SalaryRules.Active && FinanceRules.MayVoid(t.TransferDate, isSchoolAdmin, today)
            }).ToList();
        }

        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static ApiResponse<T> Result<T>(int code, string message, T? data) => new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
