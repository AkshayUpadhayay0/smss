namespace smss_api_service_layer.dto
{
    /// <summary>Body of POST api/superadmin/schools/{schoolId}/website-visibility. The school comes from the route only.</summary>
    public class SetWebsiteVisibilityRequest
    {
        public bool? Show { get; set; }
    }

    public class WebsiteVisibilityDto
    {
        public string SchoolId { get; set; } = null!;
        public bool ShowOnWebsite { get; set; }
    }
}
