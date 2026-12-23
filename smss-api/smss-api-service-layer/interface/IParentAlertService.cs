namespace smss_api_service_layer.@interface
{
    /// <summary>What one tick of the parent-notice job did (counts only; nothing identifies a person).</summary>
    public class ParentAlertTickResult
    {
        public bool Disabled { get; set; }
        public int SchoolsChecked { get; set; }
        public int SchoolsRun { get; set; }
        public int SchoolsFailed { get; set; }
        public int Sent { get; set; }
        public int Skipped { get; set; }
        public int Failed { get; set; }
    }

    /// <summary>The automatic WhatsApp notices to a student's primary guardian (absence today, fee due this month). Never throws to its caller for a send problem.</summary>
    public interface IParentAlertService
    {
        Task<ParentAlertTickResult> RunTickAsync(CancellationToken ct);
    }
}
