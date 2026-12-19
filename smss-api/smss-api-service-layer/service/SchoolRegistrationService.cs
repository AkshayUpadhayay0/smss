using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class SchoolRegistrationService : ISchoolRegistrationService
    {
        private const string InvalidSelectionMessage =
            "Invalid selection for location, type, level, board or subscription status. Please re-check and try again.";

        private const string PlatformSchoolMessage =
            "This is the platform's own school (the Super Admin's account belongs to it). It can't be edited, deactivated or given a logo here.";

        private readonly ISchoolRegistrationRepository _repo;
        private readonly ILogger<SchoolRegistrationService> _logger;
        private readonly IFileStorageService _storage;
        private readonly IEmailService _emailService;
        private readonly IConfiguration _config;
        private readonly IPartnerSchoolCache _partnerCache;
        private readonly ISchoolWelcomeNotifier? _welcome;
        private readonly IBackgroundTaskQueue? _queue;

        public SchoolRegistrationService(
            ISchoolRegistrationRepository repo,
            IFileStorageService storage,
            IEmailService emailService,
            IConfiguration config,
            IPartnerSchoolCache partnerCache,
            ILogger<SchoolRegistrationService> logger,
            ISchoolWelcomeNotifier? welcome = null,
            IBackgroundTaskQueue? queue = null)
        {
            _welcome = welcome;
            _queue = queue;
            _repo = repo;
            _storage = storage;
            _emailService = emailService;
            _config = config;
            _partnerCache = partnerCache;
            _logger = logger;
        }
        // ---------------- GET ----------------
        public async Task<ApiResponse<object>> GetSchoolsAsync()
        {
            try
            {
                var schools = await _repo.GetSchoolsAsync();
                if (schools.Count == 0) return Fail(404, "No schools found");
                return Ok(200, "Successfully fetched", schools.Select(SchoolMapper.ToResponse).ToList());
            }
            catch (Exception ex) { return Error(ex, "fetching schools"); }
        }

        public async Task<ApiResponse<object>> GetSchoolByIdAsync(string schoolId)
        {
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId);
                if (school == null) return Fail(404, "School not found");
                return Ok(200, "Successfully fetched", SchoolMapper.ToResponse(school));
            }
            catch (Exception ex) { return Error(ex, "fetching school"); }
        }

        // ---------------- INSERT ----------------
        public async Task<ApiResponse<object>> RegisterSchoolAsync(CreateSchoolRequest req, CancellationToken ct = default)
        {
            try
            {
                var code = req.SchoolCode.Trim();
                var gstin = Clean(req.SchoolGstin)?.ToUpperInvariant();
                var pan = Clean(req.SchoolPan)?.ToUpperInvariant();

                var duplicates = await _repo.GetDuplicateFieldsAsync(code, gstin, pan, null, Clean(req.Email), Clean(req.MobileNumber));
                if (duplicates.Count > 0)
                {
                    var contactDups = duplicates.Where(d => d == "Email" || d == "Mobile number").ToList();
                    var others = duplicates.Except(contactDups).ToList();
                    var parts = new List<string>();
                    if (others.Count > 0) parts.Add($"Already exists: {string.Join(", ", others)}");
                    if (contactDups.Count == 2) parts.Add("This email and phone number already exist");
                    else if (contactDups.Count == 1) parts.Add(contactDups[0] == "Email" ? "This email already exists" : "This phone number already exists");
                    return Fail(409, string.Join(". ", parts));
                }

                var unusable = await UnusableSelectionsAsync(req.SchoolTypeId, req.SchoolLevelId, req.BoardTypeId, req.Contacts.Select(c => c.StatusId), ct);
                if (unusable != null) return unusable;

                // The school's current academic year: validated and NAMED here (the client never sends the name); saved in the same transaction as the school
                var plan = AcademicYearRules.ForRegistration(req.CurrentAcademicYear, SchoolClock.Today());
                if (plan.Error != null) return Fail(400, plan.Error);

                var roleId = await _repo.GetRoleIdByNameAsync(RoleNames.SchoolAdmin);
                if (roleId == null)
                    return ConfigError($"Role '{RoleNames.SchoolAdmin}' is missing in lut_roles");

                // New schools always start Active, looked up by name so no sid is hard-coded
                var activeStatusId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType);
                if (activeStatusId == null)
                    return ConfigError($"Status '{StatusNames.Active}' ({StatusNames.GeneralType}) is missing in lut_status");

                // Every new school starts a free trial whose length is set by the Active subscription pricing row
                var trialDays = await _repo.GetActiveTrialDaysAsync();
                if (trialDays == null)
                    return ConfigError("No active row in tb_subscription_pricing");

                var now = DateTime.UtcNow;
                // {prefix}{yyMMdd}{seq}: prefix from the short name (or name), seq = how many schools registered today + 1
                var prefix = SchoolIdHelper.GenerateSchoolIdPrefix(req.SchoolShortName, req.SchoolName);
                var seq = await _repo.GetSchoolCountForDateAsync(DateOnly.FromDateTime(now), ct) + 1;
                var schoolId = SchoolIdHelper.Build(prefix, now, seq);
                // {prefix}{seq:D3}, counted per prefix over all time (DPS001, DPS002, ...): the building block for
                // student/employee login ids, so it is unique across schools and never changes afterwards
                var shortSeq = await _repo.GetSchoolCountForShortCodePrefixAsync(prefix, ct) + 1;
                var shortCode = SchoolIdHelper.BuildShortCode(prefix, shortSeq);

                var school = new TbSchools
                {
                    SchoolId = schoolId,
                    SchoolCode = code,
                    SchoolShortCode = shortCode,
                    SchoolStatusId = activeStatusId,     // set here, never taken from the client
                    CreatedAt = now
                };
                ApplySchoolFields(school, req, now);     // does not touch SchoolStatusId
                school.SchoolGstin = gstin;
                school.SchoolPan = pan;

                foreach (var c in req.Contacts)
                {
                    var contact = new TbSchoolContacts { SchoolId = schoolId, CreatedAt = now };
                    ApplyContactFields(contact, c, now);
                    school.Contacts.Add(contact);
                }

                var tempPassword = PasswordHelper.GenerateTemporaryPassword();
                var user = new TbUsers
                {
                    SchoolId = schoolId,
                    UserType = UserTypes.SchoolId,
                    OrgUserId = schoolId,                // the login id; display_name is only a label
                    DisplayName = school.SchoolName,
                    Email = school.Email,
                    MobileNumber = school.MobileNumber,
                    PasswordHash = PasswordHelper.Hash(tempPassword),
                    IsFirstLogin = true,
                    StatusId = activeStatusId,           // login starts Active together with the school
                    CreatedAt = now,
                    UpdatedAt = now,
                    UserRoles = { new TbUserRoles { RoleId = roleId.Value, CreatedAt = now } }
                };

                var trialStart = SchoolClock.Today();
                var subscription = new TbSchoolSubscription
                {
                    SchoolId = schoolId,
                    School = school,                     // makes EF insert the school first
                    Status = SubscriptionStatuses.Trial,
                    TrialStartDate = trialStart,
                    TrialEndDate = trialStart.AddDays(trialDays.Value),
                    CreatedAt = now,
                    UpdatedAt = now
                };

                var currentYear = new TbAcademicYears
                {
                    SchoolId = schoolId,
                    YearName = plan.Name,
                    StartDate = plan.Start,
                    EndDate = plan.End,
                    IsCurrent = true,
                    StatusId = activeStatusId,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                var financeCategories = FinanceRules.Suggested(schoolId, FinanceRules.Expense, now).Concat(FinanceRules.Suggested(schoolId, FinanceRules.Income, now)).ToList();
                await _repo.AddSchoolWithAdminUserAsync(school, user, subscription, currentYear, financeCategories);

                var recipientEmail = school.Contacts.FirstOrDefault(c => c.IsPrimary)?.Email ?? school.Email;
                var emailSent = false;

                if (!string.IsNullOrWhiteSpace(recipientEmail))
                {
                    try
                    {
                        var (subject, html) = EmailTemplates.SchoolAdminCredentials(
                            school.SchoolName, school.SchoolId, user.OrgUserId!, tempPassword, _config["Email:LoginUrl"]);
                        await _emailService.SendAsync(recipientEmail, subject, html);
                        emailSent = true;
                    }
                    catch (Exception ex)
                    {
                        // The school is already registered successfully — email failure must not fail this response.
                        // The exception TYPE only: neither the address nor the exception text (it can quote the address) is logged.
                        _logger.LogWarning("Failed to send the credentials email for school {SchoolId} ({Error})", schoolId, ex.GetType().Name);
                    }
                }
                else
                {
                    _logger.LogInformation("No contact/school email available to send credentials for school {SchoolId}", schoolId);
                }

                await StartWelcomeMessageAsync(school.SchoolId, user.UserId, school.SchoolName, school.WhatsAppNumber);

                return Ok(201, "School registered successfully", new SchoolRegistrationResponse
                {
                    School = SchoolMapper.ToResponse(school),
                    LoginId = user.OrgUserId!,
                    TemporaryPassword = tempPassword,
                    EmailSent = emailSent,
                    EmailSentTo = emailSent ? recipientEmail : null,
                    AcademicYearName = plan.Name,
                    Warnings = plan.Warnings
                });
            }
            catch (DbUpdateException ex) when (IsSchoolIdCollision(ex))
            {
                // Two registrations on the same day computed the same sequence number. Nothing was saved, and
                // nothing the admin typed is wrong, so the right move is simply to submit again.
                _logger.LogWarning(ex, "school_id collision while registering a school; the request should be retried");
                return Fail(409, "Registration ID collision — please submit again.");
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            {
                // Two requests raced past the duplicate check; the DB constraint caught it
                return Fail(409, "School code, GSTIN or PAN already exists");
            }
            catch (DbUpdateException ex) when (IsForeignKeyViolation(ex))
            {
                _logger.LogWarning(ex, "Invalid lookup/location reference while registering school");
                return Fail(400, InvalidSelectionMessage);
            }
            catch (Exception ex) { return Error(ex, "registering school"); }
        }

        /// <summary>
        /// The "school_welcome" WhatsApp message, after the school is saved. Both registration paths (Super Admin and the self-registration approval) come through RegisterSchoolAsync, so this is the one place.
        /// It runs after the response (the background queue) so Meta's timeout never holds up a registration; with no queue wired (unit tests) it runs inline. Only plain values are captured (no entity, no
        /// password). It can never fail or change the registration: the notifier does not throw, and anything unexpected here is swallowed with a warning that names only the error type.
        /// </summary>
        private async Task StartWelcomeMessageAsync(string schoolId, long userId, string schoolName, string? whatsAppNumber)
        {
            if (_welcome == null) return;
            try
            {
                if (_queue != null)
                    _queue.Enqueue((sp, token) => sp.GetRequiredService<ISchoolWelcomeNotifier>().SendAsync(schoolId, userId, schoolName, whatsAppNumber, token));
                else
                    await _welcome.SendAsync(schoolId, userId, schoolName, whatsAppNumber, CancellationToken.None);
            }
            catch (Exception ex)
            {
                _logger.LogWarning("The welcome WhatsApp message for school {SchoolId} could not be started ({Error})", schoolId, ex.GetType().Name);
            }
        }

        // ---------------- UPDATE ----------------
        public async Task<ApiResponse<object>> UpdateSchoolAsync(string schoolId, UpdateSchoolRequest req)
        {
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId, track: true);
                if (school == null) return Fail(404, "School not found");
                if (await _repo.IsPlatformSchoolAsync(schoolId)) return Fail(403, PlatformSchoolMessage);

                var gstin = Clean(req.SchoolGstin)?.ToUpperInvariant();
                var pan = Clean(req.SchoolPan)?.ToUpperInvariant();

                var duplicates = await _repo.GetDuplicateFieldsAsync(null, gstin, pan, excludeSchoolId: schoolId);
                if (duplicates.Count > 0)
                    return Fail(409, $"Already exists: {string.Join(", ", duplicates)}");

                // A value the school already has stays allowed even if it was deactivated later; only a NEW choice must be Active
                var knownContactStatus = school.Contacts.ToDictionary(x => x.ContactId, x => x.StatusId);
                var unusable = await UnusableSelectionsAsync(
                    req.SchoolTypeId == school.SchoolTypeId ? null : req.SchoolTypeId,
                    req.SchoolLevelId == school.SchoolLevelId ? null : req.SchoolLevelId,
                    req.BoardTypeId == school.BoardTypeId ? null : req.BoardTypeId,
                    req.Contacts.Where(c => !(c.ContactId.HasValue && knownContactStatus.TryGetValue(c.ContactId.Value, out var cur) && cur == c.StatusId)).Select(c => c.StatusId));
                if (unusable != null) return unusable;

                var now = DateTime.UtcNow;
                ApplySchoolFields(school, req, now);
                school.SchoolGstin = gstin;
                school.SchoolPan = pan;

                // Contacts: with ContactId = update, without = add. Nothing is deleted here.
                TbSchoolContacts? primary = null;
                foreach (var c in req.Contacts)
                {
                    TbSchoolContacts entity;
                    if (c.ContactId.HasValue)
                    {
                        var existing = school.Contacts.FirstOrDefault(x => x.ContactId == c.ContactId.Value);
                        if (existing == null)
                            return Fail(400, $"Contact {c.ContactId} does not belong to this school");
                        entity = existing;
                    }
                    else
                    {
                        entity = new TbSchoolContacts { SchoolId = school.SchoolId, CreatedAt = now };
                        school.Contacts.Add(entity);
                    }

                    ApplyContactFields(entity, c, now);
                    if (c.IsPrimary) primary = entity;
                }

                // Keep exactly one primary contact
                if (primary != null)
                    foreach (var other in school.Contacts.Where(x => !ReferenceEquals(x, primary)))
                        other.IsPrimary = false;

                await _repo.SaveChangesAsync();
                _partnerCache.Invalidate();   // the public school map shows the location of Active schools
                return Ok(200, "School updated successfully", SchoolMapper.ToResponse(school));
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            {
                return Fail(409, "GSTIN or PAN already exists");
            }
            catch (DbUpdateException ex) when (IsForeignKeyViolation(ex))
            {
                _logger.LogWarning(ex, "Invalid lookup/location reference while updating school {SchoolId}", schoolId);
                return Fail(400, InvalidSelectionMessage);
            }
            catch (Exception ex) { return Error(ex, "updating school"); }
        }

        // ---------------- MY SCHOOL (school id comes from the caller's token, never the client) ----------------
        private const string NoSchoolMessage = TenantMessages.NoSchool;

        public async Task<ApiResponse<object>> GetMySchoolAsync(string? schoolId, bool full)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, NoSchoolMessage);
            if (full) return await GetSchoolByIdAsync(schoolId);
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId);
                if (school == null) return Fail(404, "School not found");
                return Ok(200, "Successfully fetched", SchoolMapper.ToPublicProfile(school));
            }
            catch (Exception ex) { return Error(ex, "fetching school profile"); }
        }

        public async Task<ApiResponse<object>> GetSchoolStatsAsync(string? schoolId, CancellationToken ct, long? academicYearId = null)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, NoSchoolMessage);
            try
            {
                if (await _repo.GetSchoolByIdAsync(schoolId) == null) return Fail(404, "School not found");
                var c = await _repo.GetSchoolCountsAsync(schoolId, ct, academicYearId);
                if (c == null) return Fail(404, "Academic year not found for this school.");
                return Ok(200, "Successfully fetched", new SchoolStatsResponse { AcademicYearName = c.AcademicYearName, TotalStudents = c.Students, TotalEmployees = c.Employees, TotalClasses = c.Classes, TotalSections = c.Sections });
            }
            catch (Exception ex) { return Error(ex, "fetching school statistics"); }
        }

        public async Task<ApiResponse<object>> GetMyBrandAsync(string? schoolId)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, NoSchoolMessage);
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId);
                if (school == null) return Fail(404, "School not found");
                return Ok(200, "Successfully fetched", new SchoolBrandResponse { SchoolName = school.SchoolName, LogoUrl = school.LogoUrl });
            }
            catch (Exception ex) { return Error(ex, "fetching school brand"); }
        }

        public async Task<ApiResponse<object>> UpdateMySchoolAsync(string? schoolId, UpdateMySchoolProfileRequest req)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Fail(400, NoSchoolMessage);
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId, track: true);
                if (school == null) return Fail(404, "School not found");

                var gstin = Clean(req.SchoolGstin)?.ToUpperInvariant();
                var pan = Clean(req.SchoolPan)?.ToUpperInvariant();

                var duplicates = await _repo.GetDuplicateFieldsAsync(null, gstin, pan, excludeSchoolId: schoolId);
                if (duplicates.Count > 0)
                    return Fail(409, $"Already exists: {string.Join(", ", duplicates)}");

                // Subscription, status, code and logo are intentionally not touched here
                school.SchoolName = req.SchoolName.Trim();
                school.SchoolShortName = Clean(req.SchoolShortName);
                school.SchoolTypeId = req.SchoolTypeId;
                school.SchoolLevelId = req.SchoolLevelId;
                school.BoardTypeId = req.BoardTypeId;
                school.SchoolEstablishYear = req.SchoolEstablishYear;
                school.AffiliationNumber = Clean(req.AffiliationNumber);
                school.UdiseCode = Clean(req.UdiseCode);
                school.BoardSchoolCode = Clean(req.BoardSchoolCode);
                school.SchoolGstin = gstin;
                school.SchoolPan = pan;
                school.CountryId = req.CountryId;
                school.StateId = req.StateId;
                school.DistrictId = req.DistrictId;
                school.CityId = req.CityId;
                school.AddressLine1 = Clean(req.AddressLine1);
                school.AddressLine2 = Clean(req.AddressLine2);
                school.Pincode = Clean(req.Pincode);
                school.Email = Clean(req.Email);
                school.MobileNumber = Clean(req.MobileNumber);
                school.WhatsAppNumber = PhoneNumbers.WhatsAppFor(req.WhatsAppNumber, req.WhatsAppSameAsMobile, req.MobileNumber);   // Latitude / Longitude are NOT touched: the Super Admin's
                school.Website = Clean(req.Website);
                school.UpdatedAt = DateTime.UtcNow;

                await _repo.SaveChangesAsync();
                _partnerCache.Invalidate();   // the public school map shows the location of Active schools
                return Ok(200, "School profile updated successfully", SchoolMapper.ToResponse(school));
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            {
                return Fail(409, "GSTIN or PAN already exists");
            }
            catch (DbUpdateException ex) when (IsForeignKeyViolation(ex))
            {
                _logger.LogWarning(ex, "Invalid lookup/location reference while updating own profile for {SchoolId}", schoolId);
                return Fail(400, InvalidSelectionMessage);
            }
            catch (Exception ex) { return Error(ex, "updating school profile"); }
        }

        public Task<ApiResponse<object>> UploadMyLogoAsync(string? schoolId, Stream content, string fileName, long length, CancellationToken ct) =>
            string.IsNullOrWhiteSpace(schoolId)
                ? Task.FromResult(Fail(400, NoSchoolMessage))
                : UploadLogoAsync(schoolId, content, fileName, length, ct);

        public Task<ApiResponse<object>> RemoveMyLogoAsync(string? schoolId) =>
            string.IsNullOrWhiteSpace(schoolId) ? Task.FromResult(Fail(400, NoSchoolMessage)) : RemoveLogoAsync(schoolId);

        // ---------------- TOGGLE STATUS ----------------
        public async Task<ApiResponse<object>> ToggleSchoolStatusAsync(string schoolId)
        {
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId, track: true);
                if (school == null) return Fail(404, "School not found");
                if (await _repo.IsPlatformSchoolAsync(schoolId)) return Fail(403, PlatformSchoolMessage);

                var activeId = await _repo.GetStatusIdByNameAsync(StatusNames.Active, StatusNames.GeneralType);
                var inactiveId = await _repo.GetStatusIdByNameAsync(StatusNames.Inactive, StatusNames.GeneralType);
                if (activeId == null || inactiveId == null)
                    return ConfigError("'Active'/'Inactive' general status is missing in lut_status");

                var newStatusId = school.SchoolStatusId == activeId ? inactiveId : activeId;
                var now = DateTime.UtcNow;

                school.SchoolStatusId = newStatusId;
                school.UpdatedAt = now;

                // The SCHOOL's status alone gates every login of the school (AuthService.IsActive checks user AND school), so toggling the school
                // never touches the admin login's status, in either direction.

                await _repo.SaveChangesAsync();
                _partnerCache.Invalidate();   // the public school map shows the location of Active schools

                var message = newStatusId == activeId ? "School activated successfully" : "School deactivated successfully";
                return Ok(200, message, SchoolMapper.ToResponse(school));
            }
            catch (Exception ex) { return Error(ex, "toggling school status"); }
        }

        // ---------------- LOGO ----------------
        public async Task<ApiResponse<object>> UploadLogoAsync(
            string schoolId, Stream content, string fileName, long length, CancellationToken ct)
        {
            string? savedUrl = null;
            var committed = false;
            try
            {
                var (image, error) = await ImageUploadValidator.ValidateAsync(content, fileName, length, "Logo", ct);
                if (image == null) return Fail(400, error!);
                using var _ = image;

                var school = await _repo.GetSchoolByIdAsync(schoolId, track: true);
                if (school == null) return Fail(404, "School not found");
                if (await _repo.IsPlatformSchoolAsync(schoolId, ct)) return Fail(403, PlatformSchoolMessage);
                if (!SchoolCodeRules.IsFolderSafe(school.SchoolCode))
                    return Fail(400, "This school's code can't be used as a folder name. Please contact support.");

                savedUrl = await _storage.SaveSchoolLogoAsync(school.SchoolCode, image.Content, image.Extension, ct);

                var oldUrl = school.LogoUrl;
                school.LogoUrl = savedUrl;
                school.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync();
                _partnerCache.Invalidate();   // the public school map shows the location of Active schools
                committed = true;

                if (!string.IsNullOrEmpty(oldUrl)) _storage.Delete(oldUrl);   // replaced: remove the previous file

                return Ok(200, "Logo uploaded successfully", SchoolMapper.ToResponse(school));
            }
            catch (Exception ex)
            {
                if (savedUrl != null && !committed) _storage.Delete(savedUrl);   // no orphan file if the DB save failed
                return Error(ex, "uploading logo");
            }
        }

        public async Task<ApiResponse<object>> RemoveLogoAsync(string schoolId)
        {
            try
            {
                var school = await _repo.GetSchoolByIdAsync(schoolId, track: true);
                if (school == null) return Fail(404, "School not found");
                if (await _repo.IsPlatformSchoolAsync(schoolId)) return Fail(403, PlatformSchoolMessage);

                var oldUrl = school.LogoUrl;
                if (string.IsNullOrEmpty(oldUrl))
                    return Ok(200, "School has no logo", SchoolMapper.ToResponse(school));

                school.LogoUrl = null;
                school.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync();
                _partnerCache.Invalidate();   // the public school map shows the location of Active schools

                _storage.Delete(oldUrl);
                return Ok(200, "Logo removed successfully", SchoolMapper.ToResponse(school));
            }
            catch (Exception ex) { return Error(ex, "removing logo"); }
        }

        // ---------------- helpers ----------------
        /// <summary>A 400 naming the selections that are not Active / not valid, or null when all are fine. A null id is skipped.</summary>
        private async Task<ApiResponse<object>?> UnusableSelectionsAsync(long? typeId, long? levelId, long? boardId, IEnumerable<int?> contactStatusIds, CancellationToken ct = default)
        {
            var bad = await _repo.FindUnusableSelectionsAsync(new SchoolSelections(typeId, levelId, boardId, contactStatusIds.Where(i => i.HasValue).Select(i => i!.Value).ToList()), ct) ?? new List<string>();
            return bad.Count == 0 ? null : Fail(400, $"{string.Join(", ", bad)} can't be used: choose an Active option.");
        }

        private static void ApplySchoolFields(TbSchools s, SchoolBaseRequest r, DateTime now)
        {
            s.SchoolName = r.SchoolName.Trim();
            s.SchoolShortName = Clean(r.SchoolShortName);
            s.SchoolTypeId = r.SchoolTypeId;
            s.SchoolLevelId = r.SchoolLevelId;
            s.BoardTypeId = r.BoardTypeId;
            s.SchoolEstablishYear = r.SchoolEstablishYear;
            s.AffiliationNumber = Clean(r.AffiliationNumber);
            s.UdiseCode = Clean(r.UdiseCode);
            s.BoardSchoolCode = Clean(r.BoardSchoolCode);
            s.CountryId = r.CountryId;
            s.StateId = r.StateId;
            s.DistrictId = r.DistrictId;
            s.CityId = r.CityId;
            s.AddressLine1 = Clean(r.AddressLine1);
            s.AddressLine2 = Clean(r.AddressLine2);
            s.Pincode = Clean(r.Pincode);
            s.Email = Clean(r.Email);
            s.MobileNumber = Clean(r.MobileNumber);
            s.WhatsAppNumber = PhoneNumbers.WhatsAppFor(r.WhatsAppNumber, r.WhatsAppSameAsMobile, r.MobileNumber);
            s.Latitude = r.Latitude;          // the Super Admin's fields: this method is only used by register and the Super Admin's update
            s.Longitude = r.Longitude;
            s.Website = Clean(r.Website);
            //s.LogoUrl = Clean(r.LogoUrl);
            s.UpdatedAt = now;
        }

        private static void ApplyContactFields(TbSchoolContacts c, SchoolContactRequest r, DateTime now)
        {
            c.ContactType = r.ContactType.Trim();
            c.ContactName = r.ContactName.Trim();
            c.Designation = Clean(r.Designation);
            c.Email = Clean(r.Email);
            c.MobileNumber = Clean(r.MobileNumber);
            c.AlternateMobileNumber = Clean(r.AlternateMobileNumber);
            c.IsPrimary = r.IsPrimary;
            c.StatusId = r.StatusId;
            c.UpdatedAt = now;
        }

        // Empty strings become null so blank GSTIN/PAN never collide on the unique constraints
        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static bool IsUniqueViolation(DbUpdateException ex) =>
            ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

        // The school id is the school's primary key and (as the login id) the user's org_user_id, and the short code is
        // derived from the same day-independent count, so a colliding id shows up as one of these constraints rather
        // than as the school code / GSTIN / PAN ones.
        private static bool IsSchoolIdCollision(DbUpdateException ex) =>
            ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } pg
            && pg.ConstraintName is "tb_schools_pkey" or "uq_tb_schools_short_code" or "uq_tb_users_school_org_user";

        private static bool IsForeignKeyViolation(DbUpdateException ex) =>
            ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation };

        private static ApiResponse<object> Ok(int code, string message, object data) =>
            new() { Status = true, StatusCode = code, Message = message, Data = data };

        private static ApiResponse<object> Fail(int code, string message) =>
            new() { Status = false, StatusCode = code, Message = message, Data = null };

        private ApiResponse<object> Error(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Fail(500, "Something went wrong. Please try again later.");
        }

        // Missing seed data: detail goes to the log, the client gets a generic message
        private ApiResponse<object> ConfigError(string detail)
        {
            _logger.LogError("Configuration problem: {Detail}", detail);
            return Fail(500, "The system is not configured correctly. Please contact support.");
        }
    }
}