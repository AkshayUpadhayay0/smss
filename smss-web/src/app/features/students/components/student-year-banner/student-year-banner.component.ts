import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../../../core/services/api.service';

/** The year a student's screens show, as the server's one rule decides it. `message` is set only when that is not the school's current year. */
export interface StudentYear {
  academicYearId?: number | null;
  academicYearName?: string | null;
  currentYearName?: string | null;
  isCurrent: boolean;
  message?: string | null;
}

/**
 * On every student screen: names the year shown, or says in words that the student is not enrolled in the current year yet.
 * Screens that only make sense in the current year read `outdated()` and show nothing but this message.
 */
@Component({
  selector: 'app-student-year-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; }
    p { margin: 0; color: var(--color-text-muted); font-size: var(--text-sm); }
    p.warn { padding: var(--space-3) var(--space-4); border: 1px solid var(--color-border); border-left: 4px solid var(--color-primary-700, var(--color-primary)); border-radius: var(--radius-md); background: var(--color-surface, #fff); color: inherit; }
  `],
  template: `
    @if (year(); as y) {
      @if (y.message) {
        <p class="warn" role="status" data-banner="student-year">{{ y.message }}</p>
      } @else if (y.academicYearName) {
        <p data-field="student-year">Academic year {{ y.academicYearName }}</p>
      }
    }
  `,
})
export class StudentYearBannerComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly year = signal<StudentYear | null>(null);
  readonly outdated = computed(() => this.year()?.isCurrent === false);

  ngOnInit(): void {
    // if this cannot be read the page still works: the server itself never answers old timetable or homework data
    this.api.get<StudentYear>('/api/Student/me/year', undefined, { skipErrorToast: true }).subscribe({ next: (y) => this.year.set(y), error: () => this.year.set(null) });
  }
}
