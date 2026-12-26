import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { PARENT_PUSH_SETTINGS } from '../../../../core/config/parent-push';
import { HasUnsavedChanges } from '../../../../core/guards/unsaved-changes.guard';
import { extractErrorMessage } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent } from '../../../../shared/components';
import {
  EARLIEST_PUSH,
  FeeReminderPreview,
  LATEST_PUSH,
  MAX_DUE_SOON_DAYS,
  MAX_FEE_DUE_DAY,
  MAX_GRACE_DAYS,
  MAX_OVERDUE_DAYS,
  NotificationSettings,
  SEND_TIME,
} from '../../models/notification-settings.model';
import { NotificationSettingsService } from '../../services/notification-settings.service';

/** A whole number of days: digits only (the server takes an integer). */
const wholeNumber = (c: { value: unknown }): ValidationErrors | null => (/^\d+$/.test(String(c.value ?? '').trim()) ? null : { whole: true });

const outsidePushHours = (time: string): boolean => SEND_TIME.test(time) && (time < EARLIEST_PUSH || time > LATEST_PUSH);

/** The server's own reason for a refusal (4xx: it says what is wrong or who may do this); a plain message for a server error or anything unexpected. */
function failureMessage(e: unknown, fallback: string): string {
  return e instanceof HttpErrorResponse && e.status >= 400 && e.status < 500 ? extractErrorMessage(e) : fallback;
}

/**
 * School Setup → Notification Settings (School Admin only): app (push) notifications (fee reminders, absence, notices) and the WhatsApp messages to parents.
 * No message shows an amount on the app. "Preview today" is a dry run that sends nothing. See Docs/parent-push-notifications-design.md.
 */
