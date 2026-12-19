namespace smss_api_service_layer.dto
{
    public class StaffLoginDto
    {
        public string LoginId { get; set; } = "";
        public string DisplayName { get; set; } = "";
        public List<string> Roles { get; set; } = new();
        public bool IsActive { get; set; }
        /// <summary>True while the person is still on the temporary password (they have not set their own yet).</summary>
        public bool OnTemporaryPassword { get; set; }
        /// <summary>True when the temporary password can be shown (stored, and the person has not changed it).</summary>
        public bool CanViewPassword { get; set; }
    }

    public class StaffLoginPasswordDto
    {
        public string LoginId { get; set; } = "";
        public string Password { get; set; } = "";
    }
}
