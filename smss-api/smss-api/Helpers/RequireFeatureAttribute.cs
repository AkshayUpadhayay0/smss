using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Helpers
{
    /// <summary>
    /// Refuses a controller (or action) when the caller's school has the feature locked: 403, code FEATURE_LOCKED. The school comes from the token, never the request.
    /// Use it with [Authorize] (an anonymous caller is left to [Authorize], which answers 401). It is an authorization filter, so it runs before model binding.
    /// It says nothing about roles: the role checks inside the actions stay as they are.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, Inherited = true)]
    public sealed class RequireFeatureAttribute : Attribute, IAsyncAuthorizationFilter
    {
        public RequireFeatureAttribute(string featureCode) => FeatureCode = featureCode;

        public string FeatureCode { get; }

        public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
        {
            var user = context.HttpContext.User;
            if (user.Identity?.IsAuthenticated != true) return;
            var features = context.HttpContext.RequestServices.GetRequiredService<IFeatureAccessService>();
            if (await features.IsOpenAsync(user.GetSchoolId(), FeatureCode, context.HttpContext.RequestAborted)) return;
            context.Result = new ObjectResult(FeatureLock.Refusal<object>()) { StatusCode = 403 };
        }
    }
}
