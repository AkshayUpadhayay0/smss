namespace smss_api_db_layer.entity
{
    /// <summary>Values of tb_fee_types.system_key: the fee types the application owns.</summary>
    public static class FeeTypeSystemKeys
    {
        public const string Transport = "TRANSPORT";
    }

    /// <summary>Values of tb_student_fee_items.source.</summary>
    public static class FeeItemSources
    {
        public const string Structure = "STRUCTURE";
        public const string Transport = "TRANSPORT";
    }

    /// <summary>What a school without a saved transport billing setting gets: Monthly (the MONTHLY frequency), due on the 10th, no installment plan.</summary>
    public static class TransportBillingDefaults
    {
        public const short DueDay = 10;
        public const string Plan = "NONE";
    }
}
