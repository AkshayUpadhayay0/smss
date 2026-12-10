using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api.Helpers
{
    /// <summary>
    /// An action of a locked feature's controller that stays reachable: a read another module needs, or a way to finish something already started. The reason is required.
    /// </summary>
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class OpenWhenLockedAttribute : Attribute
    {
        public OpenWhenLockedAttribute(string reason) => Reason = reason;
        public string Reason { get; }
    }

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
            // a read or a wind-down action that other screens depend on, marked on purpose (FeatureLockTests lists every one)
            if (context.ActionDescriptor is ControllerActionDescriptor action && action.MethodInfo.IsDefined(typeof(OpenWhenLockedAttribute), true)) return;
            var features = context.HttpContext.RequestServices.GetRequiredService<IFeatureAccessService>();
            if (await features.IsOpenAsync(user.GetSchoolId(), FeatureCode, context.HttpContext.RequestAborted)) return;
            context.Result = new ObjectResult(FeatureLock.Refusal<object>()) { StatusCode = 403 };
        }
    }
}
