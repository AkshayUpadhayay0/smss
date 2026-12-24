import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { injectOpen } from '../../../../core/services/feature.service';
import { Breadcrumb, ButtonComponent, CardComponent, PageHeaderComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { PlanNoteComponent } from '../../../dashboard/components/plan-note/plan-note.component';
import { DirectoryProfile, placeLabel } from '../../models/student-directory.model';
import { StudentDirectoryService } from '../../services/student-directory.service';

/** One enrolled student, read-only: no documents card, no fees and no actions. */
@Component({
  selector: 'app-directory-profile',
  imports: [RouterLink, ButtonComponent, CardComponent, PageHeaderComponent, PlanNoteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../student-directory.scss',
  template: `
    <app-page-header [title]="student()?.fullName ?? 'Student'" subtitle="Student details (read only)" icon="user" [breadcrumbs]="breadcrumbs">
      <a routerLink="/student-directory" class="back" data-link="back">Back to students</a>
    </app-page-header>

    @if (!open('STUDENTS')) {
      <app-plan-note />
    } @else if (loading()) {
      <app-card><p class="state" role="status">Loading…</p></app-card>
    } @else if (notFound()) {
      <app-card><p class="state" data-state="not-found">This student was not found among the currently enrolled students.</p></app-card>
    } @else if (student(); as s) {
      <app-card>
        <dl class="details">
          <div><dt>Student ID</dt><dd>{{ s.studentId }}</dd></div>
          <div><dt>Admission number</dt><dd>{{ s.admissionNumber }}</dd></div>
          <div><dt>Status</dt><dd>{{ s.statusName }}</dd></div>
          <div><dt>Academic year</dt><dd>{{ s.academicYearName }}</dd></div>
          <div><dt>Class</dt><dd>{{ place(s) }}</dd></div>
          <div><dt>Roll number</dt><dd>{{ s.rollNumber || '—' }}</dd></div>
          <div><dt>Date of birth</dt><dd>{{ date(s.dateOfBirth) }}</dd></div>
          <div><dt>Parent / guardian</dt><dd>{{ s.primaryGuardianName || '—' }}</dd></div>
          <div><dt>Admitted on</dt><dd>{{ date(s.admissionDate) }}</dd></div>
        </dl>
      </app-card>
    } @else {
      <app-card>
        <p class="state" role="alert">The student could not be loaded. <app-button variant="secondary" size="sm" (click)="load()">Try again</app-button></p>
      </app-card>
    }
  `,
})
export class DirectoryProfileComponent implements OnInit {
  private readonly service = inject(StudentDirectoryService);
  private readonly destroyRef = inject(DestroyRef);

  /** Bound from the route parameter. */
  readonly studentId = input.required<string>();

  protected readonly open = injectOpen();
  protected readonly date = formatDate;
  protected readonly place = placeLabel;
  protected readonly breadcrumbs: Breadcrumb[] = [{ label: 'Students', link: '/student-directory' }, { label: 'Student' }];

  protected readonly student = signal<DirectoryProfile | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  ngOnInit(): void {
    if (this.open('STUDENTS')) this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.notFound.set(false);
    this.service
      .get(this.studentId())
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.student.set(s),
        error: (e: { status?: number; statusCode?: number }) => this.notFound.set(e?.status === 404 || e?.statusCode === 404),
      });
  }
}
