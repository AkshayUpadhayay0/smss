import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, of, switchMap } from 'rxjs';
import { injectOpen } from '../../../../core/services/feature.service';
import { Breadcrumb, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, PaginationComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { PlanNoteComponent } from '../../../dashboard/components/plan-note/plan-note.component';
import { Section } from '../../../school-setup/models/section.model';
import { SectionService } from '../../../school-setup/services/section.service';
import { DirectoryStudent, placeLabel } from '../../models/student-directory.model';
import { StudentDirectoryService } from '../../services/student-directory.service';

/** Look up any currently enrolled student. Read-only: identification fields and a link to the read-only profile, nothing that changes anything. */
@Component({
  selector: 'app-directory-list',
  imports: [ReactiveFormsModule, RouterLink, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, PaginationComponent, PlanNoteComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../student-directory.scss',
  template: `
    <app-page-header title="Students" subtitle="Currently enrolled students" icon="graduation-cap" [breadcrumbs]="breadcrumbs" />

    @if (!open('STUDENTS')) {
      <app-plan-note />
    } @else {
      <app-card [noPadding]="true">
        <div class="toolbar">
          <div class="search">
            <app-input placeholder="Search by name, admission no. or student ID…" prefixIcon="search" (input)="onSearch($event)" />
          </div>
          <div class="filter"><app-select placeholder="All classes" [options]="classOptions()" [formControl]="classControl" /></div>
          <div class="filter"><app-select placeholder="All sections" [options]="sectionOptions()" [formControl]="sectionControl" /></div>
          @if (!loading() && !loadFailed()) {
            <span class="count" data-count="students">{{ total() }} {{ total() === 1 ? 'student' : 'students' }}</span>
          }
        </div>

        @if (loading()) {
          <p class="state" role="status">Loading…</p>
        } @else if (loadFailed()) {
          <p class="state" role="alert">The list could not be loaded. <app-button variant="secondary" size="sm" (click)="load()">Try again</app-button></p>
        } @else if (students().length === 0) {
          <p class="state" data-state="empty">{{ filtered() ? 'Nothing matches your filters.' : 'No student is enrolled in the current academic year.' }}</p>
        } @else {
          <table class="list" aria-label="Enrolled students">
            <thead>
              <tr><th>Student</th><th>Class</th><th>Roll no.</th><th>Date of birth</th><th>Parent / guardian</th></tr>
            </thead>
            <tbody>
              @for (s of students(); track s.studentId) {
                <tr [attr.data-student]="s.studentId">
                  <td><a [routerLink]="['/student-directory', s.studentId]"><strong>{{ s.fullName }}</strong></a><br /><span class="meta">{{ s.admissionNumber }} · {{ s.studentId }}</span></td>
                  <td>{{ place(s) }}</td>
                  <td>{{ s.rollNumber || '—' }}</td>
                  <td>{{ date(s.dateOfBirth) }}</td>
                  <td>{{ s.primaryGuardianName || '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        }

        <app-pagination [currentPage]="page()" [totalItems]="total()" [pageSize]="pageSize()" (pageChange)="goToPage($event)" (pageSizeChange)="onPageSize($event)" />
      </app-card>
    }
  `,
})
export class DirectoryListComponent implements OnInit {
  private readonly service = inject(StudentDirectoryService);
  private readonly sections = inject(SectionService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly open = injectOpen();
  protected readonly date = formatDate;
  protected readonly place = placeLabel;
  protected readonly breadcrumbs: Breadcrumb[] = [{ label: 'Students' }];

  protected readonly students = signal<DirectoryStudent[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  private readonly search = signal('');

  protected readonly classControl = new FormControl('', { nonNullable: true });
  protected readonly sectionControl = new FormControl('', { nonNullable: true });
  private readonly allSections = signal<Section[]>([]);
  private readonly classValue = signal('');
  private readonly sectionValue = signal('');
  private readonly activeSections = computed(() => this.allSections().filter((s) => s.statusName === 'Active' || s.statusName == null));
  protected readonly classOptions = computed<SelectOption[]>(() => {
    const seen = new Map(this.activeSections().map((s) => [s.classId, s.className]));
    const classes = [...seen].map(([value, label]) => ({ value: String(value), label })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    return [{ value: '', label: 'All classes' }, ...classes];
  });
  protected readonly sectionOptions = computed<SelectOption[]>(() => {
    const cls = this.classValue();
    const shown = this.activeSections().filter((s) => !cls || String(s.classId) === cls);
    return [{ value: '', label: 'All sections' }, ...shown.map((s) => ({ value: String(s.sectionId), label: cls ? s.sectionName : `${s.className} – ${s.sectionName}` }))];
  });
  protected readonly filtered = computed(() => !!(this.search().trim() || this.classValue() || this.sectionValue()));

  /** Each load cancels the one before it, so a slow answer can never overwrite a newer one. */
  private readonly requests = new Subject<void>();

  ngOnInit(): void {
    this.requests
      .pipe(
        switchMap(() =>
          this.service
            .list({ classId: Number(this.classControl.value) || undefined, sectionId: Number(this.sectionControl.value) || undefined, search: this.search(), page: this.page(), pageSize: this.pageSize() })
            .pipe(
              catchError(() => of(null)),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((r) => {
        this.loading.set(false);
        this.loadFailed.set(r === null);
        this.students.set(r?.students ?? []);
        this.total.set(r?.total ?? 0);
      });

    if (!this.open('STUDENTS')) return;
    this.sections.list().pipe(catchError(() => of([] as Section[])), takeUntilDestroyed(this.destroyRef)).subscribe((l) => this.allSections.set(l ?? []));
    this.classControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.classValue.set(v);
      this.sectionValue.set('');
      this.sectionControl.setValue('', { emitEvent: false });
      this.fromFirstPage();
    });
    this.sectionControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.sectionValue.set(v);
      this.fromFirstPage();
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.requests.next();
  }

  private fromFirstPage(): void {
    this.page.set(1);
    this.load();
  }

  protected onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value ?? '');
    this.fromFirstPage();
  }

  protected goToPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.fromFirstPage();
  }
}
