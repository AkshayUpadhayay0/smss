using System;
using System.Collections.Generic;
using System.Text;

namespace smss_api_service_layer.helper
{
    public static class EmailTemplates
    {
        public static (string Subject, string Html) SchoolAdminCredentials(
            string schoolName, string schoolId, string loginId, string temporaryPassword, string? loginUrl)
        {
            var subject = $"Your SMSS login for {schoolName}";
            var loginLine = string.IsNullOrEmpty(loginUrl)
                ? ""
                : $"<p>Login here: <a href=\"{loginUrl}\">{loginUrl}</a></p>";

            var html = $@"
                <p>Hello,</p>
                <p><strong>{Enc(schoolName)}</strong> (School ID: {Enc(schoolId)}) has been registered on SMSS.</p>
                <p>Your login details:</p>
                <ul>
                    <li><strong>Login ID:</strong> {loginId}</li>
                    <li><strong>Temporary Password:</strong> {temporaryPassword}</li>
                </ul>
                <p>You will be asked to set a new password the first time you log in. Please do not share this email.</p>
                {loginLine}";

            return (subject, html);
        }

        /// <summary>Resend welcome: a NEW temporary password for the School Admin login. Everything typed or stored is HTML-encoded; the old password no longer works.</summary>
        public static (string Subject, string Html) SchoolWelcomeResent(string schoolName, string schoolId, string loginId, string temporaryPassword, string? loginUrl)
        {
            var subject = $"Your new SMSS login for {schoolName}";
            var loginLine = string.IsNullOrEmpty(loginUrl) ? "" : $"<p>Login here: <a href=\"{Enc(loginUrl)}\">{Enc(loginUrl)}</a></p>";
            var html = $@"
                <p>Hello,</p>
                <p>A new temporary password was set for <strong>{Enc(schoolName)}</strong> (School ID: {Enc(schoolId)}) on SMSS. Your earlier password no longer works.</p>
                <p>Your login details:</p>
                <ul>
                    <li><strong>Login ID:</strong> {Enc(loginId)}</li>
                    <li><strong>Temporary Password:</strong> {Enc(temporaryPassword)}</li>
                </ul>
                <p>You will be asked to set a new password the first time you log in. Please do not share this email.</p>
                {loginLine}";
            return (subject, html);
        }

        private static string Enc(string? s) => System.Net.WebUtility.HtmlEncode(s ?? string.Empty);

        // ---------------- to our own team. The subjects are fixed text; everything a visitor typed is HTML-encoded ----------------
        public static (string Subject, string Html) TeamEnquiry(smss_api_service_layer.@interface.TeamEnquiryNotice n, string? adminLink) =>
            (n.IsDemo ? "SMSS: new demo request" : "SMSS: new contact enquiry", TeamHtml(
                n.IsDemo ? "A new demo request was received." : "A new contact enquiry was received.", adminLink,
                ("Name", n.FullName), ("Designation", n.Designation), ("School", n.SchoolName), ("Email", n.Email), ("Phone", n.Phone), ("City", n.City),
                ("Students", n.StudentCountRange), ("Subject", n.Subject),
                ("Preferred date", n.PreferredDemoDate?.ToString("dd MMM yyyy", System.Globalization.CultureInfo.InvariantCulture)),
                ("Preferred time", n.PreferredTimeSlot), ("Message", n.Message)));

        public static (string Subject, string Html) TeamRegistration(smss_api_service_layer.@interface.TeamRegistrationNotice n, string? adminLink) =>
            (n.SchoolCreated ? "SMSS: new school registration (created)" : "SMSS: new school registration (waiting for review)", TeamHtml(
                n.SchoolCreated ? "A school registered and has been created." : "A school registration is waiting for review.", adminLink,
                ("School", n.SchoolName), ("UDISE code", n.SchoolCode), ("Academic year starts", n.AcademicStartYear.ToString()), ("School mobile", n.SchoolMobile),
                ("WhatsApp", n.WhatsAppNumber), ("Contact", n.ContactName), ("Contact type", n.ContactType), ("Contact email", n.ContactEmail), ("Contact mobile", n.ContactMobile)));

        private static string TeamHtml(string intro, string? adminLink, params (string Label, string? Value)[] fields)
        {
            var rows = string.Concat(fields.Where(f => !string.IsNullOrWhiteSpace(f.Value)).Select(f =>
                $"<li><strong>{f.Label}:</strong> {string.Join("<br>", f.Value!.Split('\n').Select(l => Enc(l.TrimEnd('\r'))))}</li>"));
            var link = adminLink == null ? "" : $"<p><a href=\"{Enc(adminLink)}\">Open in SMSS</a></p>";
            return $"<p>{intro}</p><ul>{rows}</ul>{link}";
        }

