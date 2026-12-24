using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using smss_api.Controllers;
using smss_api_service_layer.helper;

namespace smss_api.Helpers
{
    /// <summary>The per-client-address limits of the public forms (enquiry, registration code, code check). Here, not in Program.cs, so a test can use the real policies.</summary>
    public static class PublicFormRateLimits
    {
        public static void AddPublicFormPolicies(this RateLimiterOptions options, IConfiguration config)
        {
            foreach (var (policy, key, defaultPermits) in new[]
            {
                (PublicEnquiriesController.RateLimitPolicy, "RateLimiting:PublicEnquiries", 5),
                (PublicSchoolRegistrationsController.SendRateLimitPolicy, "RateLimiting:PublicRegistration", 5),
                (PublicSchoolRegistrationsController.VerifyRateLimitPolicy, "RateLimiting:PublicRegistrationVerify", 20),
            })
            {
                var permits = Math.Max(1, config.GetValue<int?>(key + ":PermitLimit") ?? defaultPermits);
                var window = TimeSpan.FromMinutes(Math.Max(1, config.GetValue<int?>(key + ":WindowMinutes") ?? 10));
                options.AddPolicy(policy, httpContext => RateLimitPartition.GetFixedWindowLimiter(
                    ClientAddress.PartitionKey(httpContext.Connection.RemoteIpAddress),
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = window, QueueLimit = 0, AutoReplenishment = true }));
            }
        }
    }
}
