using System.Text.Json;
using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>
    /// tb_fee_payments.receipt_snapshot: the staff view of the receipt as it was when the payment was taken (school, student, class, year, lines with due amount and paid-to-date, names of the people).
    /// A new receipt field is simply absent (its default) on older snapshots. An unreadable snapshot reads as none, so the receipt is then worked out from today's data.
    /// </summary>
    public static class ReceiptSnapshot
    {
        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

        public static string Serialize(FeeReceiptDto receipt) => JsonSerializer.Serialize(receipt, Json);

        public static FeeReceiptDto? Parse(string? json)
        {
            try { return string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<FeeReceiptDto>(json, Json); }
            catch (JsonException) { return null; }
        }

        /// <summary>The student's own view: no concession reason or who applied it, no waived late fee, and nothing about who decided on a late fee (the same rules as a receipt built live).</summary>
        public static void ToOwnView(FeeReceiptDto receipt)
        {
            receipt.ConcessionReason = null;
            receipt.ConcessionAppliedByName = null;
            if (receipt.LateFee == null) return;
            if (receipt.LateFee.Decision == "WAIVED") { receipt.LateFee = null; return; }
            receipt.LateFee.DecidedByName = null;
            receipt.LateFee.Note = null;
            receipt.LateFee.WaivedAmount = null;
        }
    }
}