        /// <summary>The self-service registration's email code. It deliberately contains nothing the visitor typed.</summary>
        public static (string Subject, string Html) RegistrationCode(string code, int minutes) =>
            ("Your SMSS verification code", $@"
                <p>Hello,</p>
                <p>Your code to continue the SMSS school registration is:</p>
                <p style=""font-size:24px;letter-spacing:4px""><strong>{Enc(code)}</strong></p>
                <p>It works for {minutes} minutes. If you did not ask for it, you can ignore this email.</p>");

        public static (string Subject, string Html) RegistrationRejected(string schoolName, string? reason)
        {
            // escaped line by line, so the reason keeps its line breaks and nothing in it is read as HTML
            var reasonLine = string.IsNullOrWhiteSpace(reason)
                ? ""
                : $"<p><strong>Reason:</strong> {string.Join("<br>", reason.Split('\n').Select(l => Enc(l.TrimEnd('\r'))))}</p>";
            return ("Your SMSS school registration request", $@"
                <p>Hello,</p>
                <p>We could not approve the registration request for <strong>{Enc(schoolName)}</strong>.</p>
                {reasonLine}
                <p>If you think this is a mistake, please contact us.</p>");
        }

        public static (string Subject, string Html) ApplicationSubmitted(string applicantName, string applicationNumber, string schoolName)
        {
            var subject = $"Application {applicationNumber} received - {schoolName}";
            var html = $@"
                <p>Hello,</p>
                <p>The admission application for <strong>{Enc(applicantName)}</strong> has been received by <strong>{Enc(schoolName)}</strong>.</p>
                <p><strong>Application number:</strong> {Enc(applicationNumber)}</p>
                <p>The school will review the application and get back to you. Please keep this number for reference.</p>";
            return (subject, html);
        }

        public static (string Subject, string Html) ApplicationApproved(string applicantName, string applicationNumber, string schoolName)
        {
            var subject = $"Application {applicationNumber} approved - {schoolName}";
            var html = $@"
                <p>Hello,</p>
                <p>Good news: the admission application for <strong>{Enc(applicantName)}</strong> to <strong>{Enc(schoolName)}</strong> has been approved.</p>
                <p><strong>Application number:</strong> {Enc(applicationNumber)}</p>
                <p>The school will contact you about the next steps to complete the admission.</p>";
            return (subject, html);
        }

        public static (string Subject, string Html) StudentIdAssigned(string studentName, string studentId, string schoolName)
        {
            var subject = $"Student ID assigned - {schoolName}";
            var html = $@"
                <p>Hello,</p>
                <p><strong>{Enc(studentName)}</strong> is now a student of <strong>{Enc(schoolName)}</strong>.</p>
                <p><strong>Student ID:</strong> {Enc(studentId)}</p>
                <p>Please keep this ID: it is also the Login ID once a student login is created.</p>";
            return (subject, html);
        }

        public static (string Subject, string Html) StudentCredentials(
            string studentName, string schoolName, string loginId, string temporaryPassword, string? loginUrl)
        {
            var subject = $"Your SMSS student login for {schoolName}";
            var loginLine = string.IsNullOrEmpty(loginUrl)
                ? ""
                : $"<p>Login here: <a href=\"{loginUrl}\">{loginUrl}</a></p>";

            var html = $@"
                <p>Hello,</p>
                <p>A student login has been created for <strong>{studentName}</strong> at <strong>{schoolName}</strong> on SMSS.</p>
                <p>Login details:</p>
                <ul>
                    <li><strong>Login ID:</strong> {loginId}</li>
                    <li><strong>Temporary Password:</strong> {temporaryPassword}</li>
                </ul>
                <p>The password must be changed the first time you log in. Please do not share this email.</p>
                {loginLine}";

            return (subject, html);
        }

        public static (string Subject, string Html) EmployeeCredentials(
            string employeeName, string schoolName, string loginId, string temporaryPassword, string? loginUrl)
        {
            var subject = $"Your SMSS login for {schoolName}";
            var loginLine = string.IsNullOrEmpty(loginUrl)
                ? ""
                : $"<p>Login here: <a href=\"{loginUrl}\">{loginUrl}</a></p>";

            var html = $@"
                <p>Hello {employeeName},</p>
                <p>A login has been created for you at <strong>{schoolName}</strong> on SMSS.</p>
                <p>Login details:</p>
                <ul>
                    <li><strong>Login ID:</strong> {loginId}</li>
                    <li><strong>Temporary Password:</strong> {temporaryPassword}</li>
                </ul>
                <p>The password must be changed the first time you log in. Please do not share this email.</p>
                {loginLine}";

            return (subject, html);
        }

        /// <summary>Driver login credentials. Names are HTML-encoded (they come from a form).</summary>
        public static (string Subject, string Html) DriverCredentials(
            string driverName, string schoolName, string loginId, string temporaryPassword, string? loginUrl)
        {
            var name = System.Net.WebUtility.HtmlEncode(driverName);
            var school = System.Net.WebUtility.HtmlEncode(schoolName);
            var subject = $"Your SMSS login for {schoolName}";
            var loginLine = string.IsNullOrEmpty(loginUrl) ? "" : $"<p>Login here: <a href=\"{System.Net.WebUtility.HtmlEncode(loginUrl)}\">{System.Net.WebUtility.HtmlEncode(loginUrl)}</a></p>";

            var html = $@"
                <p>Hello {name},</p>
                <p>A driver login has been created for you at <strong>{school}</strong> on SMSS.</p>
                <p>Login details:</p>
                <ul>
                    <li><strong>Login ID:</strong> {loginId}</li>
                    <li><strong>Temporary Password:</strong> {temporaryPassword}</li>
                </ul>
                <p>The password must be changed the first time you log in. Please do not share this email.</p>
                {loginLine}";

            return (subject, html);
        }

        public static (string Subject, string Html) SuperAdminWelcome(string displayName, string orgUserId, string? loginUrl)
        {
            var subject = "Your SMSS Super Admin account is ready";
            var loginLine = string.IsNullOrEmpty(loginUrl)
                ? ""
                : $"<p>Login here: <a href=\"{loginUrl}\">{loginUrl}</a></p>";

            var html = $@"
                <p>Hello {displayName},</p>
                <p>Your Super Admin account has been created on SMSS.</p>
                <p><strong>Login ID:</strong> {orgUserId}</p>
                <p>Use the password you set during setup to log in.</p>
                {loginLine}";

            return (subject, html);
        }

        // ------------------------------------------------------------------------------------------------ parent accounts (stage 6): a one-time LINK, never a password
        private static string LinkButton(string link, string text) => $"<p><a href=\"{Enc(link)}\">{Enc(text)}</a></p>";

        public static (string Subject, string Html) ParentAccountReady(string guardianName, string childName, string schoolName, string loginId, string link, int linkHours)
        {
            var subject = $"Your parent login for {schoolName}";
            var html = $@"
                <p>Hello {Enc(guardianName)},</p>
                <p><strong>{Enc(childName)}</strong> has been admitted to <strong>{Enc(schoolName)}</strong>. A parent login has been created for you.</p>
                <p><strong>Your login ID:</strong> {Enc(loginId)}</p>
                <p>Use the link below to choose your own password. The link works once and expires in {linkHours} hours.</p>
                {LinkButton(link, "Set your password")}
                <p>If you did not expect this message, you can ignore it.</p>";
            return (subject, html);
        }

        public static (string Subject, string Html) ParentChildAdded(string guardianName, string childName, string schoolName, string loginId, string? loginUrl)
        {
            var subject = $"{childName} was added to your parent login";
            var html = $@"
                <p>Hello {Enc(guardianName)},</p>
                <p><strong>{Enc(childName)}</strong> of <strong>{Enc(schoolName)}</strong> has been added to your parent login. Sign in to see all your children.</p>
                <p><strong>Your login ID:</strong> {Enc(loginId)}</p>
                {(string.IsNullOrEmpty(loginUrl) ? "" : LinkButton(loginUrl, "Open the login page"))}";
            return (subject, html);
        }

        public static (string Subject, string Html) ParentLoginHelp(string guardianName, string schoolName, string loginId, string link, int linkMinutes)
        {
            var subject = "Your parent login details";
            var html = $@"
                <p>Hello {Enc(guardianName)},</p>
                <p>We received a request to recover your parent login for <strong>{Enc(schoolName)}</strong>.</p>
                <p><strong>Your login ID:</strong> {Enc(loginId)}</p>
                <p>Use the link below to choose a new password. The link works once and expires in {linkMinutes} minutes.</p>
                {LinkButton(link, "Choose a new password")}
                <p>If you did not ask for this, you can ignore it: your password has not changed.</p>";
            return (subject, html);
        }

        public static (string Subject, string Html) ParentStudentLoginReady(string guardianName, string studentName, string schoolName, string studentLoginId, string link, int linkHours)
        {
            var subject = $"Student login for {studentName} - {schoolName}";
            var html = $@"
                <p>Hello {Enc(guardianName)},</p>
                <p>A student login has been created for <strong>{Enc(studentName)}</strong> at <strong>{Enc(schoolName)}</strong>.</p>
                <p><strong>The student's login ID:</strong> {Enc(studentLoginId)}</p>
                <p>Use the link below to set the student's password. The link works once and expires in {linkHours} hours.</p>
                {LinkButton(link, "Set the student's password")}";
            return (subject, html);
        }
    }
}
