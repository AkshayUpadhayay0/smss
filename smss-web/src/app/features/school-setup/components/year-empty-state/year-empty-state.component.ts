import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { YearContextService } from '../../../../core/services/year-context.service';
import { ButtonComponent, CardComponent, IconComponent } from '../../../../shared/components';
import { YearSetupCounts, YearSetupSummary } from '../../models/academic-year.model';
import { CopyPart } from '../../models/academic-setup.model';
import { AcademicYearService } from '../../services/academic-year.service';
import { YearCopyWizardComponent } from '../year-copy-wizard/year-copy-wizard.component';

/** The setup areas that can be empty in a year, with the words, the count to look at and the year-copy parts that fill them. */
export type SetupArea = 'classes' | 'sections' | 'subjects' | 'classTeachers' | 'schedules' | 'timetables' | 'feeStructures' | 'reportSchemes';

export const SETUP_AREAS: Record<SetupArea, { noun: string; count: keyof YearSetupCounts; parts: CopyPart[] }> = {
  classes: { noun: 'classes', count: 'classesOffered', parts: ['CLASSES_SECTIONS'] },
  sections: { noun: 'sections', count: 'sectionsOffered', parts: ['CLASSES_SECTIONS'] },
  subjects: { noun: 'subject mappings', count: 'subjectsMapped', parts: ['SUBJECTS'] },
  classTeachers: { noun: 'class teachers', count: 'classTeachers', parts: ['CLASS_TEACHERS'] },
  schedules: { noun: 'bell schedule assignments', count: 'schedulesAssigned', parts: ['SCHEDULES'] },
  timetables: { noun: 'timetables', count: 'timetables', parts: ['TIMETABLE'] },
  feeStructures: { noun: 'fee structures', count: 'feeStructures', parts: ['FEE_STRUCTURES'] },
  // a scheme takes only classes the year offers and subjects mapped to them, so those parts come with it
  reportSchemes: { noun: 'report schemes', count: 'reportSchemes', parts: ['CLASSES_SECTIONS', 'SUBJECTS', 'REPORT_SCHEMES'] },
};

/**
 * The year-aware empty state every setup screen shows when the viewed year has nothing set up for it: "Nothing set up in 2027-28 yet", what the previous year has, and
 * "Copy from previous year" (the existing year-copy wizard, opened with this screen's parts ticked and the previous year chosen). A closed year gets the explanation only.
 * Extra actions of the screen (Add class, Offer existing classes ...) go inside the tag. It shows NOTHING while the year has data, while loading, or if the summary could not be read.
 */
@Component({
  selector: 'app-year-empty-state',
  imports: [ButtonComponent, CardComponent, IconComponent, YearCopyWizardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (summary(); as s) {
      @if (isEmpty()) {
        <app-card>
          <div class="empty" data-empty-state>
            <app-icon name="calendar" [size]="28" />
            <h3 data-empty="title">Nothing set up in {{ s.yearName }} yet</h3>
            <p data-empty="text">There are no {{ meta().noun }} in {{ s.yearName }}.</p>
            @if (s.isClosed) {
              <p class="muted" data-empty="closed">{{ s.yearName }} is closed, so nothing can be added to it. Reopen it under Academic Years to set it up.</p>
            } @else if (s.previousYear; as p) {
              @if (previousCount() > 0) {
                <p class="muted" data-empty="previous">{{ p.yearName }} has {{ previousCount() }} {{ meta().noun }}.</p>
              }
            } @else {
              <p class="muted" data-empty="first">This is the school's first academic year, so there is nothing to copy from.</p>
            }
            <!-- ONE projection slot (Angular fills only the last of several): the screen's own actions, next to Copy; none for a closed year -->
            <div class="actions" [hidden]="s.isClosed">
              @if (canCopy() && !s.isClosed) {
                <app-button data-action="copy" (click)="copyOpen.set(true)"><app-icon name="copy" [size]="16" />Copy from previous year</app-button>
              }
              <ng-content />
            </div>
          </div>
        </app-card>
      }
      @if (copyOpen() && targetYear(); as t) {
        <app-year-copy-wizard
          [target]="t"
          [years]="years.allYears()"
          [initialParts]="meta().parts"
          [initialSourceId]="s.previousYear?.academicYearId ?? null"
          (closed)="copyOpen.set(false)"
          (done)="onCopied()"
        />
      }
    }
  `,
  styles: `
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-6);
      text-align: center;
    }
    h3 {
      margin: 0;
    }
    p {
      margin: 0;
    }
    .muted {
      color: var(--color-text-muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      justify-content: center;
    }
  `,
})
export class YearEmptyStateComponent {
  private readonly api = inject(AcademicYearService);
  protected readonly years = inject(YearContextService);

  /** The year being viewed (null while it is not known). */
  readonly yearId = input.required<number | null>();
  readonly area = input.required<SetupArea>();
  /** The copy ran: the screen reloads its list. */
  readonly copied = output<void>();

  protected readonly summary = signal<YearSetupSummary | null>(null);
  protected readonly copyOpen = signal(false);
  protected readonly meta = computed(() => SETUP_AREAS[this.area()]);
  protected readonly isEmpty = computed(() => {
    const s = this.summary();
    return !!s && s.counts[this.meta().count] === 0;
  });
  protected readonly previousCount = computed(() => this.summary()?.previousCounts?.[this.meta().count] ?? 0);
  /** Copy is offered when the previous year has something of this area and this screen has a copy part. */
  protected readonly canCopy = computed(() => this.meta().parts.length > 0 && this.previousCount() > 0);
  protected readonly targetYear = computed(() => this.years.allYears().find((y) => y.academicYearId === this.yearId()) ?? null);

  constructor() {
    effect(() => {
      const id = this.yearId();
      untracked(() => {
        this.summary.set(null);   // another year: forget the old answer until the new one arrives
        this.load(id);
      });
    });
  }

  /** Reloads the counts (after a copy, or when the screen added something). */
  reload(): void {
    this.load(this.yearId());
  }

  private load(id: number | null): void {
    if (id === null) return;
    this.api.setupSummary(id).subscribe({
      next: (s) => {
        if (this.yearId() === id) this.summary.set(s);
      },
      error: () => undefined, // the error interceptor already toasted; the screen falls back to its own empty message
    });
  }

  protected onCopied(): void {
    this.reload();   // the wizard stays open on its "done" page (its own Close button ends it); the counts behind it are refreshed
    this.copied.emit();
  }
}
