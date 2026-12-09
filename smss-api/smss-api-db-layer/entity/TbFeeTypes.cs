using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace smss_api_db_layer.entity
{
    // School-owned master (Docs/roles-workflow.md section 27). Active/inactive is the isactive boolean, not lut_status.
    [Table("tb_fee_types", Schema = "public")]
    public class TbFeeTypes
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        [Column("fee_type_id")]
        public long FeeTypeId { get; set; }

        [Column("school_id")][StringLength(100)] public string SchoolId { get; set; } = null!;
        [Column("fee_type_name")][StringLength(100)] public string FeeTypeName { get; set; } = null!;
        [Column("fee_type_code")][StringLength(30)] public string FeeTypeCode { get; set; } = null!;
        [Column("description")] public string? Description { get; set; }
        /// <summary>An optional fee (e.g. Transport) is opted into per student; a non-optional one is always applied.</summary>
        [Column("is_optional")] public bool IsOptional { get; set; }
        /// <summary>Set (to "TRANSPORT") on the one fee type per school that the application owns: its code and optional flag cannot be edited and it cannot be deactivated while students use transport.</summary>
        [Column("system_key")][StringLength(20)] public string? SystemKey { get; set; }
        [Column("isactive")] public bool IsActive { get; set; } = true;
        [Column("created_at")] public DateTime CreatedAt { get; set; }
        [Column("updated_at")] public DateTime UpdatedAt { get; set; }
    }
}
