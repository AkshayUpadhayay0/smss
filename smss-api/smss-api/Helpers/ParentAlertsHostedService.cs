using Microsoft.Extensions.Options;
using smss_api_service_layer.@interface;
using smss_api_service_layer.helper;

namespace smss_api.Helpers
{
    /// <summary>
    /// The parent-notice job (absence today; fee due this month follows): wakes every ParentNotices:TickMinutes (5) and asks <see cref="IParentAlertService"/> what is due. The same pattern as
    /// <see cref="FeeReminderHostedService"/>: an in-process BackgroundService, every tick wrapped, so a missing setting or a database that is not migrated yet only produces a log line and the API keeps running.
    /// With ParentNotices:Enabled false (the default) a tick does nothing at all.
    /// </summary>
    public class ParentAlertsHostedService : BackgroundService
    {
        private readonly IServiceScopeFactory _scopes;
        private readonly ILogger<ParentAlertsHostedService> _logger;
        private readonly TimeSpan _interval;

        public ParentAlertsHostedService(IServiceScopeFactory scopes, ILogger<ParentAlertsHostedService> logger, IOptions<ParentNoticesOptions> options)
        {
            _scopes = scopes; _logger = logger;
            _interval = TimeSpan.FromMinutes(options.Value.SafeTickMinutes);
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            // Let the API finish starting before the first tick (offset from the fee reminder's 30 seconds)
            try { await Task.Delay(TimeSpan.FromSeconds(45), stoppingToken); } catch (OperationCanceledException) { return; }

            using var timer = new PeriodicTimer(_interval);
            do { await TickAsync(stoppingToken); }
            while (await WaitAsync(timer, stoppingToken));
        }

        private static async Task<bool> WaitAsync(PeriodicTimer timer, CancellationToken ct)
        {
            try { return await timer.WaitForNextTickAsync(ct); }
            catch (OperationCanceledException) { return false; }
        }

        /// <summary>One tick. Public so a test can drive it without waiting.</summary>
        public async Task TickAsync(CancellationToken ct)
        {
            try
            {
                using var scope = _scopes.CreateScope();
                var result = await scope.ServiceProvider.GetRequiredService<IParentAlertService>().RunTickAsync(ct);
                if (result.SchoolsFailed > 0)
                    _logger.LogWarning("Parent notice tick: {Failed} school(s) failed, {Run} run", result.SchoolsFailed, result.SchoolsRun);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
            catch (Exception ex)
            {
                _logger.LogError("Parent notice tick failed ({Error}); it will be tried again at the next tick", ex.GetType().Name);
            }
        }
    }
}
