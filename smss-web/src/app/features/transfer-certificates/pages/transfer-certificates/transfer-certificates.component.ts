import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, EmptyStateComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption, StudentPickerComponent, TextareaComponent } from '../../../../shared/components';
import { IssueTcExtras, TcCheck, TransferCertificate } from '../../models/transfer-certificate.model';
import { TransferCertificateService } from '../../services/transfer-certificate.service';

/**
 * Transfer certificates (School Admin and Principal). Issue one for a student whose leaving is recorded (left, transferred out or passed out), list them, download the original, print a duplicate
 * (same number, marked as a duplicate) and void a wrong one with a reason. The server decides everything (who may, what blocks it, the number): this page only asks and shows the answer.
 */
@Component({
  selector: 'app-transfer-certificates',
  imports: [CurrencyPipe, DatePipe, FormsModule, ButtonComponent, CardComponent, EmptyStateComponent, InputComponent, PageHeaderComponent, SelectComponent, StudentPickerComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Transfer certificates" subtitle="Issue, download, duplicate and void transfer certificates" icon="file-text" [breadcrumbs]="[{ label: 'Students', link: '/students' }, { label: 'Transfer certificates' }]" />

    <div class="page-stack">
    <app-card title="Issue a certificate">
      <p class="form-hint">A certificate can be issued only for a student whose leaving has been recorded (left, transferred out or passed out). Search for the student and check.</p>
      <div class="field-row top">
        <app-student-picker class="f picker" label="Student" scope="LEFT" [resetKey]="pickKey()" data-student (selected)="studentId.set($event ?? ''); reset()" />
        <app-button data-check-btn variant="secondary" [disabled]="!studentId().trim() || busy()" (click)="check()">Check</app-button>
        @if (!studentId().trim() && !busy()) { <span class="action-hint" data-check-hint>Choose a student to check.</span> }
      </div>
      @if (checkFailed()) { <p class="issue" role="alert" data-check-failed>That could not be checked. Please try again.</p> }
      @if (check_(); as c) {
        <div class="panel" data-check>
          <p><strong>{{ c.studentName }}</strong> ({{ c.studentId }}) · {{ c.className }} {{ c.sectionName }} · {{ c.yearName }} · {{ c.outcome ?? 'no leaving recorded' }}@if (c.outcome) { · left on {{ c.leavingDate | date: 'd MMM yyyy' }} }</p>
          @if (c.blockers.length) { <ul class="issue" data-blockers>@for (b of c.blockers; track b) { <li>{{ b }}</li> }</ul> }
          @if (c.canIssue) {
            @if (c.requiresOverride) {
              <p class="issue" data-dues>Unpaid dues up to the leaving date: {{ c.outstanding | currency: 'INR' : 'symbol' : '1.0-0' }}. The certificate can still be issued with a reason; the certificate itself only says "Fee dues: Not cleared".</p>
              <label class="check"><input type="checkbox" data-override [checked]="overrideDues()" (change)="overrideDues.set($any($event.target).checked)" /> Issue anyway</label>
              <app-textarea class="wide" label="Reason (at least 10 characters, kept on record, not printed)" data-override-reason [rows]="2" [maxLength]="500" [ngModel]="overrideReason()" (ngModelChange)="overrideReason.set($event)" />
            }
            <div class="field-row">
              <app-input class="f" label="Conduct" data-conduct [maxLength]="100" [ngModel]="conduct()" (ngModelChange)="conduct.set($event)" />
            </div>
            <app-textarea class="wide" label="Remarks (optional)" data-remarks [rows]="2" [maxLength]="500" [ngModel]="remarks()" (ngModelChange)="remarks.set($event)" />
            <details class="more" data-more>
              <summary>More details for a board certificate (optional, printed only when filled in)</summary>
              <div class="grid">
                <app-input label="Nationality" data-nationality [maxLength]="60" [ngModel]="x('nationality')" (ngModelChange)="setX('nationality', $event)" />
                <app-input label="Religion" data-religion [maxLength]="60" [ngModel]="x('religion')" (ngModelChange)="setX('religion', $event)" />
                <app-input label="Category" data-category [maxLength]="60" [ngModel]="x('category')" (ngModelChange)="setX('category', $event)" />
                <app-select label="Qualified for promotion?" placeholder="Not stated" data-qualified [options]="qualifiedOptions" [ngModel]="x('qualified')" (ngModelChange)="setX('qualified', $event)" />
                <app-input label="Promoted to class" data-promoted-to [maxLength]="60" [ngModel]="x('promotedToClass')" (ngModelChange)="setX('promotedToClass', $event)" />
                <app-input label="Total working days" type="number" data-working-days [ngModel]="x('workingDays')" (ngModelChange)="setX('workingDays', $event)" />
                <app-input label="Days present" type="number" data-days-present [ngModel]="x('daysPresent')" (ngModelChange)="setX('daysPresent', $event)" />
                <app-input label="Fee concession availed" data-concession [maxLength]="200" [ngModel]="x('feeConcession')" (ngModelChange)="setX('feeConcession', $event)" />
                <app-input label="Date of application" type="date" data-application-date [ngModel]="x('applicationDate')" (ngModelChange)="setX('applicationDate', $event)" />
                <app-input label="General conduct (board wording)" data-board-conduct [maxLength]="200" [ngModel]="x('boardConduct')" (ngModelChange)="setX('boardConduct', $event)" />
              </div>
            </details>
            <div class="field-row">
              <app-button data-issue-btn [disabled]="busy() || (c.requiresOverride && (!overrideDues() || overrideReason().trim().length < 10))" (click)="issue(c)">{{ busy() ? 'Issuing…' : 'Issue certificate' }}</app-button>
              @if (c.requiresOverride && (!overrideDues() || overrideReason().trim().length < 10) && !busy()) { <span class="action-hint" data-issue-hint>{{ !overrideDues() ? 'Tick "Issue anyway" to go on with the dues unpaid.' : 'Give a reason of at least 10 characters.' }}</span> }
            </div>
          }
        </div>
      }
    </app-card>

    <app-card title="Issued certificates">
      <div class="field-row">
        <app-select class="f" label="Show" placeholder="All" data-filter [options]="statusOptions" [ngModel]="status()" (ngModelChange)="status.set($event); load()" />
      </div>
      @if (loading()) { <p role="status">Loading…</p> }
      @else if (failed()) { <p class="issue" role="alert" data-failed>The list could not be loaded. Please try again.</p> }
      @else if (list().length === 0) { <app-empty-state data-empty icon="file-text" title="No certificates yet" message="Issued transfer certificates appear here." /> }
      @else {
        <div class="scroll">
          <table class="rows" data-rows>
            <thead><tr><th>Number</th><th>Student</th><th>Outcome</th><th>Issued</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              @for (t of list(); track t.certificateId) {
                <tr [attr.data-row]="t.certificateNumber">
                  <td>{{ t.certificateNumber }}</td>
                  <td>{{ t.studentName }}<small>{{ t.studentId }} · {{ t.className }} {{ t.sectionName }}</small></td>
                  <td>{{ t.outcome }}</td>
                  <td>{{ t.issuedAt | date: 'd MMM yyyy' }}<small>{{ t.issuedBy }}</small></td>
                  <td>{{ t.status === 'VOID' ? 'Void' : 'Issued' }}@if (t.duplicates) { <small>{{ t.duplicates }} duplicate{{ t.duplicates === 1 ? '' : 's' }}</small> }@if (t.status === 'VOID') { <small>{{ t.voidReason }}</small> }</td>
                  <td class="actions">
                    @if (t.status === 'ISSUED') {
                      <app-button size="sm" variant="secondary" data-download [attr.aria-label]="'Download certificate ' + t.certificateNumber" (click)="download(t, false)">Download</app-button>
                      <app-button size="sm" variant="secondary" data-duplicate [attr.aria-label]="'Print a duplicate of certificate ' + t.certificateNumber" (click)="download(t, true)">Duplicate</app-button>
                      <app-button size="sm" variant="secondary" data-void-open [attr.aria-label]="'Void certificate ' + t.certificateNumber" (click)="voiding.set(voiding() === t.certificateId ? null : t.certificateId); voidReason.set('')">Void</app-button>
                    }
                    @if (voiding() === t.certificateId) {
                      <div class="void">
                        <app-textarea data-void-reason [label]="'Reason for voiding ' + t.certificateNumber + ' (at least 10 characters)'" [rows]="2" [maxLength]="500" [ngModel]="voidReason()" (ngModelChange)="voidReason.set($event)" />
                        <div class="field-row">
                          <app-button data-void-confirm [disabled]="voidReason().trim().length < 10 || busy()" (click)="doVoid(t)">Void this certificate</app-button>
                          @if (voidReason().trim().length < 10 && !busy()) { <span class="action-hint" data-void-hint>Give a reason of at least 10 characters.</span> }
                        </div>
                      </div>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
    </div>
  `,
  styles: `
    .f { flex: 1 1 200px; max-width: 260px; }
    .picker { flex: 2 1 300px; max-width: 460px; }
    .wide { display: block; width: 100%; }
    .panel { display: flex; flex-direction: column; gap: var(--space-4); margin-top: var(--space-4); }
    .check { display: flex; gap: var(--space-2); align-items: center; font-size: var(--text-sm); }
    .issue { color: #991b1b; margin: var(--space-2) 0 0; }
    .more summary { cursor: pointer; font-size: var(--text-sm); margin-bottom: var(--space-3); }
    .more summary:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; border-radius: 2px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--space-4); }
    .scroll { overflow-x: auto; margin-top: var(--space-4); }
    .rows { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
    .rows th, .rows td { text-align: left; padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--color-border); vertical-align: top; }
    small { display: block; color: var(--color-text-muted); }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .void { width: 100%; display: flex; flex-direction: column; gap: var(--space-2); }
    app-empty-state { margin-top: var(--space-4); }
    @media (max-width: 640px) { .f, .field-row app-button { flex: 1 1 100%; max-width: none; } }
  `,
})
export class TransferCertificatesComponent implements OnInit {
  private readonly api = inject(TransferCertificateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly qualifiedOptions: SelectOption[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
  protected readonly statusOptions: SelectOption[] = [{ value: 'ISSUED', label: 'Issued' }, { value: 'VOID', label: 'Void' }];
  protected readonly studentId = signal('');
  protected readonly pickKey = signal(0);
  protected readonly check_ = signal<TcCheck | null>(null);
  protected readonly checkFailed = signal(false);
  protected readonly overrideDues = signal(false);
  protected readonly overrideReason = signal('');
  protected readonly conduct = signal('Good');
  protected readonly remarks = signal('');
  protected readonly busy = signal(false);
  private readonly extras = signal<Record<string, string>>({});
  protected x(key: string): string { return this.extras()[key] ?? ''; }
  protected setX(key: string, value: string): void { this.extras.update((e) => ({ ...e, [key]: value })); }

  /** Only the boxes that were filled in are sent. */
  private extraBody(): IssueTcExtras {
    const e = this.extras(); const t = (k: string) => (e[k] ?? '').trim(); const out: IssueTcExtras = {};
    if (t('nationality')) out.nationality = t('nationality');
    if (t('religion')) out.religion = t('religion');
    if (t('category')) out.category = t('category');
    if (t('qualified') === 'yes') out.qualifiedForPromotion = true; else if (t('qualified') === 'no') out.qualifiedForPromotion = false;
    if (t('promotedToClass') && t('qualified') === 'yes') out.promotedToClass = t('promotedToClass');
    if (t('workingDays')) out.workingDays = Number(t('workingDays'));
    if (t('daysPresent')) out.daysPresent = Number(t('daysPresent'));
    if (t('feeConcession')) out.feeConcession = t('feeConcession');
    if (t('applicationDate')) out.applicationDate = t('applicationDate');
    if (t('boardConduct')) out.boardConduct = t('boardConduct');
    return out;
  }

  protected readonly list = signal<TransferCertificate[]>([]);
  protected readonly status = signal('');
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly voiding = signal<number | null>(null);
  protected readonly voidReason = signal('');

  ngOnInit(): void { this.load(); }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list(this.status() || undefined).pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({ next: (l) => this.list.set(l), error: () => this.failed.set(true) });
  }

  protected reset(): void { this.check_.set(null); this.checkFailed.set(false); this.overrideDues.set(false); this.overrideReason.set(''); }

  protected check(): void {
    if (!this.studentId().trim() || this.busy()) return;
    this.busy.set(true);
    this.reset();
    this.api.check(this.studentId().trim()).pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => { this.check_.set(c); this.conduct.set(c.suggestedConduct || 'Good'); },
      error: () => this.checkFailed.set(true),
    });
  }

  protected async issue(c: TcCheck): Promise<void> {
    if (this.busy()) return;
    const ok = await this.confirmDialog.confirm({ title: 'Issue this certificate?', message: `A certificate number is used up for ${c.studentName}. A wrong one can only be voided, never reused.`, confirmText: 'Issue', variant: 'primary' });
    if (!ok) return;
    this.busy.set(true);
    this.api
      .issue({ studentId: c.studentId, conduct: this.conduct().trim() || undefined, remarks: this.remarks().trim() || undefined, confirm: true, overrideDues: c.requiresOverride ? this.overrideDues() : undefined,
               overrideReason: c.requiresOverride ? this.overrideReason().trim() : undefined, ...this.extraBody() })
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (t) => { this.toast.success(`Certificate ${t.certificateNumber} is issued.`); this.reset(); this.remarks.set(''); this.extras.set({}); this.studentId.set(''); this.pickKey.update((k) => k + 1); this.load(); },
        error: () => undefined,   // the server's plain reason is toasted; nothing was issued
      });
  }

  protected download(t: TransferCertificate, duplicate: boolean): void {
    const source: Observable<Blob> = duplicate ? this.api.duplicate(t.certificateId) : this.api.original(t.certificateId);
    source.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Transfer-certificate-${t.certificateNumber.replace(/[^A-Za-z0-9-]/g, '_')}${duplicate ? '-duplicate' : ''}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        if (duplicate) this.load();   // the duplicate count changed
      },
      error: () => this.toast.warning('The certificate could not be downloaded. Please try again.'),
    });
  }

  protected async doVoid(t: TransferCertificate): Promise<void> {
    if (this.voidReason().trim().length < 10 || this.busy()) return;
    const ok = await this.confirmDialog.confirm({ title: 'Void this certificate?', message: `${t.certificateNumber} will print nothing from now on and its number stays used. This cannot be undone.`, confirmText: 'Void it', variant: 'danger' });
    if (!ok) return;
    this.busy.set(true);
    this.api.void(t.certificateId, this.voidReason().trim()).pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.toast.success('The certificate is void.'); this.voiding.set(null); this.voidReason.set(''); this.load(); },
      error: () => undefined,
    });
  }
}
