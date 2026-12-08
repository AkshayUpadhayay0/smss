namespace smss_api_db_layer.entity
{
    /// <summary>
    /// A driver IS an employee: tb_employees (employee_id = driver_id) holds the person, tb_drivers the licence, vehicle and areas.
    /// These are the master rows a driver is filed under. The "Driver" designation is protected: it cannot be renamed or switched off, and dashboards count drivers by it.
    /// </summary>
    public static class DriverPost
    {
        public const string Designation = "Driver";
        public const string Department = "Transport";
        public const string EmployeeType = "Non-Teaching";

        public static bool IsDriverDesignation(string? name) => string.Equals(name?.Trim(), Designation, StringComparison.OrdinalIgnoreCase);
    }

    public static class PersonName
    {
        public static string Full(string first, string? middle, string last) =>
            string.Join(" ", new[] { first, middle, last }.Where(p => !string.IsNullOrWhiteSpace(p)));

        public static string Full(TbEmployee e) => Full(e.FirstName, e.MiddleName, e.LastName);
    }
}