@Component({
  selector: 'app-notification-settings',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './notification-settings.component.scss',
  templateUrl: './notification-settings.component.html',
})
export class NotificationSettingsComponent implements OnInit, HasUnsavedChanges {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly service = inject(NotificationSettingsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  /** The parent push controls (off in production builds): hidden, not validated and not sent while off. */
  protected readonly parentPush = inject(PARENT_PUSH_SETTINGS);

  protected readonly breadcrumbs = [{ label: 'School Setup' }, { label: 'Notification Settings' }];
  protected readonly maxGrace = MAX_GRACE_DAYS;
  protected readonly maxDueSoon = MAX_DUE_SOON_DAYS;
  protected readonly maxOverdue = MAX_OVERDUE_DAYS;

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  /** The server refused the load (403): retrying cannot help, so the screen says so instead of offering Try again. */
  protected readonly forbidden = signal(false);
  protected readonly saving = signal(false);

  /** What the server has (the baseline for "unsaved changes"). */
  private readonly saved = signal<NotificationSettings | null>(null);
  protected readonly lastRunDate = computed(() => this.saved()?.lastFeeReminderRunDate ?? null);

  /**
   * Rules that span fields, the same as the server's: they apply to a time that was CHANGED, or whose feature is being SWITCHED ON, so a value saved before
   * the rules existed never blocks a save of something else.
   */
  private readonly timeRules = (group: AbstractControl): ValidationErrors | null => {
    const s = this.saved();
    const v = group.value as {
      feeReminderEnabled: boolean; feeReminderSendTime: string; feeReminderTime2: string; feeReminderTime3: string; absentPushEnabled: boolean; absentAlertSendTime: string;
    };
    if (!s) return null;
    const switchedOn = v.feeReminderEnabled && !s.feeReminderEnabled;
    const names = this.parentPush ? (['feeReminderSendTime', 'feeReminderTime2', 'feeReminderTime3'] as const) : (['feeReminderSendTime'] as const);
    const slots = names.map((name) => ({ name, time: (v[name] ?? '').trim(), changed: (v[name] ?? '').trim() !== (s[name] ?? '') }));
    const errors: ValidationErrors = {};
    const late = slots.filter((x) => (switchedOn || x.changed) && outsidePushHours(x.time)).map((x) => x.name);
    if (late.length) errors['hours'] = late;
    const times = slots.map((x) => x.time).filter((t) => t !== '');
    if (this.parentPush && (switchedOn || slots.some((x) => x.changed)) && new Set(times).size !== times.length) errors['sameTimes'] = true;
    const absent = v.absentAlertSendTime.trim();
    if (this.parentPush && v.absentPushEnabled && (!s.absentPushEnabled || absent !== s.absentAlertSendTime) && outsidePushHours(absent)) errors['absentHours'] = true;
    return Object.keys(errors).length ? errors : null;
  };

  protected readonly form = new FormGroup({
    feeReminderEnabled: new FormControl(false, { nonNullable: true }),
    feeReminderSendTime: new FormControl('09:00', { nonNullable: true, validators: [Validators.required, Validators.pattern(SEND_TIME)] }),
    feeReminderGraceDays: new FormControl('0', {
      nonNullable: true,
      validators: [Validators.required, wholeNumber, Validators.min(0), Validators.max(MAX_GRACE_DAYS)],
    }),
    absentAlertEnabled: new FormControl(false, { nonNullable: true }),
    absentAlertSendTime: new FormControl('11:00', { nonNullable: true, validators: [Validators.required, Validators.pattern(SEND_TIME)] }),
    feeDueAlertEnabled: new FormControl(false, { nonNullable: true }),
    feeDueAlertDay: new FormControl('1', { nonNullable: true, validators: [Validators.required, wholeNumber, Validators.min(1), Validators.max(MAX_FEE_DUE_DAY)] }),
    feeDueAlertSendTime: new FormControl('10:00', { nonNullable: true, validators: [Validators.required, Validators.pattern(SEND_TIME)] }),
    feeReminderTime2: new FormControl('14:00', { nonNullable: true, validators: [Validators.pattern(SEND_TIME)] }),
    feeReminderTime3: new FormControl('18:00', { nonNullable: true, validators: [Validators.pattern(SEND_TIME)] }),
    feeDueSoonDays: new FormControl('4', { nonNullable: true, validators: [Validators.required, wholeNumber, Validators.min(0), Validators.max(MAX_DUE_SOON_DAYS)] }),
    /** Empty = no limit. */
    feeOverdueMaxDays: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^\s*\d*\s*$/), Validators.min(1), Validators.max(MAX_OVERDUE_DAYS)] }),
    absentPushEnabled: new FormControl(false, { nonNullable: true }),
    noticePushEnabled: new FormControl(false, { nonNullable: true }),
  }, { validators: this.timeRules });
  /** The form's value and validity as signals (a computed() cannot see `form.valid` or a reset made with emitEvent: false). */
  protected readonly value = signal(this.form.getRawValue());
  protected readonly formValid = signal(true);
  private syncForm(): void {
    this.value.set(this.form.getRawValue());
    this.formValid.set(this.form.valid);
  }

  protected readonly dirty = computed(() => {
    const s = this.saved();
    if (!s) return false;
    const v = this.value();
    return (
      v.feeReminderEnabled !== s.feeReminderEnabled ||
      v.feeReminderSendTime.trim() !== s.feeReminderSendTime ||
      v.feeReminderGraceDays.trim() !== String(s.feeReminderGraceDays) ||
      v.absentAlertEnabled !== s.absentAlertEnabled ||
      v.absentAlertSendTime.trim() !== s.absentAlertSendTime ||
      v.feeDueAlertEnabled !== s.feeDueAlertEnabled ||
      v.feeDueAlertDay.trim() !== String(s.feeDueAlertDay) ||
      v.feeDueAlertSendTime.trim() !== s.feeDueAlertSendTime ||
      v.feeReminderTime2.trim() !== (s.feeReminderTime2 ?? '') ||
      v.feeReminderTime3.trim() !== (s.feeReminderTime3 ?? '') ||
      v.feeDueSoonDays.trim() !== String(s.feeDueSoonDays) ||
      v.feeOverdueMaxDays.trim() !== String(s.feeOverdueMaxDays ?? '') ||
      v.absentPushEnabled !== s.absentPushEnabled ||
      v.noticePushEnabled !== s.noticePushEnabled
    );
  });
  protected readonly maxFeeDueDay = MAX_FEE_DUE_DAY;
  protected readonly lastFeeDueRunMonth = computed(() => this.saved()?.lastFeeDueAlertRunMonth ?? null);
  protected readonly lastAbsentRunDate = computed(() => this.saved()?.lastAbsentAlertRunDate ?? null);
  protected readonly canSave = computed(() => this.dirty() && this.formValid() && !this.saving());

  // ── preview (dry run) ────────────────────────────────────────────────
  protected readonly preview = signal<FeeReminderPreview | null>(null);
  protected readonly previewing = signal(false);
  protected readonly previewError = signal<string | null>(null);

  ngOnInit(): void {
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.syncForm());
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.forbidden.set(false);
    this.service
      .get()
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.apply(s),
        error: (e: unknown) => {
          if (e instanceof HttpErrorResponse && e.status === 403) this.forbidden.set(true);
          else this.loadFailed.set(true);
        },
      });
  }

  private apply(s: NotificationSettings): void {
    this.saved.set(s);
    this.form.reset(
      {
        feeReminderEnabled: s.feeReminderEnabled,
        feeReminderSendTime: s.feeReminderSendTime,
        feeReminderGraceDays: String(s.feeReminderGraceDays),
        absentAlertEnabled: s.absentAlertEnabled,
        absentAlertSendTime: s.absentAlertSendTime,
        feeDueAlertEnabled: s.feeDueAlertEnabled,
        feeDueAlertDay: String(s.feeDueAlertDay),
        feeDueAlertSendTime: s.feeDueAlertSendTime,
        feeReminderTime2: s.feeReminderTime2 ?? '',
        feeReminderTime3: s.feeReminderTime3 ?? '',
        feeDueSoonDays: String(s.feeDueSoonDays),
        feeOverdueMaxDays: String(s.feeOverdueMaxDays ?? ''),
        absentPushEnabled: s.absentPushEnabled,
        noticePushEnabled: s.noticePushEnabled,
      },
      { emitEvent: false },
    );
    this.syncForm();
  }

  /** Puts the form back to what the server has. */
  protected discard(): void {
    const s = this.saved();
    if (s && !this.saving()) this.apply(s);
  }

  /** Read by the route's unsavedChangesGuard. */
  hasUnsavedChanges(): boolean {
    return this.dirty();
  }

  /** The browser's own "leave this page?" prompt (closing the tab, reloading) while something is unsaved. */
  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  /** Tabbing must not leave the focused control hidden behind the sticky save bar. */
  @HostListener('focusin', ['$event'])
  protected keepFocusClearOfSaveBar(event: FocusEvent): void {
    const bar = this.host.nativeElement.querySelector('.savebar');
    const target = event.target as HTMLElement;
    if (bar && !bar.contains(target) && target.getBoundingClientRect().bottom > bar.getBoundingClientRect().top) target.scrollIntoView({ block: 'center' });
  }

  protected save(): void {
    if (!this.canSave()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.service
      .save({
        feeReminderEnabled: v.feeReminderEnabled,
        feeReminderSendTime: v.feeReminderSendTime.trim(),
        feeReminderGraceDays: Number(v.feeReminderGraceDays.trim()),
        absentAlertEnabled: v.absentAlertEnabled,
        absentAlertSendTime: v.absentAlertSendTime.trim(),
        feeDueAlertEnabled: v.feeDueAlertEnabled,
        feeDueAlertDay: Number(v.feeDueAlertDay.trim()),
        feeDueAlertSendTime: v.feeDueAlertSendTime.trim(),
        // left out while the controls are off: the server then keeps what it has
        ...(this.parentPush
          ? {
              feeReminderTime2: v.feeReminderTime2.trim(),
              feeReminderTime3: v.feeReminderTime3.trim(),
              feeDueSoonDays: Number(v.feeDueSoonDays.trim()),
              feeOverdueMaxDays: Number(v.feeOverdueMaxDays.trim()), // empty = 0 = no limit
              absentPushEnabled: v.absentPushEnabled,
              noticePushEnabled: v.noticePushEnabled,
            }
          : {}),
      })
      .pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.apply(s);
          this.preview.set(null); // it described the old settings
          this.toast.success(s.feeReminderEnabled ? 'Notification settings saved. Fee reminders are on.' : 'Notification settings saved. Fee reminders are off.');
        },
        error: (e: unknown) => this.toast.error(failureMessage(e, 'The settings could not be saved. Please try again.')), // the form keeps what was typed
      });
  }

  protected runPreview(): void {
    if (this.previewing()) return;
    this.previewing.set(true);
    this.previewError.set(null);
    this.service
      .previewFeeReminders()
      .pipe(finalize(() => this.previewing.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.preview.set(p),
        error: (e: unknown) => {
          this.preview.set(null);
          this.previewError.set(failureMessage(e, 'The preview could not be loaded. Please try again.'));
        },
      });
  }

  protected err(
    name:
      | 'feeReminderSendTime'
      | 'feeReminderTime2'
      | 'feeReminderTime3'
      | 'feeReminderGraceDays'
      | 'feeDueSoonDays'
      | 'feeOverdueMaxDays'
      | 'absentAlertSendTime'
      | 'feeDueAlertSendTime'
      | 'feeDueAlertDay',
  ): string | undefined {
    const c = this.form.controls[name];
    if (name === 'absentAlertSendTime' && !c.errors && this.form.hasError('absentHours')) {
      return `With absence app notifications on, choose a time between ${EARLIEST_PUSH} and ${LATEST_PUSH}.`;
    }
    const outside = `Choose a time between ${EARLIEST_PUSH} and ${LATEST_PUSH}.`;
    if (!c.errors && (this.form.errors?.['hours'] as string[] | undefined)?.includes(name)) return outside;
    if (!c.errors) return undefined;
    if (name === 'feeDueAlertDay') return `Enter a day of the month from 1 to ${MAX_FEE_DUE_DAY}.`;
    if (name === 'feeDueSoonDays') return `Enter a whole number of days, from 0 to ${MAX_DUE_SOON_DAYS}.`;
    if (name === 'feeOverdueMaxDays') return `Enter a number of days from 1 to ${MAX_OVERDUE_DAYS}, or leave it empty.`;
    if (name !== 'feeReminderGraceDays') return 'Enter a time like 09:00 (24-hour, India time).';
    if (c.errors['required'] || c.errors['whole']) return `Enter a whole number of days, from 0 to ${MAX_GRACE_DAYS}.`;
    return `The grace period must be between 0 and ${MAX_GRACE_DAYS} days.`;
  }
}
