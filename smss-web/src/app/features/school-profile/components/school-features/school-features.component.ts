import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent } from '../../../../shared/components';
import { SchoolFeature, SchoolFeaturesService } from '../../services/school-features.service';
import { cardNoteFor, warningFor } from './feature-warnings';

/** Today in India (yyyy-MM-dd): the day the server judges a trial by. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "2026-12-31" -> "31 Dec 2026", without a time zone shifting the day. */
export function trialDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** `trialFor` when the date being entered is for "Trial all". */
const ALL = '*';

/** The Features card on the Super Admin's view of a school: lock, unlock for good, or unlock as a trial, one feature or all of them. */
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
        <div class="bulk">
          @if (trialFor() === all) {
            <label class="until">Last day of the trial <input type="date" [min]="today" [formControl]="until" /></label>
            <app-button size="sm" data-action="save-trial-all" [disabled]="saving() || !trialValid()" (click)="trialAll()">Start trial</app-button>
            <app-button size="sm" variant="secondary" (click)="trialFor.set(null)">Cancel</app-button>
          } @else {
            <app-button size="sm" data-action="unlock-all" [disabled]="saving() || !lockedOnes().length" (click)="unlockAll()">Unlock all</app-button>
            <app-button size="sm" variant="secondary" data-action="trial-all" [disabled]="saving() || !lockedOnes().length" (click)="startTrialAll()">Trial all…</app-button>
            <app-button size="sm" variant="danger-ghost" data-action="lock-all" [disabled]="saving()" (click)="lockAll()">Lock all</app-button>
          }
        </div>
        @for (group of areas(); track group.area) {
          <h4>{{ group.area }}</h4>
          <ul class="list">
            @for (f of group.features; track f.featureCode) {
              <li [attr.data-feature]="f.featureCode">
                <span class="name">{{ f.featureName }}</span>
                <span class="pill" [attr.data-state]="f.state">{{ label(f) }}</span>
                <span class="actions">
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
                    @if (f.hasOverride) {
                      <app-button size="sm" variant="secondary" data-action="reset" [disabled]="saving()" (click)="useDefault(f)">Use default</app-button>
                    }
                  }
                </span>
                @if (note(f.featureCode); as text) {
                  <p class="note">{{ text }}</p>
                }
              </li>
            }
          </ul>
        }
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

  protected readonly all = ALL;
  protected readonly features = signal<SchoolFeature[] | null>(null);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  /** The feature whose trial date is being entered (`ALL` for "Trial all"). */
  protected readonly trialFor = signal<string | null>(null);
  protected readonly until = new FormControl('', { nonNullable: true });
  protected readonly today = todayInIndia();
  protected readonly note = cardNoteFor;

  /** Grouped by area, in the order the server sends them. */
  protected readonly areas = computed(() => {
    const groups: { area: string; features: SchoolFeature[] }[] = [];
    for (const f of this.features() ?? []) {
      const group = groups.find((g) => g.area === f.area);
      if (group) group.features.push(f);
      else groups.push({ area: f.area, features: [f] });
    }
    return groups;
  });

  protected readonly lockedOnes = computed(() => (this.features() ?? []).filter((f) => !f.isOpen));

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
    const text =
      f.state === 'UNLOCKED' ? 'Unlocked'
      : f.state === 'TRIAL' ? `Trial until ${trialDate(f.enabledUntil!)}`
      : f.enabledUntil ? `Locked (trial ended ${trialDate(f.enabledUntil)})`
      : 'Locked';
    return f.hasOverride ? text : `${text} (default)`;
  }

  protected startTrial(f: SchoolFeature): void {
    this.until.setValue(f.state === 'TRIAL' ? f.enabledUntil! : '');
    this.trialFor.set(f.featureCode);
  }

  protected startTrialAll(): void {
    this.until.setValue('');
    this.trialFor.set(ALL);
  }

  protected trialValid(): boolean {
    return !!this.until.value && this.until.value >= this.today;
  }

  protected async saveTrial(f: SchoolFeature): Promise<void> {
    if (!this.trialValid()) return;
    const date = this.until.value;
    // A trial on a feature that is open for good will end by locking it.
    if (f.state === 'UNLOCKED' && !(await this.ask(`Put ${f.featureName} on trial?`, `It is open now. After ${trialDate(date)} it will be locked.${this.also(f)}`, 'Start trial'))) return;
    this.change(f, true, date);
  }

  protected unlock(f: SchoolFeature): void {
    this.change(f, true, null);
  }

  protected async lock(f: SchoolFeature): Promise<void> {
    const message = `The school's staff, students and parents will not be able to use ${f.featureName} until it is unlocked again. Nothing is deleted.${this.also(f)}`;
    if (await this.ask(`Lock ${f.featureName}?`, message, 'Lock')) this.change(f, false, null);
  }

  protected async useDefault(f: SchoolFeature): Promise<void> {
    // Only a confirmation when it takes something away.
    if (f.isOpen && !f.isDefault && !(await this.ask(`Use the default for ${f.featureName}?`, `By default it is locked, so the school will lose it now. Nothing is deleted.${this.also(f)}`, 'Use default'))) return;
    this.run(this.api.reset(this.schoolId(), f.featureCode), `${f.featureName} is back to the default.`);
  }

  protected async unlockAll(): Promise<void> {
    if (await this.ask('Unlock all features?', 'Every feature becomes available to this school with no end date.', 'Unlock all')) {
      this.run(this.api.changeAll(this.schoolId(), 'UNLOCK_ALL', null), 'All features unlocked.');
    }
  }

  protected async lockAll(): Promise<void> {
    const affected = (this.features() ?? []).filter((f) => f.isOpen && warningFor(f.featureCode)).map((f) => `\n• ${f.featureName}: ${warningFor(f.featureCode)}`);
    const message = `The school keeps only the Dashboard, School Profile and School Setup. Nothing is deleted.${affected.length ? `\n\nThis also affects:${affected.join('')}` : ''}`;
    if (await this.ask('Lock all features?', message, 'Lock all')) {
      this.run(this.api.changeAll(this.schoolId(), 'LOCK_ALL', null), 'All features locked.');
    }
  }

  protected async trialAll(): Promise<void> {
    if (!this.trialValid()) return;
    const date = this.until.value;
    const names = this.lockedOnes().map((f) => f.featureName).join(', ');
    const message = `This opens the features locked now: ${names}.\nAfter ${trialDate(date)} they are locked again. Features already open are not changed.`;
    if (await this.ask('Start a trial of all locked features?', message, 'Start trial')) {
      this.run(this.api.changeAll(this.schoolId(), 'TRIAL_ALL', date), `Trial started until ${trialDate(date)}.`);
    }
  }

  private also(f: SchoolFeature): string {
    const warning = warningFor(f.featureCode);
    return warning ? `\n\nAlso affected: ${warning}` : '';
  }

  private ask(title: string, message: string, confirmText: string): Promise<boolean> {
    return this.dialog.confirm({ title, message, confirmText, variant: 'danger' });
  }

  private change(f: SchoolFeature, unlocked: boolean, enabledUntil: string | null): void {
    this.run(this.api.change(this.schoolId(), { featureCode: f.featureCode, unlocked, enabledUntil }), `${f.featureName} ${unlocked ? 'unlocked' : 'locked'}.`);
  }

  /** Every change answers with the school's whole list. */
  private run(request$: Observable<SchoolFeature[]>, done: string): void {
    if (this.saving()) return;
    this.saving.set(true);
    request$.pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        this.features.set(list);
        this.trialFor.set(null);
        this.toast.success(done);
      },
      error: () => undefined, // the error interceptor already toasted
    });
  }
}
