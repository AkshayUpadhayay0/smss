import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { SITE_CONFIG } from '../../../../core/config/site.config';
import { academicYearName, defaultYearDates } from '../../../../core/utils/academic-year';
import { whatsAppValidator } from '../../../../core/utils/whatsapp';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { InputComponent } from '../../../../shared/components/input/input.component';
import { SelectComponent, SelectOption } from '../../../../shared/components/select/select.component';
import { WhatsAppFieldComponent } from '../../../../shared/components/whatsapp-field/whatsapp-field.component';
import { CONTACT_TYPES } from '../../../schools/models/school.model';
import { UDISE_RE, mobileValidator, pattern, requiredTrimmed } from '../../../schools/utils/school-validators';
import { EMAIL_PATTERN } from '../../models/enquiry.model';
import { CreateSchoolRegistrationRequest, RegistrationCodeSent, RegistrationVerified } from '../../models/school-registration.model';
import { FREE_UNTIL_SUBSCRIPTION } from '../../config/plans';
import { PublicRegistrationService } from '../../services/public-registration.service';

type Step = 'form' | 'code' | 'done';

const text = (...validators: ValidatorFn[]) => new FormControl('', { nonNullable: true, validators });

/** The academic year a school is in today (April to March). */
export function currentStartYear(today: Date): number {
  return today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
}

/**
 * /register: ask for a school to be set up. Three steps on one page: the form, the 6-digit code emailed to the contact, then the sign-in details.
 * A right code creates the school; if the server could not (or review is switched on), the last step says it will be reviewed.
 */
