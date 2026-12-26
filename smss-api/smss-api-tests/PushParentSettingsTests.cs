using FirebaseAdmin.Messaging;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>Parent push, stage 2: the new notification settings and the dead-token rule (Docs/parent-push-notifications-design.md). The database facts need script 43 in the template.</summary>
    public class PushParentSettingsTests
    {
        private const string School = TaxDb.SchoolA;

        private static NotificationSettingsService Settings(TaxDb db) => new(new NotificationRepository(db.Ctx()), NullLogger<NotificationSettingsService>.Instance);

        private static NotificationSettingsRequest Basic(string sendTime = "09:00") => new() { FeeReminderEnabled = true, FeeReminderSendTime = sendTime };

        // ---- which FCM refusals switch a phone off (no database) ----

        [Theory]
        [InlineData(MessagingErrorCode.InvalidArgument, FcmResultKind.Permanent)]
        [InlineData(MessagingErrorCode.Unregistered, FcmResultKind.InvalidToken)]
        [InlineData(MessagingErrorCode.SenderIdMismatch, FcmResultKind.InvalidToken)]
        [InlineData(MessagingErrorCode.Unavailable, FcmResultKind.Transient)]
        [InlineData(MessagingErrorCode.Internal, FcmResultKind.Transient)]
        [InlineData(MessagingErrorCode.QuotaExceeded, FcmResultKind.Transient)]
        [InlineData(null, FcmResultKind.Permanent)]
        public void Only_a_refusal_about_the_token_itself_deactivates_it(MessagingErrorCode? code, FcmResultKind expected) =>
            Assert.Equal(expected, FcmSender.KindOfFailure(code));

        // ---- validation that needs no stored row ----

        [Theory]
        [InlineData("25:00", null, null, null)]
        [InlineData("2pm", null, null, null)]
        [InlineData(null, "9:00", null, null)]
        [InlineData(null, null, -1, null)]
        [InlineData(null, null, 31, null)]
        [InlineData(null, null, null, -1)]
        [InlineData(null, null, null, 366)]
        public async Task A_badly_formed_value_is_refused_before_anything_is_read(string? time2, string? time3, int? soon, int? cap)
        {
            var request = Basic();
            request.FeeReminderTime2 = time2; request.FeeReminderTime3 = time3; request.FeeDueSoonDays = soon; request.FeeOverdueMaxDays = cap;
            var service = new NotificationSettingsService(null!, NullLogger<NotificationSettingsService>.Instance);   // a 400 must come before any repository call
            Assert.Equal(400, (await service.SaveAsync(School, 1, request, default)).StatusCode);
        }

        // ---- stored settings ----

        [DbFact]
        public async Task A_school_with_no_settings_is_offered_and_saves_the_defaults()
        {
            using var db = new TaxDb();
            var fresh = (await Settings(db).GetAsync(School, default)).Data!;
            Assert.Equal(("14:00", "18:00", 4, (int?)null, false, false), (fresh.FeeReminderTime2, fresh.FeeReminderTime3, fresh.FeeDueSoonDays, fresh.FeeOverdueMaxDays, fresh.AbsentPushEnabled, fresh.NoticePushEnabled));

            var saved = await Settings(db).SaveAsync(School, TaxDb.UserA, Basic(), default);   // an older client: none of the new fields
            Assert.True(saved.Status, saved.Message);
            Assert.Equal(("14:00", "18:00", 4), (saved.Data!.FeeReminderTime2, saved.Data.FeeReminderTime3, saved.Data.FeeDueSoonDays));
        }

        [DbFact]
        public async Task A_row_from_before_the_migration_keeps_slots_2_and_3_empty()
        {
            using var db = new TaxDb();
            // exactly what the deployed build writes: none of the new columns
            db.Exec($"insert into tb_school_notification_settings (school_id, fee_reminder_enabled) values ('{School}', true)");
            var read = (await Settings(db).GetAsync(School, default)).Data!;
            Assert.Equal(((string?)null, (string?)null, 4, false, false), (read.FeeReminderTime2, read.FeeReminderTime3, read.FeeDueSoonDays, read.AbsentPushEnabled, read.NoticePushEnabled));

            var saved = await Settings(db).SaveAsync(School, TaxDb.UserA, Basic("14:00"), default);   // 14:00 is free: there is no 2nd slot
            Assert.True(saved.Status, saved.Message);
            Assert.Null(saved.Data!.FeeReminderTime2);
        }

        [DbFact]
        public async Task The_new_fields_are_stored_cleared_and_left_alone_when_not_sent()
        {
            using var db = new TaxDb();
            var all = Basic("07:00");
            all.FeeReminderTime2 = "13:30"; all.FeeReminderTime3 = "21:00"; all.FeeDueSoonDays = 0; all.FeeOverdueMaxDays = 30; all.AbsentPushEnabled = true; all.NoticePushEnabled = true;
            Assert.True((await Settings(db).SaveAsync(School, TaxDb.UserA, all, default)).Status);

            var kept = (await Settings(db).SaveAsync(School, TaxDb.UserA, Basic("07:00"), default)).Data!;
            Assert.Equal(("13:30", "21:00", 0, (int?)30, true, true), (kept.FeeReminderTime2, kept.FeeReminderTime3, kept.FeeDueSoonDays, kept.FeeOverdueMaxDays, kept.AbsentPushEnabled, kept.NoticePushEnabled));

            var clear = Basic("07:00");
            clear.FeeReminderTime2 = ""; clear.FeeReminderTime3 = " "; clear.FeeOverdueMaxDays = 0;
            var cleared = (await Settings(db).SaveAsync(School, TaxDb.UserA, clear, default)).Data!;
            Assert.Equal(((string?)null, (string?)null, (int?)null), (cleared.FeeReminderTime2, cleared.FeeReminderTime3, cleared.FeeOverdueMaxDays));
        }

        [DbFact]
        public async Task Times_outside_07_to_21_or_the_same_twice_are_refused_and_nothing_is_stored()
        {
            using var db = new TaxDb();
            foreach (var (first, second, third) in new[] { ("06:59", "14:00", "18:00"), ("09:00", "21:01", "18:00"), ("09:00", "09:00", "18:00"), ("09:00", "18:00", "18:00") })
            {
                var request = Basic(first);
                request.FeeReminderTime2 = second; request.FeeReminderTime3 = third;
                Assert.Equal(400, (await Settings(db).SaveAsync(School, TaxDb.UserA, request, default)).StatusCode);
            }
            Assert.Equal(0L, db.Scalar<long>("select count(*) from tb_school_notification_settings"));
        }

        [DbFact]
        public async Task A_default_slot_the_caller_never_mentioned_gives_way_to_the_chosen_first_time()
        {
            using var db = new TaxDb();
            var saved = await Settings(db).SaveAsync(School, TaxDb.UserA, Basic("14:00"), default);
            Assert.True(saved.Status, saved.Message);
            Assert.Equal(((string?)null, "18:00"), (saved.Data!.FeeReminderTime2, saved.Data.FeeReminderTime3));
        }

        /// <summary>A row the previous build could have written: out-of-hours times that no one is touching.</summary>
        private static void SeedOutOfHours(TaxDb db, bool remindersOn, bool absentPush = false) =>
            db.Exec($"insert into tb_school_notification_settings (school_id, fee_reminder_enabled, fee_reminder_send_time, absent_alert_send_time, absent_push_enabled) values ('{School}', {remindersOn}, '06:00', '06:30', {absentPush})");

        [DbTheory]
        [InlineData(true, false)]
        [InlineData(false, false)]
        [InlineData(true, true)]
        public async Task An_old_out_of_hours_time_never_blocks_an_unrelated_save(bool remindersOn, bool absentPush)
        {
            using var db = new TaxDb();
            SeedOutOfHours(db, remindersOn, absentPush);
            var request = Basic("06:00");
            request.FeeReminderEnabled = remindersOn;
            request.AbsentAlertSendTime = "06:30";          // sent back unchanged, as the screen does
            request.FeeReminderGraceDays = 5;
            request.NoticePushEnabled = true;
            var saved = await Settings(db).SaveAsync(School, TaxDb.UserA, request, default);
            Assert.True(saved.Status, saved.Message);
            Assert.Equal(5, saved.Data!.FeeReminderGraceDays);
        }

        [DbFact]
        public async Task The_hours_rule_applies_when_the_time_changes_or_its_feature_is_switched_on()
        {
            using var db = new TaxDb();
            SeedOutOfHours(db, remindersOn: false);

            Assert.Equal(400, (await Settings(db).SaveAsync(School, TaxDb.UserA, Basic("06:00"), default)).StatusCode);   // reminders switched on with 06:00 stored

            var changed = Basic("06:15");
            changed.FeeReminderEnabled = false;
            Assert.Equal(400, (await Settings(db).SaveAsync(School, TaxDb.UserA, changed, default)).StatusCode);          // the time changed

            var absence = Basic("06:00");
            absence.FeeReminderEnabled = false;
            absence.AbsentPushEnabled = true;                                                                             // absence push switched on with 06:30 stored
            Assert.Equal(400, (await Settings(db).SaveAsync(School, TaxDb.UserA, absence, default)).StatusCode);
        }

        [DbFact]
        public async Task The_absence_time_is_held_to_07_to_21_only_while_absence_push_is_on()
        {
            using var db = new TaxDb();
            var early = Basic();
            early.AbsentAlertSendTime = "06:00";   // WhatsApp only: allowed, as before
            Assert.True((await Settings(db).SaveAsync(School, TaxDb.UserA, early, default)).Status);

            var on = Basic();
            on.AbsentPushEnabled = true;           // the stored 06:00 is now a push time
            Assert.Equal(400, (await Settings(db).SaveAsync(School, TaxDb.UserA, on, default)).StatusCode);
        }
    }
}
