# WhatsApp message templates for Meta (parent accounts) — to submit in WhatsApp Manager

Status: for the owner to submit. Written 26 Nov 2026 with stage 6a. Nothing is sent until the templates are APPROVED, the settings in `Docs/configuration.md` ("WhatsApp and parent accounts") are filled in, and `WhatsApp:Enabled` is `true`.

## Rules these texts follow (Meta's template rules)
- Category **UTILITY** for all of them (they are about an account the parent already has a relationship with). Do **not** submit them as Marketing. Meta decides the final category; if it re-categorises one as Marketing, edit the text (remove anything promotional) and resubmit.
- Language **English (en)**. (A Hindi version of each can be added later under the same name; the code sends `WhatsApp:Language`.)
- A variable never starts or ends the body, and two variables are never next to each other.
- **No password is ever in a message.** Every message with a link uses the button: the button's URL has ONE variable at the end, and that variable is the one-time token. The token is single use and expires (72 hours for a set-password link, 1 hour for a reset link).
- The school's name is a variable in every template, so a message sent from the platform's number (until the school's own sender is ACTIVE) still says which school it is from.
- Variables are written `{{1}}`, `{{2}}` … in the order below. The code builds them in `ParentTemplates` (service layer); a test checks that this file and the code agree on the template names and the number of variables.
- Replace `https://YOUR-SITE` with the real website address (the same value as `ParentAccounts:WebBaseUrl`).

---

## 1. `parent_account_ready`
- **Category:** Utility  **Language:** English (en)
- **Sent when:** a parent account is created (at Confirm Admission, or by the School Admin's bulk action).
- **Header / footer:** none.
- **Body:**
  ```
  Hello {{1}}, {{2}} has been admitted to {{3}}. Your parent login ID is {{4}}. Use the button below to choose your own password. The link works once and expires in {{5}} hours.
  ```
- **Variables:** `{{1}}` parent's name · `{{2}}` child's name · `{{3}}` school name · `{{4}}` parent login ID · `{{5}}` hours the link works (72)
- **Button:** type **Call to action → Visit website → Dynamic**. Text `Set password`. URL `https://YOUR-SITE/parent/set-password?t={{1}}` (the one button variable is the one-time token).
- **Sample values for Meta's review:** `Asha Rao`, `Ravi Rao`, `Green Valley School`, `GVS001GD001`, `72`; button sample `Qm9X3kP0aT7vL2nR8sY4cE6wH1dJ5uZfG9bV-qA_MtI`

## 2. `parent_child_added`
- **Category:** Utility  **Language:** English (en)
- **Sent when:** another child is linked to a parent who already has an account (a sibling). No second account is created; the child appears on the family screen by itself.
- **Body:**
  ```
  Hello {{1}}, {{2}} of {{3}} has been added to your parent login. Your login ID is {{4}}. Sign in to see all your children together.
  ```
- **Variables:** `{{1}}` parent's name · `{{2}}` child's name · `{{3}}` school name · `{{4}}` parent login ID
- **Button:** **Call to action → Visit website → Static**. Text `Open SMSS`. URL `https://YOUR-SITE/login` (no variable).
- **Sample values:** `Asha Rao`, `Meera Rao`, `Green Valley School`, `GVS001GD001`

## 3. `parent_login_help`  (login help: "Forgot id or password")
- **Category:** Utility  **Language:** English (en)
- **Sent when:** a parent asks for their login ID or a new password with their registered WhatsApp number or email. It carries the login ID and a one-hour reset link. The answer on screen is the same whether or not the number matched; a number that matches parents in several schools gets one message per school.
- **Why this is Utility and not Authentication:** it carries the login ID and a reset **link**, not a code, and an Authentication template may carry only a one-time code and a copy-code button (decision of 26 Nov 2026: renamed from `parent_login_code` to `parent_login_help`).
- **If Meta rejects or re-categorises a template**, no code change is needed: the channel used for each purpose is a setting (`ParentAccounts:Channels:<PURPOSE>`, see `Docs/configuration.md`), so for example the reset link can go by email only until the template is approved.
- **Body:**
  ```
  Hello {{1}}, we received a request to recover your parent login for {{2}}. Your login ID is {{3}}. Use the button below to choose a new password. The link works once and expires in {{4}} minutes. If you did not ask for this, please ignore this message.
  ```
- **Variables:** `{{1}}` parent's name · `{{2}}` school name · `{{3}}` parent login ID · `{{4}}` minutes the link works (60)
- **Button:** **Call to action → Visit website → Dynamic**. Text `Choose new password`. URL `https://YOUR-SITE/parent/reset-password?t={{1}}`.
- **Sample values:** `Asha Rao`, `Green Valley School`, `GVS001GD001`, `60`; button sample `Qm9X3kP0aT7vL2nR8sY4cE6wH1dJ5uZfG9bV-qA_MtI`

## 4. `parent_student_login_ready`
- **Category:** Utility  **Language:** English (en)
- **Sent when:** the class teacher (own section) or the School Admin creates a student's login. The password is never sent; the link goes to the primary guardian's WhatsApp and email.
- **Body:**
  ```
  Hello {{1}}, a student login has been created for {{2}} at {{3}}. The student's login ID is {{4}}. Use the button below to set the student's password. The link works once and expires in {{5}} hours.
  ```
- **Variables:** `{{1}}` parent's name · `{{2}}` student's name · `{{3}}` school name · `{{4}}` the student's login ID · `{{5}}` hours the link works (72)
- **Button:** **Call to action → Visit website → Dynamic**. Text `Set password`. URL `https://YOUR-SITE/parent/set-password?t={{1}}`.
- **Sample values:** `Asha Rao`, `Ravi Rao`, `Green Valley School`, `GVS001ST014`, `72`; button sample as above.

## 5. `school_welcome`  (a school: not a parent)
- **Category:** Utility  **Language:** English (en)
- **Name:** `school_welcome`. (`school_registered` was submitted first and Meta rejected it; the code and the setting `WhatsApp:TemplateSchoolRegistered` use `school_welcome`.)
- **Sent when:** a school is registered, by the Super Admin or by an approved / auto-approved self-registration (both go through `SchoolRegistrationService.RegisterSchoolAsync`). It goes to the school's own WhatsApp number, from the platform's number (a new school has no ACTIVE sender). Purpose in the delivery log: `SCHOOL_REGISTERED`.
- **Resend welcome (Super Admin, Registered Schools list):** the same message is queued again through the same `SchoolWelcomeNotifier` (same purpose `SCHOOL_REGISTERED`, same delivery log), together with an email carrying a NEW temporary password. See "Resend welcome" in `CLAUDE.md`; the password never goes into this message.
- **The temporary password is NEVER in this message.** It goes by email only; this message only says the next steps were emailed.
- **Body:**
  ```
  Hello {{1}}, your school is now registered on SMSS. Your School ID is {{2}}. We have sent the next steps to your registered email address.
  ```
- **Variables:** `{{1}}` school name · `{{2}}` school id (also the School Admin's login id)
- **Button:** **Call to action → Visit website → Static**. Text `Sign in`. URL `https://smss-erp.digital/login` (no variable, so the code sends no button parameter).
- **Sample values for Meta's review:** `Green Valley School`, `GVSC261013001`

## 6. `student_ready`  (admission confirmed: parent notices, stage A)
- **Category:** Utility  **Language:** English (en)  **Status at Meta:** APPROVED (read from the WhatsApp Business Account on 23 Dec 2026)
- **Sent when:** an admission is confirmed, to the student's PRIMARY guardian only (stage A; not built yet when this was written). Purpose in the delivery log: `STUDENT_ADMITTED`. Off by default (`ParentNotices:StudentReady:Enabled`).
- **Overlap:** the same guardian already receives `parent_account_ready` or `parent_child_added` at the same moment. Default `ParentNotices:StudentReady:WhenAccountMessageSent` = `Skip`, so no parent gets two messages for one event.
- **Text:** exactly as approved by Meta. It has NO parent name and NO button.
- **Body:**
  ```
  Hello!
  We are pleased to inform you that {{1}} has been successfully enrolled in {{2}}.
  Student ID: {{3}}

  Welcome aboard! Thank you for choosing us.
  ```
- **Variables:** `{{1}}` student's name · `{{2}}` school name · `{{3}}` the student id

## 7. `parent_student_absent`  (parent notices, stage B)
- **Category:** Utility  **Language:** English (en)  **Status at Meta:** APPROVED (read on 23 Dec 2026)
- **Sent when:** a student is marked Absent TODAY (India date), to the primary guardian only, after the school's send time (default 11:00). Off by default twice: `ParentNotices:Enabled` and the School Admin's own switch (Notification settings). One message per student per date (database unique key on `tb_parent_alert_log`). A student with an Approved leave covering the date is skipped. Purpose in the delivery log: `ABSENT_ALERT`.
- **Text:** exactly as approved by Meta. No button.
- **Body:**
  ```
  Hello {{1}}, {{2}} was marked absent at {{3}} on {{4}}. If you think this is incorrect, please contact the school office.
  ```
- **Variables:** `{{1}}` parent's name · `{{2}}` student's name · `{{3}}` school name · `{{4}}` the date, written `dd MMM yyyy` (for example `23 Dec 2026`)

## 8. `parent_fee_due`  (parent notices, stage C)
- **Category:** Utility  **Language:** English (en)  **Status at Meta:** APPROVED (read on 23 Dec 2026)
- **Sent when:** the school's chosen day of the month (1 to 28, from the send time; a missed day is made up later in the month), to the primary guardian only, of a student who has an unpaid installment DUE IN THE SEND MONTH (a student whose only dues are older is not messaged: the push reminder covers them). One message per student per month (database unique key on `tb_parent_alert_log`, `period_key` = the first of the month). Purpose: `FEE_DUE_ALERT`. Off by default twice: `ParentNotices:Enabled` and the School Admin's own switch.
- **Amounts:** `{{5}}` is the total still owed on every unpaid installment of the current academic year due on or before the end of the send month (arrears included), plus what the student still owes from earlier academic years; late fee is not included. `{{6}}` is the latest due date among this month's unpaid installments.
- **Text:** exactly as approved by Meta. No button.
- **Body:**
  ```
  Hello {{1}}, the fee for {{2}} at {{3}} for {{4}} is due. Amount due is Rs {{5}} and the last date is {{6}}. If you have already paid, please ignore this message.
  ```
- **Variables:** `{{1}}` parent's name · `{{2}}` student's name · `{{3}}` school name · `{{4}}` the month (for example `December 2026`) · `{{5}}` the amount without a symbol (`12500`, or `12500.50` when there are paise) · `{{6}}` the last date, `dd MMM yyyy`

---

## Where each template is used
| Template | Purpose in the delivery log | Built in |
|---|---|---|
| `parent_account_ready` | `SET_PASSWORD` | 6b (account creation) |
| `parent_child_added` | `CHILD_ADDED` | 6b (sibling link) |
| `parent_login_help` | `RESET_PASSWORD` | 6b (forgot id or password) |
| `parent_student_login_ready` | `STUDENT_LOGIN` | 6b (student login by link) |
| `school_welcome` | `SCHOOL_REGISTERED` | school registration (`SchoolWelcomeNotifier`, queued after the school is saved) |
| `student_ready` | `STUDENT_ADMITTED` | parent notices stage A (not built yet) |
| `parent_student_absent` | `ABSENT_ALERT` | parent notices stage B (`ParentAlertService`, `ParentAlertsHostedService`) |
| `parent_fee_due` | `FEE_DUE_ALERT` | parent notices stage C (`ParentAlertService`, `ParentAlertsHostedService`) |

In stage 6a the sender, the templates' variable builders, the delivery log and the webhook exist and are tested. Stage 6b uses the four parent templates; `school_welcome` is sent by school registration.

## After Meta approves them
1. Set `WhatsApp:TemplateParent…` and `WhatsApp:TemplateSchoolRegistered` only if Meta made you use a different name (the defaults are the names above).
2. Set the settings listed under "WhatsApp and parent accounts" in `Docs/configuration.md` as user-secrets / environment variables on the server.
3. Register the webhook in Meta's app dashboard: callback URL `https://YOUR-API/api/webhooks/whatsapp`, verify token = the value of `WhatsApp:WebhookVerifyToken`, subscribe to the `messages` field.
4. Switch `WhatsApp:Enabled` to `true` and `WhatsApp:Sender` to `Cloud`. Until then the log-only sender is used and the delivery log shows `LOGGED`.
