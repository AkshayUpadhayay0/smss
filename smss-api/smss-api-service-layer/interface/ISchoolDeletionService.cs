using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    public interface ISchoolDeletionService
    {
        Task<ApiResponse<SchoolDeletionPreviewDto>> GetPreviewAsync(string schoolId, CancellationToken ct);
        Task<ApiResponse<SchoolDeletionResultDto>> DeleteAsync(string schoolId, DeleteSchoolRequest request, long callerUserId, CancellationToken ct);
    }

    /// <summary>Removes a deleted school's upload folders (public and private stores).</summary>
    public interface ISchoolFolderRemover
    {
        /// <summary>True when no folder of this code is left. False when the code is not a safe folder name or a delete failed. Never throws.</summary>
        bool Remove(string schoolCode);
    }
}