@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, IconComponent, InputComponent, SelectComponent, WhatsAppFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private readonly service = inject(PublicRegistrationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly siteName = SITE_CONFIG.name;
  protected readonly freeRule = FREE_UNTIL_SUBSCRIPTION;
  protected readonly contactTypes: SelectOption[] = CONTACT_TYPES.map((t) => ({ label: t, value: t }));
  protected readonly yearOptions: SelectOption[] = [-1, 0, 1].map((offset) => {
    const year = currentStartYear(new Date()) + offset;
    const { startDate, endDate } = defaultYearDates(year);
    return { value: String(year), label: `${academicYearName(startDate, endDate)} (April to March)` };
  });

  protected readonly step = signal<Step>('form');
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly sent = signal<RegistrationCodeSent | null>(null);
  protected readonly resendIn = signal(0);
  protected readonly codeSubmitted = signal(false);
  protected readonly result = signal<RegistrationVerified | null>(null);
  private readonly submitted = signal(false);
  private readonly serverErrors = signal<Record<string, string>>({});
  private timer: ReturnType<typeof setInterval> | undefined;

  protected readonly form = new FormGroup({
    schoolName: text(requiredTrimmed, Validators.maxLength(250)),
    schoolCode: text(requiredTrimmed, pattern(UDISE_RE, 'UDISE code must be exactly 11 digits.')),
    academicStartYear: new FormControl(String(currentStartYear(new Date())), { nonNullable: true, validators: [Validators.required] }),
    schoolMobile: text(mobileValidator),
    whatsAppNumber: text(whatsAppValidator),
    whatsAppSameAsMobile: new FormControl(false, { nonNullable: true }),
    contactType: text(Validators.required),
    contactName: text(requiredTrimmed, Validators.maxLength(200)),
    contactEmail: text(requiredTrimmed, Validators.maxLength(150), pattern(EMAIL_PATTERN, 'Enter a valid email address.')),
    contactMobile: text(requiredTrimmed, mobileValidator),
    consent: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
    website: new FormControl('', { nonNullable: true }),
  });

  protected readonly code = new FormControl('', { nonNullable: true });

  constructor() {
    const c = this.form.controls;
    // "Same as mobile number" means the school's mobile number, which then has to be there.
    c.whatsAppSameAsMobile.valueChanges.pipe(takeUntilDestroyed()).subscribe((same) => {
      c.schoolMobile.setValidators(same ? [requiredTrimmed, mobileValidator] : [mobileValidator]);
      c.schoolMobile.updateValueAndValidity();
    });
    // Editing a field clears the server's complaint about it
    for (const [name, control] of Object.entries(c) as [string, AbstractControl][]) {
      control.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
        if (this.serverErrors()[name]) this.serverErrors.update(({ [name]: _, ...rest }) => rest);
      });
    }
    this.destroyRef.onDestroy(() => this.stopTimer());
  }

  protected fieldError(name: keyof typeof this.form.controls): string | undefined {
    const server = this.serverErrors()[name];
    if (server) return server;
    const control = this.form.controls[name];
    if (control.disabled || !control.invalid || !(control.touched || this.submitted())) return undefined;
    const e = control.errors ?? {};
    if (typeof e['pattern'] === 'string') return e['pattern'];
    if (name === 'consent') return 'Please accept the privacy policy to continue.';
    if (e['required']) return name === 'schoolMobile' ? 'Enter the school mobile number, or untick "Same as mobile number".' : 'This field is required.';
    if (e['maxlength']) return `Please keep this to ${e['maxlength'].requiredLength} characters or fewer.`;
    return 'Please check this field.';
  }

  protected codeError(): string | undefined {
    return this.codeSubmitted() && !/^\s*[0-9]{6}\s*$/.test(this.code.value) ? 'Enter the 6-digit code from the email.' : undefined;
  }

  protected submit(): void {
    if (this.busy()) return;
    this.submitted.set(true);
    this.formError.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.focusFirstInvalid();
      return;
    }

    this.busy.set(true);
    this.service
      .submit(this.toRequest())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (sent) => {
          this.sent.set(sent);
          this.code.setValue('');
          this.codeSubmitted.set(false);
          this.notice.set(null);
          this.step.set('code');
          this.startCooldown(sent.resendAfterSeconds);
          this.focus('input[inputmode="numeric"]');
        },
        error: (error: unknown) => {
          const failure = this.service.toFailure(error);
          this.serverErrors.set(failure.fields);
          this.formError.set(failure.message);
          this.focusFirstInvalid();
        },
      });
  }

  protected verify(): void {
    const sent = this.sent();
    if (this.busy() || !sent) return;
    this.codeSubmitted.set(true);
    this.formError.set(null);
    this.notice.set(null);
    if (this.codeError()) return;

    this.busy.set(true);
    this.service
      .verify(sent.requestToken, this.code.value.trim())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (result) => {
          this.result.set(result);
          this.stopTimer();
          this.step.set('done');
        },
        error: (error: unknown) => this.formError.set(this.service.toFailure(error).message),
      });
  }

  protected resend(): void {
    const sent = this.sent();
    if (this.busy() || !sent || this.resendIn() > 0) return;
    this.formError.set(null);
    this.notice.set(null);
    this.busy.set(true);
    this.service
      .resend(sent.requestToken)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (next) => {
          this.sent.set(next);
          this.code.setValue('');
          this.codeSubmitted.set(false);
          this.notice.set('We have sent a new code. The earlier one no longer works.');
          this.startCooldown(next.resendAfterSeconds);
        },
        error: (error: unknown) => this.formError.set(this.service.toFailure(error).message),
      });
  }

  /** Back to the form, with everything the visitor typed still in it. */
  protected edit(): void {
    this.stopTimer();
    this.sent.set(null);
    this.formError.set(null);
    this.notice.set(null);
    this.step.set('form');
  }

  private toRequest(): CreateSchoolRegistrationRequest {
    const v = this.form.getRawValue();
    const blank = (s: string) => (s.trim() ? s.trim() : null);
    return {
      schoolName: v.schoolName.trim(),
      schoolCode: v.schoolCode.trim(),
      academicStartYear: Number(v.academicStartYear),
      schoolMobile: blank(v.schoolMobile),
      whatsAppNumber: v.whatsAppSameAsMobile ? null : blank(v.whatsAppNumber),
      whatsAppSameAsMobile: v.whatsAppSameAsMobile,
      contactType: v.contactType,
      contactName: v.contactName.trim(),
      contactEmail: v.contactEmail.trim(),
      contactMobile: v.contactMobile.trim(),
      consent: v.consent,
      website: v.website,
    };
  }

  private startCooldown(seconds: number): void {
    this.stopTimer();
    this.resendIn.set(Math.max(0, seconds));
    this.timer = setInterval(() => {
      this.resendIn.update((s) => Math.max(0, s - 1));
      if (this.resendIn() === 0) this.stopTimer();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  private focusFirstInvalid(): void {
    this.focus('[aria-invalid="true"]');
  }

  private focus(selector: string): void {
    // Runs after the new content has rendered
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), 0);
  }
}
