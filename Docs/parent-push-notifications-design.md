# SMSS — Parent Push Notifications (fee due soon, fee overdue, absence, notices)

Status: DESIGN AGREED 24 Dec 2026, nothing built. Supersedes the recipient decision in claude/push-notification-design.md (student login). Also note: claude/guardian-portal-design.md still says "nothing built"; parent accounts, parent login and the mobile family screens are now built (ParentAccountService, JwtTokenGenerator guardian_id claim, smss-mobile app/(family)).

## 1. Rules (owner, 24 Dec 2026)
- Fee due soon: once a day per parent from N days before the due date (default 4; due 10th means 6th to 9th) to the day before. The due date itself gets one "due today" message.
- Fee overdue: up to 3 times a day (per-school times, default 09:00, 14:00, 18:00 IST) after the due date until paid. Optional per-school cap on overdue days (default no cap).
- Absence: push to the primary guardian, same rules as the WhatsApp absence alert (once per student per day, approved leave skipped, after absent_alert_send_time, default 11:00).
- School notices: push to the notice's audience when published; once per user; edits and deletes never re-send; old notices are never pushed.
- One combined message per parent per slot (not per child); "and N more" when names do not fit.
- Text shows student name and due date, never an amount. Notices: title only, no body.
- Overdue definition stays the Fee module's single definition (GetFeeAggregatesAsync); due-soon uses a new query with the same "still owed" test.

## 2. Decisions
- Previous decision: fee push goes to the Student login, neutral text, no name. New decision: primary guardian's login, with student names and due dates, never an amount. Reason: parents pay and parent logins now exist. Impact: students stop getting fee pushes; preview, settings text and push tests are rewritten.
- Consent: push does not need the WhatsApp consent tick (the parent allows notifications on the phone).
- Overdue day cap counts from the most recent missed due date, so a new missed installment restarts reminders.
- Staff notices: School Admin phones also register; Principal and Accountant have no mobile screens, so they get none.
- Channels: WhatsApp and push stay independent (own switch, own log, own claim); neither can block or duplicate the other. Option for later: WhatsApp only for parents without a registered device.
- Slots: morning slot carries everything (overdue, due today, due soon) in one message; 14:00 and 18:00 carry overdue only. After downtime send only the latest missed slot.
- Quiet hours: fee times limited to 07:00-21:00; notices held until 07:00.
- Existing schools that already have reminders on get slots 2 and 3 empty, so deploying does not triple their messages.

## 3. Migration (additive, idempotent, pg_dump -Fc first)
tb_push_notification_log: add slot smallint NOT NULL DEFAULT 0, student_ids varchar[], notice_id bigint. Keep UNIQUE (student_id, notification_type, notify_date) (deployed build depends on it). Fee rows leave student_id empty; unique index on (user_id, notification_type, notify_date, slot) where student_id and notice_id are empty; unique index on (notice_id, user_id) for notices. Settings columns: fee_reminder_time_2, fee_reminder_time_3, fee_due_soon_days, fee_overdue_max_days, last_fee_reminder_slot, absent_push_enabled, notice_push_enabled. Notice: push_requested_at, picked up by a background job (up to 5 minutes lag), not the in-memory BackgroundTaskQueue. Push gets its own server-wide switch, separate from ParentNotices:Enabled. Depends on scripts 41 and 42 (parent alert columns), which are not yet on the real database.

## 4. Known issue to fix
FcmSender treats InvalidArgument as a dead token, so one over-long payload could deactivate every phone. Shorten text and stop deactivating on InvalidArgument alone.

## 5. Blockers and risks
- Parents cannot receive push until the mobile app registers Guardian devices (lifecycle.ts registers only STUDENT and TEACHER) and a release build ships. Android first; iOS needs GoogleService-Info.plist and an APNs key. The package id is still marked unconfirmed in app.config.ts and is permanent once published.
- A parent needs an account, a chosen password, the app installed and notifications allowed.
- Shared phones: a token belongs to the last user who signed in; an expired session does not unregister it, so child names can keep arriving. Mitigation: unregister on sign-out; accepted residual risk.
- Skip guardian links with portal access off.

## 6. Stages
0 Owner checks the VPS (lut_roles GUARDIAN row, scripts 41/42 applied, Firebase env, count of parents who set a password). 1 Mobile registers Guardians and releases a build. 2 Migration, settings, web screen, token fix. 3 Fee reminders to parents. 4 Absence push. 5 Notice push. 6 Deploy with Firebase DryRun, then one test parent on a real phone.

## 7. Stage 3 as built (26 Dec 2026, scratch databases only)

Fee reminders now go to the primary guardian's login (portal access on), one row per parent, day and slot. Student logins get no fee push. Choices made where this document was silent:

- **Due-soon days 0** also means no "due today" message, so schools that already had reminders on get nothing new before or on the due date.
- **First message of the day** carries everything, whichever time it goes out at (after downtime too). Later ones carry overdue only.
- **Quiet hours:** a saved time outside 07:00 to 21:00 is moved to the nearest end. Nothing is sent from 21:10 to 07:00.
- **A failed message** is not retried once the parent has a newer one that day.
- **Server switch:** `Firebase:PushEnabled` (default true). `Firebase:DryRun` is still true in the committed settings.

Do not deploy before the mobile release that registers parents' phones (stage 1), or nobody receives fee reminders.

## 8. Stage 4 as built (26 Dec 2026, scratch databases only)

Absence push to the primary guardian, run by the same background job as the fee reminders. Own switch (`absent_push_enabled`), own log rows (`ABSENT`, one per student and day) and no dependence on the WhatsApp switches or consent.

- One message per absent child (not combined across siblings): attendance for siblings is often marked at different times.
- The absence time is shared with the WhatsApp absence card; a value outside 07:00 to 21:00 is moved inside it.
- A mark corrected to present before a retry is not sent. A message already delivered is not withdrawn.

## 9. Stage 5 as built (26 Dec 2026, scratch databases only)

Notice push (`notice_push_enabled`, off by default). `tb_notices.push_requested_at` is set at publishing only when the switch is on; the job takes the notice once and clears it.

- Message: "New notice", with the notice title as the text. The body of the notice is never sent.
- Audience: the in-app rule (`NoticeService.Tiers`), limited to users with a registered device. Someone who registers a phone later does not get older notices.
- Published between 21:10 and 07:00: sent at 07:00. A notice not taken within 48 hours is dropped.
- An edit never re-sends. A notice deleted before sending, or before a retry, is not sent.

**Deploy:** this build reads `push_requested_at` in every notice query, so script 43 must be run before the API starts, or the notice screens fail.
