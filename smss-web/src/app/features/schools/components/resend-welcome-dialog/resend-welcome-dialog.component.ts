import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { ButtonComponent, IconComponent, ModalComponent } from '../../../../shared/components';
import { SchoolWelcomePreview, SchoolWelcomeResendResult, WelcomeChannelResult } from '../../models/school.model';
import { SchoolService } from '../../services/school.service';

const GENERIC_ERROR = 'Sorry, that did not work. Please try again in a little while.';

/**
 * "Resend welcome" for the Super Admin. Step 1 loads where the welcome would go (the server masks the email and the number) and asks for a confirmation. Step 2 runs it and shows what happened on
 * each channel. NO password is ever on this screen: the new one goes only to the school's email, and the API does not return it.
 */
@Component({
  selector: 'app-resend-welcome-dialog',
  imports: [ModalComponent, ButtonComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './resend-welcome-dialog.component.scss',
  template: `
    <app-modal [title]="result() ? 'Welcome resent' : 'Resend welcome?'" [dismissible]="!running()" (closed)="closed.emit()">
      @if (result(); as r) {
        <p class="summary" role="status">{{ message() }}</p>
        <ul class="channels">
          <li data-channel="email" [class]="tone(r.email)">
            <app-icon [name]="icon(r.email)" [size]="18" />
            <span><strong>Email</strong>: {{ emailText(r.email) }}</span>
          </li>
          <li data-channel="whatsapp" [class]="tone(r.whatsApp)">
            <app-icon [name]="icon(r.whatsApp)" [size]="18" />
            <span><strong>WhatsApp</strong>: {{ whatsAppText(r.whatsApp) }}</span>
          </li>
        </ul>
        <p class="hint">
          {{ r.resendsLeftIn24Hours }} {{ r.resendsLeftIn24Hours === 1 ? 'resend is' : 'resends are' }} left for this school in the next 24 hours. The new password was sent to the school's email only; it is not shown here.
        </p>
      } @else if (loading()) {
        <p class="state" role="status"><app-icon name="loader-circle" [size]="18" /> Loading…</p>
      } @else if (preview(); as p) {
        <p data-role="confirmation">
          This creates a new temporary password, emails it to <strong>{{ p.maskedEmail ?? 'no email address on file' }}</strong>, and sends a WhatsApp message to
          <strong>{{ p.maskedWhatsApp ?? 'no WhatsApp number on file' }}</strong>. The school's current password will stop working.
        </p>
        @if (p.resendsLeftIn24Hours <= 0) {
          <p class="error" role="alert">This school has already had {{ p.maxResendsPer24Hours }} resends in the last 24 hours. Please try again later.</p>
        } @else {
          <p class="hint">{{ p.resendsLeftIn24Hours }} of {{ p.maxResendsPer24Hours }} resends left in 24 hours.</p>
        }
      }

      @if (error(); as e) {
        <p class="error" role="alert">{{ e }}</p>
      }

      <ng-container modal-footer>
        @if (result()) {
          <app-button (click)="finish()">Done</app-button>
        } @else {
          <app-button variant="secondary" [disabled]="running()" (click)="closed.emit()">Cancel</app-button>
          <app-button data-action="confirm" [disabled]="!canConfirm()" (click)="confirm()">
            <app-icon name="send" [size]="16" />{{ running() ? 'Sending…' : 'Resend welcome' }}
          </app-button>
        }
      </ng-container>
    </app-modal>
  `,
})
export class ResendWelcomeDialogComponent implements OnInit {
  private readonly schools = inject(SchoolService);

  readonly schoolId = input.required<string>();
  readonly schoolName = input<string>('');

  /** Emitted when the Super Admin is done with the result. */
  readonly done = output<void>();
  readonly closed = output<void>();

  protected readonly loading = signal(true);
  protected readonly running = signal(false);
  protected readonly preview = signal<SchoolWelcomePreview | null>(null);
  protected readonly result = signal<SchoolWelcomeResendResult | null>(null);
  protected readonly message = signal('');
  protected readonly error = signal<string | null>(null);

  protected readonly canConfirm = computed(() => !this.loading() && !this.running() && (this.preview()?.resendsLeftIn24Hours ?? 0) > 0);

  ngOnInit(): void {
    this.schools
      .getWelcomePreview(this.schoolId())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (p) => this.preview.set(p),
        error: (e: unknown) => this.error.set(this.messageOf(e)),
      });
  }

  protected confirm(): void {
    if (!this.canConfirm()) return;
    this.running.set(true);
    this.error.set(null);
    this.schools
      .resendWelcome(this.schoolId())
      .pipe(finalize(() => this.running.set(false)))
      .subscribe({
        next: (r) => {
          this.result.set(r);
          this.message.set(this.summary(r));
        },
        error: (e: unknown) => this.error.set(this.messageOf(e)),
      });
  }

  protected finish(): void {
    this.result.set(null);
    this.done.emit();
  }

  protected tone(c: WelcomeChannelResult): string {
    return c.status === 'FAILED' ? 'bad' : c.status === 'SKIPPED' ? 'warn' : 'ok';
  }

  protected icon(c: WelcomeChannelResult): 'circle-check' | 'circle-alert' | 'triangle-alert' {
    return c.status === 'FAILED' ? 'circle-alert' : c.status === 'SKIPPED' ? 'triangle-alert' : 'circle-check';
  }

  protected emailText(c: WelcomeChannelResult): string {
    if (c.status === 'SENT') return 'sent with the new temporary password.';
    if (c.status === 'SKIPPED') return 'not sent: the school has no valid email address.';
    return 'could not be sent. The password is already changed, so resend to try again.';
  }

  protected whatsAppText(c: WelcomeChannelResult): string {
    if (c.status === 'QUEUED') return 'queued. It is sent in the background.';
    if (c.status === 'SKIPPED') return 'not sent: the school has no WhatsApp number.';
    return 'could not be queued.';
  }

  private summary(r: SchoolWelcomeResendResult): string {
    if (r.email.status === 'SENT' && r.whatsApp.status !== 'FAILED') return 'A new temporary password was set and emailed.';
    if (r.email.status === 'SENT') return 'A new temporary password was set and emailed, but the WhatsApp message could not be queued.';
    return 'A new temporary password was set, but the email was not sent.';
  }

  /** The API's 404, 409, 429 and 403 answers are written for this screen, so they are shown as they are; anything else gets the generic sentence. */
  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse && [403, 404, 409, 429].includes(error.status)) {
      const m = (error.error as { message?: unknown } | null)?.message;
      if (typeof m === 'string' && m) return m;
    }
    return GENERIC_ERROR;
  }
}
