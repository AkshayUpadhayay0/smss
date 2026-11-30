import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption, StudentPickerComponent, TextareaComponent } from '../../../../shared/components';
import { SectionHistoryComponent } from '../../components/section-history/section-history.component';
import { SectionChangeCheck, SectionTarget } from '../../models/student-leaving.model';
import { StudentLeavingService } from '../../services/student-leaving.service';

/**
 * Change a student's SECTION in the middle of the year (School Admin and Principal): same class, same year. Their enrolment, fees, transport and past attendance and marks stay as they are; only the section
 * and the roll number change, and the change is kept in the student's history. The server decides everything (the sections offered, the capacity, the roll number, what blocks it).
 */
@Component({
  selector: 'app-section-change',
  imports: [FormsModule, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, SectionHistoryComponent, SelectComponent, StudentPickerComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Change section" subtitle="Move a student to another section of the same class, this year" icon="arrow-right-left" [breadcrumbs]="[{ label: 'Students', link: '/students' }, { label: 'Change section' }]" />
    <div class="page-stack">
    <app-card title="Move a student">
      <p class="form-hint">The class, the fees and the past attendance and marks do not change. Search for the student and check.</p>
      <div class="field-row top">
        <app-student-picker class="f picker" label="Student" scope="LIVE" data-student (selected)="studentId.set($event ?? ''); reset()" />
        <app-button data-check-btn variant="secondary" [disabled]="!studentId().trim() || busy()" (click)="check()">Check</app-button>
        @if (!studentId().trim() && !busy()) { <span class="action-hint" data-check-hint>Choose a student to check.</span> }
      </div>
      @if (failed()) { <p class="issue" role="alert" data-failed>That could not be checked. Please try again.</p> }
      @if (result(); as c) {
        <div class="panel" data-check>
          <dl class="summary" data-summary aria-label="The student">
            <div><dt>Student</dt><dd><strong>{{ c.studentName }}</strong> ({{ c.studentId }})</dd></div>
            <div><dt>Class</dt><dd data-class>{{ c.className }}</dd></div>
            <div><dt>Current section</dt><dd data-current>Section {{ c.currentSectionName }} · roll {{ c.currentRoll ?? '-' }}</dd></div>
            <div><dt>Year</dt><dd>{{ c.yearName }}</dd></div>
            <div class="wide"><dt>Sections available</dt>
              <dd data-targets>@for (t of c.targets; track t.sectionId) { <span class="chip" [class.full]="t.isFull">Section {{ t.sectionName }} · {{ t.enrolled }}{{ t.maxStrength ? ' of ' + t.maxStrength : '' }}{{ t.isFull ? ' (full)' : '' }}</span> } @empty { <span class="muted">No other section is available.</span> }</dd></div>
          </dl>
          @if (c.blockers.length) { <ul class="issue" data-blockers>@for (b of c.blockers; track b) { <li>{{ b }}</li> }</ul> }
          @if (c.canChange) {
            <div class="field-row">
              <app-select class="f" label="New section" placeholder="Choose…" data-target [options]="targetOptions()" [ngModel]="pickedId()" (ngModelChange)="pick($event)" />
              <app-input class="f" label="Roll number (optional)" data-roll [maxLength]="30" [placeholder]="picked() ? 'Next free: ' + picked()!.nextRoll : ''" [ngModel]="roll()" (ngModelChange)="roll.set($event)" />
              <app-input class="f" label="Effective date" type="date" data-date placeholder="Today" [ngModel]="date()" (ngModelChange)="date.set($event)" />
            </div>
            <p class="form-hint">Leave the effective date empty to use today.</p>
            <app-textarea class="wide-field" label="Reason (at least 10 characters)" data-reason [rows]="2" [maxLength]="500" [ngModel]="reason()" (ngModelChange)="reason.set($event)" [errorText]="reason().trim().length > 0 && reason().trim().length < 10 ? 'Write at least 10 characters.' : undefined" />
            <div class="field-row">
              <app-button data-change-btn [disabled]="busy() || !picked() || reason().trim().length < 10" (click)="change(c)">{{ busy() ? 'Moving…' : 'Change section' }}</app-button>
              @if ((!picked() || reason().trim().length < 10) && !busy()) { <span class="action-hint" data-change-hint>{{ !picked() ? 'Choose the new section.' : 'Give a reason of at least 10 characters.' }}</span> }
            </div>
          }
          <app-section-history [studentId]="c.studentId" [refreshKey]="historyKey()" />
        </div>
      }
    </app-card>
    </div>
  `,
  styles: `
    .f { flex: 1 1 200px; max-width: 260px; }
    .picker { flex: 2 1 300px; max-width: 460px; }
    .wide-field { display: block; width: 100%; }
    .panel { display: flex; flex-direction: column; gap: var(--space-4); margin-top: var(--space-4); }
    .issue { color: #991b1b; margin: var(--space-2) 0 0; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-3) var(--space-5); margin: 0; padding: var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-muted); }
    .summary dt { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-text-muted); }
    .summary dd { margin: 2px 0 0; font-size: var(--text-sm); }
    .summary .wide { grid-column: 1 / -1; }
    .chip { display: inline-block; margin: 0 var(--space-2) var(--space-1) 0; padding: 2px var(--space-3); border-radius: 999px; background: #ede9fe; color: #5b21b6; font-size: var(--text-sm); }
    .chip.full { background: #f3f4f6; color: #6b7280; }
    .muted { color: var(--color-text-muted); }
    @media (max-width: 640px) { .f, .field-row app-button { flex: 1 1 100%; max-width: none; } }
  `,
})
export class SectionChangeComponent {
  private readonly api = inject(StudentLeavingService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly studentId = signal('');
  protected readonly result = signal<SectionChangeCheck | null>(null);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly picked = signal<SectionTarget | null>(null);
  protected readonly roll = signal('');
  protected readonly date = signal('');
  protected readonly reason = signal('');
  protected readonly historyKey = signal(0);

  protected readonly pickedId = computed(() => (this.picked() ? String(this.picked()!.sectionId) : ''));
  protected readonly targetOptions = computed<SelectOption[]>(() =>
    (this.result()?.targets ?? []).map((t) => ({ label: `Section ${t.sectionName} (${t.enrolled}${t.maxStrength ? ' of ' + t.maxStrength : ''}${t.isFull ? ', full' : ''})`, value: String(t.sectionId), disabled: t.isFull })),
  );

  protected reset(): void { this.result.set(null); this.failed.set(false); this.picked.set(null); this.roll.set(''); }

  protected pick(id: string): void { this.picked.set(this.result()?.targets.find((t) => String(t.sectionId) === id) ?? null); }

  protected check(): void {
    if (!this.studentId().trim() || this.busy()) return;
    this.busy.set(true);
    this.reset();
    this.api.sectionCheck(this.studentId().trim()).pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({ next: (c) => this.result.set(c), error: () => this.failed.set(true) });
  }

  protected async change(c: SectionChangeCheck): Promise<void> {
    const t = this.picked();
    if (!t || this.busy() || this.reason().trim().length < 10) return;
    const ok = await this.confirmDialog.confirm({ title: 'Change this student\'s section?', message: `${c.studentName} moves from Section ${c.currentSectionName} to Section ${t.sectionName}. The change is kept in their history.`, confirmText: 'Move', variant: 'primary' });
    if (!ok) return;
    this.busy.set(true);
    this.api
      .changeSection({ studentId: c.studentId, toSectionId: t.sectionId, reason: this.reason().trim(), confirm: true, rollNumber: this.roll().trim() || undefined, effectiveDate: this.date() || undefined })
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => { this.toast.success(`${r.studentName} is now in Section ${r.toSection} (roll ${r.toRoll ?? '-'}).`); this.reason.set(''); this.date.set(''); this.picked.set(null); this.roll.set(''); this.busy.set(false); this.historyKey.update((k) => k + 1); this.check(); },
        error: () => undefined,   // the server's plain reason is toasted; nothing was changed
      });
  }
}
