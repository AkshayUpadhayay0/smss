using Microsoft.AspNetCore.HttpOverrides;

namespace smss_api.Helpers
{
    /// <summary>
    /// Behind a reverse proxy / load balancer the connection address is the proxy's. X-Forwarded-For / -Proto are honoured ONLY when the request comes from a
    /// trusted proxy: loopback (ASP.NET Core's own default, which covers a proxy on the same machine), ForwardedHeaders:KnownProxies (addresses) or
    /// ForwardedHeaders:KnownNetworks (CIDR ranges). So an arbitrary client can never choose its own "IP". Every per-address limit and stored IP depends on this.
    /// </summary>
    public static class ForwardedHeaderSetup
    {
        public static void Apply(ForwardedHeadersOptions options, IConfiguration config)
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = Math.Max(1, config.GetValue<int?>("ForwardedHeaders:ForwardLimit") ?? 1);
            foreach (var proxy in config.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? Array.Empty<string>())
            {
                if (!System.Net.IPAddress.TryParse(proxy, out var address))
                    throw new InvalidOperationException("ForwardedHeaders:KnownProxies contains a value that is not an IP address.");
                options.KnownProxies.Add(address);
            }
            foreach (var network in config.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? Array.Empty<string>())
            {
                if (!System.Net.IPNetwork.TryParse(network, out var cidr))
                    throw new InvalidOperationException("ForwardedHeaders:KnownNetworks contains a value that is not a CIDR range such as 10.0.0.0/8.");
                options.KnownIPNetworks.Add(cidr);
            }
        }
    }
}
