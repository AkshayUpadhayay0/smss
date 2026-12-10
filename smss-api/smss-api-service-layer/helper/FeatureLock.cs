using smss_api_service_layer.dto;

namespace smss_api_service_layer.helper
{
    /// <summary>The lockable features. The codes match lut_features.feature_code (script 38); the web and mobile apps use the same strings.</summary>
    public static class FeatureCodes
    {
        public const string Examinations = "EXAMINATIONS";
        public const string Finance = "FINANCE";
        public const string Inventory = "INVENTORY";
        public const string Promotion = "PROMOTION";
        public const string StudentLeaving = "STUDENT_LEAVING";
        public const string SectionChange = "SECTION_CHANGE";
        public const string TransferCertificates = "TRANSFER_CERTIFICATES";

        public static readonly IReadOnlyList<string> All = new[] { Examinations, Finance, Inventory, Promotion, StudentLeaving, SectionChange, TransferCertificates };
    }

    public static class FeatureLock
    {
        public const string Code = "FEATURE_LOCKED";
        public const string Message = "This feature is only available in the paid version.";

        /// <summary>The one rule: open by default, or unlocked permanently, or on trial up to and including <paramref name="today"/> (India date).</summary>
        public static bool IsOpen(bool isDefault, bool hasGrant, DateOnly? enabledUntil, DateOnly today) =>
            isDefault || (hasGrant && (enabledUntil == null || enabledUntil.Value >= today));

        /// <summary>The 403 every locked call answers with.</summary>
        public static ApiResponse<T> Refusal<T>() => new() { Status = false, StatusCode = 403, Code = Code, Message = Message, Data = default };
    }
}
