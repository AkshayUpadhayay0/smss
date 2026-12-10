import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent } from '../../../../shared/components';
import { SchoolFeature, SchoolFeaturesService } from '../../services/school-features.service';

/** Today in India (yyyy-MM-dd): the day the server judges a trial by. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "2026-12-31" -> "31 Dec 2026", without a time zone shifting the day. */
export function trialDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The Features card on the Super Admin's view of a school: lock, unlock for good, or unlock as a trial. */
@Component({
  selector: 'app-school-features',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './school-features.component.scss',
  template: `
    <app-card title="Features">
      @if (failed()) {
        <p class="muted">The features could not be loaded.</p>
        <app-button variant="secondary" (click)="load()">Try again</app-button>
      } @else if (!features()) {
        <p class="muted">Loading…</p>
      } @else {
        <ul class="list">
          @for (f of features(); track f.featureCode) {
            <li [attr.data-feature]="f.featureCode">
              <span class="name">{{ f.featureName }}</span>
              <span class="pill" [attr.data-state]="f.state">{{ label(f) }}</span>
              <span class="actions">
                @if (f.state !== 'DEFAULT') {
                  @if (trialFor() === f.featureCode) {
                    <label class="until">Last day of the trial <input type="date" [min]="today" [formControl]="until" /></label>
                    <app-button size="sm" data-action="save-trial" [disabled]="saving() || !trialValid()" (click)="saveTrial(f)">Save trial</app-button>
                    <app-button size="sm" variant="secondary" (click)="trialFor.set(null)">Cancel</app-button>
                  } @else {
                    @if (f.state !== 'UNLOCKED') {
                      <app-button size="sm" data-action="unlock" [disabled]="saving()" (click)="unlock(f)">Unlock</app-button>
                    }
                    <app-button size="sm" variant="secondary" data-action="trial" [disabled]="saving()" (click)="startTrial(f)">{{ f.state === 'TRIAL' ? 'Change trial date' : 'Trial…' }}</app-button>
                    @if (f.state !== 'LOCKED') {
                      <app-button size="sm" variant="danger-ghost" data-action="lock" [disabled]="saving()" (click)="lock(f)">Lock</app-button>
                    }
                  }
                }
              </span>
            </li>
          }
        </ul>
      }
    </app-card>
  `,
})
export class SchoolFeaturesComponent implements OnInit {
  private readonly api = inject(SchoolFeaturesService);
  private readonly dialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly schoolId = input.required<string>();

  protected readonly features = signal<SchoolFeature[] | null>(null);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  /** The feature whose trial date is being entered. */
  protected readonly trialFor = signal<string | null>(null);
  protected readonly until = new FormControl('', { nonNullable: true });
  protected readonly today = todayInIndia();

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.features.set(null);
    this.api.list(this.schoolId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => this.features.set(list),
      error: () => this.failed.set(true),
    });
  }

  protected label(f: SchoolFeature): string {
    switch (f.state) {
      case 'DEFAULT': return 'Open to all schools';
      case 'UNLOCKED': return 'Unlocked';
      case 'TRIAL': return `Trial until ${trialDate(f.enabledUntil!)}`;
      default: return f.enabledUntil ? `Locked (trial ended ${trialDate(f.enabledUntil)})` : 'Locked';
    }
  }

  protected startTrial(f: SchoolFeature): void {
    this.until.setValue(f.state === 'TRIAL' ? f.enabledUntil! : '');
    this.trialFor.set(f.featureCode);
  }

  protected trialValid(): boolean {
    return !!this.until.value && this.until.value >= this.today;
  }

  protected saveTrial(f: SchoolFeature): void {
    if (this.trialValid()) this.change(f, true, this.until.value);
  }

  protected unlock(f: SchoolFeature): void {
    this.change(f, true, null);
  }

  protected async lock(f: SchoolFeature): Promise<void> {
    const ok = await this.dialog.confirm({
      title: `Lock ${f.featureName}?`,
      message: `The school's staff, students and parents will not be able to use ${f.featureName} until it is unlocked again. Nothing is deleted.`,
      confirmText: 'Lock',
      variant: 'danger',
    });
    if (ok) this.change(f, false, null);
  }

  private change(f: SchoolFeature, unlocked: boolean, enabledUntil: string | null): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.api
      .change(this.schoolId(), { featureCode: f.featureCode, unlocked, enabledUntil })
      .pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.features.set(list);
          this.trialFor.set(null);
          this.toast.success(`${f.featureName} ${unlocked ? 'unlocked' : 'locked'}.`);
        },
        error: () => undefined, // the error interceptor already toasted
      });
  }
}
