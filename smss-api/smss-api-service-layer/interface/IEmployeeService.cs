using smss_api_service_layer.dto;

namespace smss_api_service_layer.@interface
{
    // schoolId is the caller's own school from the token; null / empty answers 400.
    public interface IEmployeeService
    {
        /// <param name="withoutProtectedRoles">True for an Admission Staff caller: School Admin, Principal and Accountant are left out of the assignable roles.</param>
        Task<ApiResponse<EmployeeLookupsDto>> GetLookupsAsync(string? schoolId, CancellationToken ct, bool withoutProtectedRoles = false);
        Task<ApiResponse<EmployeePagedDto>> ListAsync(string? schoolId, string? search, long? designationId, long? departmentId, long? employmentStatusId,
            string? employeeType, string? status, int page, int pageSize, CancellationToken ct);
        Task<ApiResponse<EmployeeDto>> GetAsync(string? schoolId, string employeeId, CancellationToken ct);
        /// <summary>The caller's OWN employee record (their login id is their employee id). Never takes an id, so it can't be pointed at anyone else.</summary>
        Task<ApiResponse<EmployeeDto>> GetMyAsync(string? schoolId, long callerUserId, CancellationToken ct);
        Task<ApiResponse<EmployeeDto>> CreateAsync(string? schoolId, EmployeeRequest req, CancellationToken ct, long actorUserId = 0);
        Task<ApiResponse<EmployeeDto>> UpdateAsync(string? schoolId, string employeeId, EmployeeRequest req, CancellationToken ct, long actorUserId = 0);
        Task<ApiResponse<EmployeeDto>> ToggleStatusAsync(string? schoolId, string employeeId, CancellationToken ct);

        Task<ApiResponse<EmployeePhotoDto>> UploadPhotoAsync(string? schoolId, string employeeId, Stream content, string fileName, long length, CancellationToken ct);
        Task<ApiResponse<EmployeePhotoDto>> RemovePhotoAsync(string? schoolId, string employeeId, CancellationToken ct);

        Task<ApiResponse<List<EmployeeDocumentDto>>> GetDocumentsAsync(string? schoolId, string employeeId, bool includeRemoved, CancellationToken ct);
        Task<ApiResponse<EmployeeDocumentDto>> UploadDocumentAsync(string? schoolId, string employeeId, long documentTypeId, string? remarks, long uploadedByUserId,
            Stream content, string fileName, long length, CancellationToken ct);
        /// <summary>The file for an authenticated download: the open stream, the type and the name to save as (null data = see the response).</summary>
        Task<(ApiResponse<EmployeeDocumentDto>? Failure, Stream? Content, string? ContentType, string? FileName)> OpenDocumentAsync(string? schoolId, string employeeId, long documentId, CancellationToken ct);
        Task<ApiResponse<EmployeeDocumentDto>> RemoveDocumentAsync(string? schoolId, string employeeId, long documentId, CancellationToken ct);

        /// <param name="withoutProtectedRoles">True for an Admission Staff caller: asking for School Admin, Principal or Accountant is refused (403).</param>
        Task<ApiResponse<EmployeeLoginCreatedDto>> CreateLoginAsync(string? schoolId, string employeeId, CreateEmployeeLoginRequest req, CancellationToken ct, bool withoutProtectedRoles = false);
    }
}
