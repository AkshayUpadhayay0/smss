using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>Compares a student's generated Transport installments before and after a change: created, removed, kept (paid and already-due ones are always kept).</summary>
    public static class TransportDiff
    {
        public static (List<TransportDuePreviewDto> Create, List<TransportDuePreviewDto> Remove, List<TransportDuePreviewDto> Keep) Compare(IEnumerable<TransportDueRow> before, IEnumerable<TransportDueRow> after, DateOnly today)
        {
            var b = before.ToList(); var a = after.ToList();
            var beforeById = b.ToDictionary(x => x.FeeDueId); var afterIds = a.Select(x => x.FeeDueId).ToHashSet();
            // the generator re-prices an unpaid future installment in place (same id): a changed amount counts as the old one removed and the new one created
            bool Same(TransportDueRow x) => beforeById.TryGetValue(x.FeeDueId, out var o) && o.AmountDue == x.AmountDue && o.DueDate == x.DueDate;
            var removed = b.Where(x => !afterIds.Contains(x.FeeDueId) || !Same(a.First(y => y.FeeDueId == x.FeeDueId))).ToList();
            var created = a.Where(x => !beforeById.ContainsKey(x.FeeDueId) || !Same(x)).ToList();
            var keep = a.Where(Same).ToList();
            string KeepNote(TransportDueRow d) => d.AmountDue > 0 && d.AmountPaid >= d.AmountDue ? "Paid, kept" : d.AmountPaid > 0 ? "Part-paid, kept" : d.DueDate <= today ? "Already due, kept" : "Unchanged";
            string RemoveNote(TransportDueRow d) => created.Any(c => c.DueDate == d.DueDate && c.StudentId == d.StudentId) ? "Replaced by the new amount" : "No longer billed";
            string CreateNote(TransportDueRow d) => removed.Any(r => r.DueDate == d.DueDate && r.StudentId == d.StudentId) ? "Replaces the old amount" : "New";
            static TransportDuePreviewDto Dto(TransportDueRow d, string note) => new() { DueDate = d.DueDate, AmountDue = d.AmountDue, AmountPaid = d.AmountPaid, Note = note };
            return (created.Select(d => Dto(d, CreateNote(d))).OrderBy(d => d.DueDate).ToList(), removed.Select(d => Dto(d, RemoveNote(d))).OrderBy(d => d.DueDate).ToList(), keep.Select(d => Dto(d, KeepNote(d))).OrderBy(d => d.DueDate).ToList());
        }

        public static void Fill(TransportChangePreviewDto to, IEnumerable<TransportDueRow> before, IEnumerable<TransportDueRow> after, DateOnly today)
        {
            var (create, remove, keep) = Compare(before, after, today);
            to.Create = create; to.Remove = remove; to.Keep = keep;
            to.CreateTotal = create.Sum(d => d.AmountDue); to.RemoveTotal = remove.Sum(d => d.AmountDue); to.KeepTotal = keep.Sum(d => d.AmountDue);
        }
    }
}
