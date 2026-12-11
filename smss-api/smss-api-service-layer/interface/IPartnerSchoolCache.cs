namespace smss_api_service_layer.@interface
{
    /// <summary>The server-side cache of the public school map. Anything that changes what the map shows must call <see cref="Invalidate"/>.</summary>
    public interface IPartnerSchoolCache
    {
        void Invalidate();
    }
}
