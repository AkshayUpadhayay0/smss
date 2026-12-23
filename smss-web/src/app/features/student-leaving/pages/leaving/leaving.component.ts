import { CurrencyPipe, DatePipe } from '@angular/common';
import { FEATURES } from '../../../../core/config/features';
import { FeatureService } from '../../../../core/services/feature.service';
import { ROLES } from '../../../../core/config/route-roles';
import { AuthService } from '../../../../core/services/auth.service';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, EmptyStateComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption, StudentPickerComponent, TextareaComponent } from '../../../../shared/components';
import { Leaver, LeavingCheck, LeavingCorrectionCheck, LeavingType } from '../../models/student-leaving.model';
import { StudentLeavingService } from '../../services/student-leaving.service';

/**
 * Student leaving (School Admin and Principal): record that a student LEFT or was TRANSFERRED OUT, correct a leaving recorded by mistake, and see who has left. The server decides everything
 * (who may, the dues check, what blocks a correction): this page only asks and shows the answer. A student's status is not changed: "left" is the outcome of their enrolment.
 */
/** Today as yyyy-mm-dd (the browser's local day), for a date field. */
export function todayText(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Component({
  selector: 'app-leaving',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, ButtonComponent, CardComponent, EmptyStateComponent, InputComponent, PageHeaderComponent, SelectComponent, StudentPickerComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Student leaving" subtitle="Record a student who left or was transferred out, correct a mistake, and see who has left" icon="log-out" [breadcrumbs]="[{ label: 'Students', link: '/students' }, { label: 'Student leaving' }]">
      @if (!certificatesLocked() && canOverrideDues()) {
        <a routerLink="/transfer-certificates"><app-button variant="secondary">Transfer certificates</app-button></a>
      }
    </app-page-header>

    <div class="page-stack">
    <app-card title="Record a leaving">
      <p class="form-hint">The student's login stops working at once and they leave every live class list. Their history stays. Search for the student and check.</p>
      <div class="field-row top">
        <app-student-picker class="f picker" label="Student" scope="LIVE" [resetKey]="pickKey()" data-student (selected)="studentId.set($event ?? ''); resetCheck()" />
        <app-input class="f" label="Leaving date" type="date" data-date [ngModel]="date()" (ngModelChange)="date.set($event); resetCheck()" />
        <app-button data-check-btn variant="secondary" [disabled]="!studentId().trim() || busy()" (click)="check()">Check</app-button>
      </div>
      @if (!studentId().trim() && !busy()) { <p class="action-hint under" data-check-hint>Choose a student to check.</p> }
      @if (checkFailed()) { <p class="issue" role="alert" data-check-failed>That could not be checked. Please try again.</p> }
      @if (result(); as c) {
        <div class="panel" data-check>
          <p><strong>{{ c.studentName }}</strong> ({{ c.studentId }}) · {{ c.className }} {{ c.sectionName }} · {{ c.yearName }}</p>
          @if (c.blockers.length) { <ul class="issue" data-blockers>@for (b of c.blockers; track b) { <li>{{ b }}</li> }</ul> }
          @if (c.canRecord) {
            @if (c.requiresOverride && !canOverrideDues()) {
              <p class="issue" data-dues-locked>Unpaid dues up to the leaving date: {{ c.outstanding | currency: 'INR' : 'symbol' : '1.0-0' }}. Only a School Admin or a Principal can record a leaving with dues unpaid. Ask them, or clear the dues first.</p>
            }
            @if (c.requiresOverride && canOverrideDues()) {
              <p class="issue" data-dues>Unpaid dues up to the leaving date: {{ c.outstanding | currency: 'INR' : 'symbol' : '1.0-0' }}. They stay owed. To record the leaving anyway, tick the box and give a reason.</p>
              <label class="check"><input type="checkbox" data-override [checked]="overrideDues()" (change)="overrideDues.set($any($event.target).checked)" /> Record anyway</label>
              <app-textarea class="wide" label="Reason for overriding (at least 10 characters)" data-override-reason [rows]="2" [maxLength]="500" [ngModel]="overrideReason()" (ngModelChange)="overrideReason.set($event)" />
            }
            <div class="field-row">
              <app-select class="f" label="Type" data-type [options]="typeOptions" [ngModel]="type()" (ngModelChange)="type.set($event)" />
            </div>
            <app-textarea class="wide" label="Reason for leaving" data-reason [rows]="2" [maxLength]="500" [ngModel]="reason()" (ngModelChange)="reason.set($event)" />
            <div class="field-row">
              <app-button data-record-btn [disabled]="recordBlocked(c)" (click)="record(c)">{{ busy() ? 'Recording…' : 'Record leaving' }}</app-button>
              @if (recordBlocked(c) && !busy()) { <span class="action-hint" data-record-hint>{{ recordHint(c) }}</span> }
            </div>
          }
        </div>
      }
    </app-card>

    <app-card title="Correct a leaving">
      <p class="form-hint">Recorded by mistake? A leaving can be corrected only while the student has no later enrolment and no issued transfer certificate.</p>
      <div class="field-row top">
        <app-student-picker class="f picker" label="Student" scope="LEFT" [resetKey]="fixPickKey()" data-fix-student (selected)="fixId.set($event ?? ''); fixResult.set(null)" />
        <app-button data-fix-check-btn variant="secondary" [disabled]="!fixId().trim() || busy()" (click)="checkFix()">Check</app-button>
      </div>
      @if (!fixId().trim() && !busy()) { <p class="action-hint under" data-fix-check-hint>Choose a student to check.</p> }
      @if (fixResult(); as f) {
        <div class="panel" data-fix-check>
          @if (f.canCorrect) {
            <p>{{ f.studentName }} ({{ f.studentId }}): {{ f.outcome === 'LEFT' ? 'left' : 'transferred out' }} on {{ f.leavingDate | date: 'd MMM yyyy' }}. Correcting it lets them sign in again.</p>
            <app-textarea class="wide" label="Reason (at least 10 characters)" data-fix-reason [rows]="2" [maxLength]="500" [ngModel]="fixReason()" (ngModelChange)="fixReason.set($event)" [errorText]="fixReason().trim().length > 0 && fixReason().trim().length < 10 ? 'Write at least 10 characters.' : undefined" />
            <div class="field-row">
              <app-button data-correct-btn [disabled]="busy() || fixReason().trim().length < 10" (click)="correct(f)">Correct this leaving</app-button>
              @if (fixReason().trim().length < 10 && !busy()) { <span class="action-hint" data-correct-hint>Give a reason of at least 10 characters.</span> }
            </div>
          } @else {
            <p class="issue" role="alert">This leaving cannot be corrected:</p>
            <ul class="issue" data-fix-blockers>@for (b of f.blockers; track b) { <li>{{ b }}</li> }</ul>
          }
        </div>
      }
    </app-card>

    <app-card title="Students who left">
      @if (loading()) { <p role="status">Loading…</p> }
      @else if (failed()) { <p class="issue" role="alert" data-failed>The list could not be loaded. Please try again.</p> }
      @else {
        <div class="field-row">
          <app-select class="f" label="Year" placeholder="All years" data-year [options]="yearOptions()" [ngModel]="year()" (ngModelChange)="year.set($event)" />
        </div>
        @if (shown().length === 0) { <app-empty-state data-empty icon="log-out" title="Nobody has been recorded as left" message="Students who leave or are transferred out appear here." /> }
        @else {
          <div class="scroll">
            <table class="rows" data-rows>
              <thead><tr><th>Student</th><th>Class</th><th>What</th><th>Date</th><th>Reason</th><th>Recorded by</th></tr></thead>
              <tbody>
                @for (l of shown(); track l.studentId + l.yearName) {
                  <tr [attr.data-row]="l.studentId">
                    <td>{{ l.studentName }}<small>{{ l.studentId }} · {{ l.admissionNumber }}</small></td>
                    <td>{{ l.className }} {{ l.sectionName }}<small>{{ l.yearName }}</small></td>
                    <td>{{ l.outcome === 'LEFT' ? 'Left' : 'Transferred out' }}@if (l.overridden) { <small>Dues overridden</small> }</td>
                    <td>{{ l.leavingDate ? (l.leavingDate | date: 'd MMM yyyy') : '-' }}</td>
                    <td>{{ l.reason ?? '-' }}</td>
                    <td>{{ l.recordedBy ?? 'Promotion run' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </app-card>
    </div>
  `,
  styles: `
    .f { flex: 1 1 200px; max-width: 260px; }
    .picker { flex: 2 1 300px; max-width: 460px; }
    .wide { display: block; width: 100%; margin-top: var(--space-4); }
    .panel { display: flex; flex-direction: column; gap: var(--space-3); margin-top: var(--space-4); }
    .check { display: flex; gap: var(--space-2); align-items: center; font-size: var(--text-sm); }
    .issue { color: #991b1b; margin: var(--space-2) 0 0; }
    .scroll { overflow-x: auto; margin-top: var(--space-4); }
    .rows { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
    .rows th, .rows td { text-align: left; padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--color-border); vertical-align: top; }
    small { display: block; color: var(--color-text-muted); }
    app-empty-state { margin-top: var(--space-4); }
    @media (max-width: 640px) { .f, .field-row app-button { flex: 1 1 100%; max-width: none; } }
  `,
})
export class LeavingComponent implements OnInit {
  private readonly api = inject(StudentLeavingService);
  private readonly features = inject(FeatureService);
  private readonly auth = inject(AuthService);
  /** School Admin or Principal: they may record a leaving over unpaid dues (the API re-checks) and open Transfer Certificates. Admission Staff can record only when nothing is owed. */
  protected readonly canOverrideDues = computed(() => this.auth.currentUserRoles().some((r) => [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL].some((a) => a.toLowerCase() === r.trim().toLowerCase())));
  protected readonly certificatesLocked = computed(() => this.features.isLocked(FEATURES.TRANSFER_CERTIFICATES));
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly studentId = signal('');
  /** Prefilled with today (still editable). */
  protected readonly date = signal(todayText());
  protected readonly typeOptions: SelectOption[] = [{ value: 'LEFT', label: 'Left the school' }, { value: 'TRANSFERRED_OUT', label: 'Transferred out' }];
  protected readonly type = signal<LeavingType>('LEFT');
  protected readonly reason = signal('');
  protected readonly overrideDues = signal(false);
  protected readonly overrideReason = signal('');
  protected readonly result = signal<LeavingCheck | null>(null);
  protected readonly checkFailed = signal(false);
  protected readonly busy = signal(false);

  protected readonly pickKey = signal(0);
  protected readonly fixPickKey = signal(0);
  protected readonly fixId = signal('');
  protected readonly fixReason = signal('');
  protected readonly fixResult = signal<LeavingCorrectionCheck | null>(null);

  protected readonly leavers = signal<Leaver[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly year = signal('');
  protected readonly years = computed(() => [...new Set(this.leavers().map((l) => l.yearName))]);
  protected readonly yearOptions = computed<SelectOption[]>(() => this.years().map((y) => ({ label: y, value: y })));
  protected readonly shown = computed(() => (this.year() ? this.leavers().filter((l) => l.yearName === this.year()) : this.leavers()));

  ngOnInit(): void { this.load(); }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.leavers().pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({ next: (l) => this.leavers.set(l), error: () => this.failed.set(true) });
  }

  /** Why "Record leaving" is disabled, in words. */
  protected recordBlocked(c: LeavingCheck): boolean { return this.busy() || !!this.recordHint(c); }
  protected recordHint(c: LeavingCheck): string {
    if (c.requiresOverride && !this.canOverrideDues()) return 'Unpaid dues: a School Admin or a Principal must record this leaving.';
    if (c.requiresOverride && !this.overrideDues()) return 'Tick "Record anyway" to go on with the dues unpaid.';
    if (c.requiresOverride && this.overrideReason().trim().length < 10) return 'Give a reason for overriding of at least 10 characters.';
    if (!this.reason().trim()) return 'Give a reason for leaving.';
    return '';
  }

  protected resetCheck(): void { this.result.set(null); this.checkFailed.set(false); this.overrideDues.set(false); this.overrideReason.set(''); }

  protected check(): void {
    if (!this.studentId().trim() || this.busy()) return;
    this.busy.set(true);
    this.resetCheck();
    this.api.check(this.studentId().trim(), this.date() || undefined).pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({ next: (c) => this.result.set(c), error: () => this.checkFailed.set(true) });
  }

  protected async record(c: LeavingCheck): Promise<void> {
    if (this.busy() || !this.reason().trim()) return;
    const ok = await this.confirmDialog.confirm({ title: 'Record this leaving?', message: `${c.studentName} will leave every live class list and their login will stop working at once.`, confirmText: 'Record', variant: 'danger' });
    if (!ok) return;
    this.busy.set(true);
    this.api
      .record({ studentId: c.studentId, type: this.type(), leavingDate: this.date() || undefined, reason: this.reason().trim(), confirm: true, overrideDues: c.requiresOverride ? this.overrideDues() : undefined,
                overrideReason: c.requiresOverride ? this.overrideReason().trim() : undefined })
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => { this.toast.success(`${r.studentName} is recorded as ${r.outcome === 'LEFT' ? 'left' : 'transferred out'}.`); this.resetCheck(); this.reason.set(''); this.studentId.set(''); this.pickKey.update((k) => k + 1); this.load(); },
        error: () => undefined,   // the server's plain reason is toasted; nothing was recorded
      });
  }

  protected checkFix(): void {
    if (!this.fixId().trim() || this.busy()) return;
    this.busy.set(true);
    this.fixResult.set(null);
    this.api.checkCorrection(this.fixId().trim()).pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({ next: (f) => this.fixResult.set(f), error: () => undefined });
  }

  protected async correct(f: LeavingCorrectionCheck): Promise<void> {
    if (this.busy() || this.fixReason().trim().length < 10) return;
    const ok = await this.confirmDialog.confirm({ title: 'Correct this leaving?', message: `${f.studentName} goes back on the class lists and can sign in again. The correction is recorded.`, confirmText: 'Correct it', variant: 'danger' });
    if (!ok) return;
    this.busy.set(true);
    this.api.correct(f.studentId, this.fixReason().trim()).pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.toast.success('The leaving was corrected.'); this.fixResult.set(null); this.fixReason.set(''); this.fixId.set(''); this.fixPickKey.update((k) => k + 1); this.load(); },
      error: () => undefined,
    });
  }
}
