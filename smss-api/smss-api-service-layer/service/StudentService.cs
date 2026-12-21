using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class StudentService : IStudentService
    {
        private readonly IStudentRepository _repo;
        private readonly IFileStorageService _storage;
        private readonly ILogger<StudentService> _logger;

        public StudentService(IStudentRepository repo, IFileStorageService storage, ILogger<StudentService> logger)
        {
            _repo = repo;
            _storage = storage;
            _logger = logger;
        }

        public async Task<ApiResponse<List<StudentListItemDto>>> GetStudentsAsync(string schoolId, long academicYearId, long classSectionId, string? feeStatus, CancellationToken ct)
        {
            try
            {
                // optional filter: one of the overall fee states ("All" / blank = no filter)
                string? wantedFee = null;
                if (!string.IsNullOrWhiteSpace(feeStatus) && !feeStatus.Trim().Equals("All", StringComparison.OrdinalIgnoreCase))
                {
                    wantedFee = FeeSchedule.OverallStatuses.FirstOrDefault(s => s.Equals(feeStatus.Trim(), StringComparison.OrdinalIgnoreCase));
                    if (wantedFee == null) return Result<List<StudentListItemDto>>(400, $"feeStatus must be one of: All, {string.Join(", ", FeeSchedule.OverallStatuses)}.", null);
                }

                // ids come from the query string: they must belong to THIS school
                if (!await _repo.AcademicYearBelongsToSchoolAsync(schoolId, academicYearId, ct))
                    return Result<List<StudentListItemDto>>(400, "The selected academic year was not found for your school.", null);
                if (!await _repo.SectionBelongsToSchoolAsync(schoolId, classSectionId, ct))
                    return Result<List<StudentListItemDto>>(400, "The selected section was not found for your school.", null);

                var rows = await _repo.GetEnrolledStudentsAsync(schoolId, academicYearId, classSectionId, ct);
                var statuses = await _repo.GetGeneralStatusNamesAsync(ct);
                var genders = await _repo.GetGenderNamesAsync(ct);
                // fee state of every student in the list, in one query (not one per student)
                var fees = await _repo.GetFeeAggregatesAsync(schoolId, academicYearId, rows.Select(r => r.StudentId).ToList(), SchoolClock.Today(), ct);

                var items = rows
                    .Select(r => new StudentListItemDto
                    {
                        StudentId = r.StudentId,
                        AdmissionNumber = r.AdmissionNumber,
                        FullName = FullName(r.FirstName, r.MiddleName, r.LastName),
                        RollNumber = r.RollNumber,
                        GenderName = r.GenderId.HasValue ? genders.GetValueOrDefault(r.GenderId.Value) : null,
                        StatusName = statuses.GetValueOrDefault(r.StatusId, "Unknown"),
                        EnrollmentId = r.EnrollmentId,
                        ProfilePhotoUrl = StudentPhotos.ApiPath(r.StudentId, r.ProfilePhotoUrl),
                        FeeStatus = FeeSchedule.Overall(fees.ContainsKey(r.StudentId), fees.GetValueOrDefault(r.StudentId)?.TotalDue ?? 0, fees.GetValueOrDefault(r.StudentId)?.TotalPaid ?? 0, fees.GetValueOrDefault(r.StudentId)?.OverdueCount ?? 0),
                        FeeTotalDue = fees.GetValueOrDefault(r.StudentId)?.TotalDue,
                        FeeTotalPaid = fees.GetValueOrDefault(r.StudentId)?.TotalPaid,
                        FeeOutstanding = fees.TryGetValue(r.StudentId, out var f) ? Math.Max(f.TotalDue - f.TotalPaid, 0) : null
                    })
                    .Where(i => wantedFee == null || i.FeeStatus == wantedFee)
                    .OrderBy(i => i.RollNumber, RollNumberComparer.Instance)
                    .ThenBy(i => i.FullName, StringComparer.OrdinalIgnoreCase)
                    .ToList();

                return Result(200, "Successfully fetched", items);
            }
            catch (Exception ex) { return Error<List<StudentListItemDto>>(ex, "fetching students"); }
        }

        public async Task<ApiResponse<StudentMyProfileDto>> GetMyProfileAsync(string? schoolId, long callerUserId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentMyProfileDto>(400, TenantMessages.NoSchool, null);
            try
            {
                // the student is the caller: their login id IS their student id (the school and the caller both come from the token)
                return await GetProfileForStudentAsync(schoolId, await _repo.GetUserLoginIdAsync(schoolId, callerUserId, ct) ?? "", ct);
            }
            catch (Exception ex) { return Error<StudentMyProfileDto>(ex, "fetching a student's own profile"); }
        }

        /// <summary>The student-safe profile of ONE student of this school. The caller must already have been cleared by the access helper (a Student for their own record, a Guardian for a linked child).</summary>
        public async Task<ApiResponse<StudentMyProfileDto>> GetProfileForStudentAsync(string? schoolId, string studentId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Result<StudentMyProfileDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var s = string.IsNullOrEmpty(studentId) ? null : await _repo.GetStudentAsync(schoolId, studentId, ct);
                if (s == null) return Result<StudentMyProfileDto>(404, "Your student record was not found.", null);

                var statuses = await _repo.GetGeneralStatusNamesAsync(ct);
                var genders = await _repo.GetGenderNamesAsync(ct);
                var enrollments = await _repo.GetEnrollmentsAsync(schoolId, s.StudentId, ct);
                var guardians = await _repo.GetGuardiansAsync(schoolId, s.StudentId, ct);
                var (city, state) = await _repo.GetPlaceNamesAsync(s.CountryId, s.StateId, s.DistrictId, s.CityId, ct);

                var activeId = statuses.FirstOrDefault(kv => kv.Value == "Active").Key;
                var current = enrollments
                    .OrderByDescending(e => e.AcademicYearIsCurrent).ThenByDescending(e => e.StatusId == activeId)
                    .ThenByDescending(e => e.AcademicYearStart).ThenByDescending(e => e.EnrollmentId).FirstOrDefault();

                var address = string.Join(", ", new[] { s.AddressLine1, s.AddressLine2, city, state }.Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => x!.Trim()));
                if (!string.IsNullOrWhiteSpace(s.Pincode)) address = address.Length == 0 ? s.Pincode.Trim() : $"{address} - {s.Pincode.Trim()}";

                return Result(200, "Successfully fetched", new StudentMyProfileDto
                {
                    StudentId = s.StudentId, FullName = FullName(s.FirstName, s.MiddleName, s.LastName), AdmissionNumber = s.AdmissionNumber,
                    StatusName = statuses.GetValueOrDefault(s.StatusId, "Unknown"), ProfilePhotoUrl = StudentPhotos.ApiPath(s.StudentId, s.ProfilePhotoUrl),
                    AcademicYearName = current?.AcademicYearName, ClassName = current?.ClassName, SectionName = current?.SectionName, RollNumber = current?.RollNumber,
                    GenderName = s.GenderId.HasValue ? genders.GetValueOrDefault(s.GenderId.Value) : null, DateOfBirth = s.DateOfBirth,
                    BloodGroupName = s.BloodGroupId.HasValue ? await _repo.GetBloodGroupNameAsync(s.BloodGroupId.Value, ct) : null,
                    StudentCategoryName = s.StudentCategoryId.HasValue ? await _repo.GetStudentCategoryNameAsync(s.StudentCategoryId.Value, ct) : null,
                    MobileNumber = s.MobileNumber, Email = s.Email, Address = address.Length == 0 ? null : address,
                    Guardians = guardians.OrderByDescending(g => g.IsPrimary).ThenBy(g => g.FirstName)
                        .Select(g => new MyGuardianDto { FullName = FullName(g.FirstName, null, g.LastName), Relationship = g.Relationship, MobileNumber = g.MobileNumber, Email = g.Email }).ToList()
                });
            }
            catch (Exception ex) { return Error<StudentMyProfileDto>(ex, "fetching a student's own profile"); }
        }

        public async Task<ApiResponse<StudentProfileDto>> GetStudentProfileAsync(string schoolId, string studentId, bool limited, CancellationToken ct)
        {
            try
            {
                // 404 for another school's student too, so ids from other schools can't be probed
                var s = await _repo.GetStudentAsync(schoolId, studentId, ct);
                if (s == null) return Result<StudentProfileDto>(404, "Student not found.", null);

                var statuses = await _repo.GetGeneralStatusNamesAsync(ct);
                var genders = await _repo.GetGenderNamesAsync(ct);
                var enrollments = await _repo.GetEnrollmentsAsync(schoolId, studentId, ct);
                var guardians = await _repo.GetGuardiansAsync(schoolId, studentId, ct);

                var dto = new StudentProfileDto
                {
                    LoginId = await _repo.GetStudentLoginIdAsync(schoolId, studentId, ct),
                    StudentId = s.StudentId,
                    AdmissionNumber = s.AdmissionNumber,
                    FullName = FullName(s.FirstName, s.MiddleName, s.LastName),
                    DateOfBirth = s.DateOfBirth,
                    GenderName = s.GenderId.HasValue ? genders.GetValueOrDefault(s.GenderId.Value) : null,
                    BloodGroupName = s.BloodGroupId.HasValue ? await _repo.GetBloodGroupNameAsync(s.BloodGroupId.Value, ct) : null,
                    StudentCategoryName = s.StudentCategoryId.HasValue ? await _repo.GetStudentCategoryNameAsync(s.StudentCategoryId.Value, ct) : null,
                    AdmissionTypeName = await _repo.GetAdmissionTypeNameAsync(s.AdmissionTypeId, ct),
                    AdmissionDate = s.AdmissionDate,
                    Email = s.Email,
                    MobileNumber = s.MobileNumber,
                    StatusName = statuses.GetValueOrDefault(s.StatusId, "Unknown"),
                    AadharNumberMasked = Mask(s.AadharNumber),
                    ProfilePhotoUrl = StudentPhotos.ApiPath(s.StudentId, s.ProfilePhotoUrl),
                    Guardians = guardians
                        .OrderByDescending(g => g.IsPrimary).ThenBy(g => g.FirstName)
                        .Select(g => new GuardianSummaryDto
                        {
                            GuardianId = g.GuardianId,
                            FullName = FullName(g.FirstName, null, g.LastName),
                            Relationship = g.Relationship,
                            MobileNumber = g.MobileNumber,
                            Email = g.Email,
                            IsPrimary = g.IsPrimary,
                            IsEmergencyContact = g.IsEmergencyContact,
                            CanPickupStudent = g.CanPickupStudent
                        }).ToList()
                };

                // brothers / sisters: other active students linked to the same parent(s)
                var activeStatusId = statuses.FirstOrDefault(kv => kv.Value == "Active").Key;
                dto.Siblings = (await _repo.FindSiblingsAsync(schoolId, guardians.Select(g => g.GuardianId).ToList(), studentId, activeStatusId, ct))
                    .Select(x => new SiblingDto { StudentId = x.StudentId, StudentName = x.StudentName, ClassName = x.ClassName, SectionName = x.SectionName }).ToList();

                // Current enrollment. A student can later have several (one per academic year, e.g. after a promotion):
                // prefer the one in the school's current academic year, then an Active one, then the most recent year.
                var activeId = statuses.FirstOrDefault(kv => kv.Value == "Active").Key;
                var current = enrollments
                    .OrderByDescending(e => e.AcademicYearIsCurrent)
                    .ThenByDescending(e => e.StatusId == activeId)
                    .ThenByDescending(e => e.AcademicYearStart)
                    .ThenByDescending(e => e.EnrollmentId)
                    .FirstOrDefault();
                // the whole history, newest year first: the screen shows a tab per year
                dto.Enrollments = enrollments
                    .OrderByDescending(e => e.AcademicYearStart).ThenByDescending(e => e.EnrollmentId)
                    .Select(e => new StudentEnrollmentSummaryDto
                    {
                        EnrollmentId = e.EnrollmentId, AcademicYearId = e.AcademicYearId, AcademicYearName = e.AcademicYearName, IsCurrentYear = e.AcademicYearIsCurrent,
                        YearIsClosed = e.AcademicYearIsClosed, ClassName = e.ClassName, SectionName = e.SectionName, RollNumber = e.RollNumber,
                        StatusName = statuses.GetValueOrDefault(e.StatusId, "Unknown")
                    }).ToList();
                if (current != null)
                {
                    dto.EnrollmentId = current.EnrollmentId;
                    dto.AcademicYearName = current.AcademicYearName;
                    dto.ClassName = current.ClassName;
                    dto.SectionName = current.SectionName;
                    dto.RollNumber = current.RollNumber;
                    dto.EnrollmentStatusName = statuses.GetValueOrDefault(current.StatusId, "Unknown");
                }

                // The limited view (an Accountant): who the student is and where they are, which is all the Fees tab needs. Personal details,
                // contact details, guardians, the photo and the login id are dropped here, on the server, never sent.
                if (limited)
                    dto = new StudentProfileDto
                    {
                        Limited = true,
                        StudentId = dto.StudentId, AdmissionNumber = dto.AdmissionNumber, FullName = dto.FullName, StatusName = dto.StatusName,
                        EnrollmentId = dto.EnrollmentId, AcademicYearName = dto.AcademicYearName, ClassName = dto.ClassName, SectionName = dto.SectionName,
                        RollNumber = dto.RollNumber, EnrollmentStatusName = dto.EnrollmentStatusName
                    };

                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) { return Error<StudentProfileDto>(ex, "fetching student profile"); }
        }

        // ---------------- photo ----------------
        // Same rules and the same storage service as the school logo (ImageUploadValidator / IFileStorageService).
        public async Task<ApiResponse<StudentPhotoDto>> UploadPhotoAsync(string schoolId, string studentId, Stream content, string fileName, long length, CancellationToken ct)
        {
            string? savedUrl = null;
            var committed = false;
            try
            {
                var (image, error) = await ImageUploadValidator.ValidateAsync(content, fileName, length, "Photo", ct);
                if (image == null) return Result<StudentPhotoDto>(400, error!, null);
                using var _ = image;

                // 404 for another school's student too, so ids from other schools can't be probed
                var student = await _repo.GetStudentForUpdateAsync(schoolId, studentId, ct);
                if (student == null) return Result<StudentPhotoDto>(404, "Student not found.", null);

                var schoolCode = await _repo.GetSchoolCodeAsync(schoolId, ct);
                if (!SchoolCodeRules.IsFolderSafe(schoolCode))
                    return Result<StudentPhotoDto>(400, "This school's code can't be used as a folder name. Please contact support.", null);

                savedUrl = await _storage.SaveStudentPhotoAsync(schoolCode!, studentId, image.Content, image.Extension, ct);

                var oldUrl = student.ProfilePhotoUrl;
                student.ProfilePhotoUrl = savedUrl;
                student.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
                committed = true;

                if (!string.IsNullOrEmpty(oldUrl)) _storage.DeletePhoto(oldUrl);   // replaced: remove the previous file

                return Result(200, "Photo uploaded successfully.", new StudentPhotoDto { StudentId = studentId, ProfilePhotoUrl = StudentPhotos.ApiPath(studentId, savedUrl) });
            }
            catch (Exception ex)
            {
                if (savedUrl != null && !committed) _storage.DeletePhoto(savedUrl);   // no orphan file if the DB save failed
                return Error<StudentPhotoDto>(ex, "uploading student photo");
            }
        }

        public async Task<ApiResponse<StudentPhotoDto>> RemovePhotoAsync(string schoolId, string studentId, CancellationToken ct)
        {
            try
            {
                var student = await _repo.GetStudentForUpdateAsync(schoolId, studentId, ct);
                if (student == null) return Result<StudentPhotoDto>(404, "Student not found.", null);

                var oldUrl = student.ProfilePhotoUrl;
                if (string.IsNullOrEmpty(oldUrl))
                    return Result(200, "Student has no photo.", new StudentPhotoDto { StudentId = studentId, ProfilePhotoUrl = null });

                student.ProfilePhotoUrl = null;
                student.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);

                _storage.DeletePhoto(oldUrl);
                return Result(200, "Photo removed successfully.", new StudentPhotoDto { StudentId = studentId, ProfilePhotoUrl = null });
            }
            catch (Exception ex) { return Error<StudentPhotoDto>(ex, "removing student photo"); }
        }

        // ---------------- helpers ----------------
        private static string FullName(string first, string? middle, string? last) =>
            string.Join(' ', new[] { first, middle, last }.Where(p => !string.IsNullOrWhiteSpace(p)));

        // Same masking as AdmissionService / StudentOnboardingService
        private static string? Mask(string? aadhar) =>
            string.IsNullOrEmpty(aadhar) || aadhar.Length < 4 ? aadhar : $"XXXX XXXX {aadhar[^4..]}";

        private static ApiResponse<T> Result<T>(int code, string message, T? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }

        // Numeric roll numbers sort as numbers (2 before 10), others as text, blanks last
        private sealed class RollNumberComparer : IComparer<string?>
        {
            public static readonly RollNumberComparer Instance = new();

            public int Compare(string? a, string? b)
            {
                var aBlank = string.IsNullOrWhiteSpace(a);
                var bBlank = string.IsNullOrWhiteSpace(b);
                if (aBlank || bBlank) return aBlank == bBlank ? 0 : aBlank ? 1 : -1;

                var aNum = long.TryParse(a, out var an);
                var bNum = long.TryParse(b, out var bn);
                if (aNum && bNum) return an.CompareTo(bn);
                if (aNum != bNum) return aNum ? -1 : 1;
                return string.Compare(a, b, StringComparison.OrdinalIgnoreCase);
            }
        }
    }
}
