import { YearContextService, yearLabel } from '../../../../core/services/year-context.service';
import { followViewingYear } from '../../../../core/utils/follow-viewing-year';
import { ViewingYearBannerComponent } from '../../../../shared/components/viewing-year-banner/viewing-year-banner.component';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';
import {
  ButtonComponent,
  CardComponent,
  IconComponent,
  InputComponent,
  PageHeaderComponent,
  PaginationComponent,
  SelectComponent,
  SelectOption,
  SortChange,
  SortDirection,
  TableColumn,
  TableComponent,
} from '../../../../shared/components';
import { AcademicYear } from '../../../school-setup/models/academic-year.model';
import { AcademicYearService } from '../../../school-setup/services/academic-year.service';
import { AdmissionActionsComponent } from '../../components/admission-actions/admission-actions.component';
import { Admission, AdmissionDetail, AdmissionStatus, STATUS_META, formatDate } from '../../models/admission.model';
import { AdmissionService } from '../../services/admission.service';
import { admissionsCsv } from '../../utils/admission-csv';
import { downloadCsv } from '../../../finance/utils/finance-report-csv';

interface AdmissionRow extends Record<string, unknown> {
  admissionId: number;
  applicationNumber: string;
  applicantFullName: string;
  academicYearName: string;
  appliedClassName: string;
  admissionTypeName: string;
  applicationDateText: string;
  statusLabel: string;
  statusName: AdmissionStatus;
}

const COLUMNS: TableColumn<AdmissionRow>[] = [
  { key: 'applicationNumber', label: 'Application Number', sortable: true },
  { key: 'applicantFullName', label: 'Applicant Name', sortable: true },
  { key: 'academicYearName', label: 'Year', sortable: true },
  { key: 'appliedClassName', label: 'Applied Class', sortable: true },
  { key: 'admissionTypeName', label: 'Admission Type', sortable: true },
  { key: 'applicationDateText', label: 'Application Date', sortable: true },
  {
    key: 'statusLabel',
    label: 'Status',
    sortable: true,
    type: 'badge',
    tone: (label) => Object.values(STATUS_META).find((m) => m.label === label)?.tone ?? 'gray',
  },
];

const byText = (a: unknown, b: unknown) => String(a ?? '').localeCompare(String(b ?? ''), undefined, { sensitivity: 'base', numeric: true });

/** The school's admission applications, with the workflow actions valid for each row's status. */
@Component({
  selector: 'app-admission-list',
  imports: [ViewingYearBannerComponent, 
    ReactiveFormsModule,
    ButtonComponent,
    CardComponent,
    IconComponent,
    InputComponent,
    PageHeaderComponent,
    PaginationComponent,
    SelectComponent,
    TableComponent,
    AdmissionActionsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './admission-list.component.scss',
  templateUrl: './admission-list.component.html',
})
export class AdmissionListComponent implements OnInit {
  private readonly service = inject(AdmissionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = COLUMNS;
  protected readonly breadcrumbs = [{ label: 'Admissions' }];
  protected readonly statusOptions: SelectOption[] = (Object.keys(STATUS_META) as AdmissionStatus[]).map((s) => ({ label: STATUS_META[s].label, value: s }));

  protected readonly admissions = signal<Admission[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly search = signal('');
  /** '' = all statuses. */
  protected readonly statusFilter = signal('');
  protected readonly statusControl = new FormControl('', { nonNullable: true });
  /** '' = all classes / years. The options are the classes and years that actually have applications. */
  protected readonly classControl = new FormControl('', { nonNullable: true });
  protected readonly classFilter = signal('');
  protected readonly yearContext = inject(YearContextService);
  private readonly years = inject(AcademicYearService);
  /** The year the list follows: the header's viewing year, or the current year for a role without the selector. null = none known (every year is listed). */
  protected readonly followedYear = signal<{ id: number; name: string } | null>(null);
  /** The school's years, loaded only for a role without the header selector (Admission Staff): they pick the year here instead. */
  private readonly ownYears = signal<AcademicYear[]>([]);
  /** '' = follow the year; a year id (roles without the header selector) = that year; 'all' = every year. This list only. */
  protected readonly yearScopeControl = new FormControl('', { nonNullable: true });
  private readonly scope = signal('');
  protected readonly showingAll = computed(() => this.scope() === 'all' || (!this.scope() && !this.followedYear()));
  protected readonly shownYearName = computed(() => {
    const s = this.scope();
    return s && s !== 'all' ? (this.ownYears().find((y) => String(y.academicYearId) === s)?.yearName ?? '') : (this.followedYear()?.name ?? '');
  });
  protected readonly yearScopeOptions = computed<SelectOption[]>(() => {
    const y = this.followedYear();
    const others = this.ownYears()
      .filter((o) => o.academicYearId !== y?.id)
      .map((o) => ({ label: `${o.yearName} (${yearLabel(o)})`, value: String(o.academicYearId) }));
    return [...(y ? [{ label: y.name, value: '' }] : []), ...others, { label: 'All years', value: 'all' }];
  });
  protected readonly classOptions = computed<SelectOption[]>(() => this.distinctOptions((a) => [a.appliedClassId, a.appliedClassName]));
  protected readonly sortKey = signal<string | null>('applicationDateText');
  protected readonly sortDirection = signal<SortDirection>('desc');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);

  private readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    const cls = this.classFilter();
    const key = this.sortKey();
    const dir = this.sortDirection() === 'asc' ? 1 : -1;

    const rows = this.admissions()
      .filter((a) => !status || a.statusName === status)
      .filter((a) => !cls || String(a.appliedClassId) === cls)
      .filter((a) => !q || [a.applicationNumber, a.applicantFullName, a.appliedClassName ?? '', a.admissionTypeName ?? ''].some((t) => t.toLowerCase().includes(q)));

    const sorted = [...rows];
    if (key) {
      sorted.sort((a, b) => {
        // dates sort on the raw ISO value, not the formatted text
        const av = key === 'applicationDateText' ? a.applicationDate : this.toRow(a)[key];
        const bv = key === 'applicationDateText' ? b.applicationDate : this.toRow(b)[key];
        return byText(av, bv) * dir || b.admissionId - a.admissionId;
      });
    }
    return sorted.map((a) => this.toRow(a));
  });

  protected readonly total = computed(() => this.filtered().length);
  protected readonly pageRows = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  constructor() {
    // the year is the app's viewing year (header selector): the server is asked for that year's applications, with the explicit id
    followViewingYear((id) => {
      this.page.set(1);
      if (this.yearContext.canChoose()) {
        this.followedYear.set(id ? { id, name: this.yearContext.viewingYearName() } : null);
        this.load();
      } else {
        this.followCurrentYear();
      }
    });
  }

  /** Admission Staff have no header selector: the list starts on the school's current year and offers the other years itself. */
  private followCurrentYear(): void {
    this.years.list().pipe(catchError(() => of([])), takeUntilDestroyed(this.destroyRef)).subscribe((list) => {
      this.ownYears.set(list);
      const current = list.find((y) => y.isCurrent);
      this.followedYear.set(current ? { id: current.academicYearId, name: current.yearName } : null);
      this.load();
    });
  }

  ngOnInit(): void {
    this.yearScopeControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.scope.set(v);
      this.page.set(1);
      this.load();
    });
    this.statusControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.statusFilter.set(v ?? '');
      this.page.set(1);
    });
    this.classControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.classFilter.set(v ?? '');
      this.page.set(1);
    });
  }

  private distinctOptions(pick: (a: Admission) => [number, string | null | undefined]): SelectOption[] {
    const seen = new Map<number, string>();
    for (const a of this.admissions()) {
      const [id, name] = pick(a);
      if (name) seen.set(id, name);
    }
    return [{ label: 'All', value: '' }, ...[...seen].sort((x, y) => x[1].localeCompare(y[1], undefined, { numeric: true })).map(([id, name]) => ({ label: name, value: String(id) }))];
  }

  protected load(): void {
    const scope = this.scope();
    const academicYearId = scope === 'all' ? undefined : scope ? Number(scope) : this.followedYear()?.id;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.service
      .getAll(academicYearId ? { academicYearId } : {})
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.admissions.set(list ?? []),
        error: () => this.loadFailed.set(true), // already toasted by the interceptor
      });
  }

  private toRow(a: Admission): AdmissionRow {
    return {
      admissionId: a.admissionId,
      applicationNumber: a.applicationNumber,
      applicantFullName: a.applicantFullName,
      academicYearName: a.academicYearName ?? '',
      appliedClassName: a.appliedClassName ?? '',
      admissionTypeName: a.admissionTypeName ?? '',
      applicationDateText: formatDate(a.applicationDate),
      statusLabel: STATUS_META[a.statusName]?.label ?? a.statusName,
      statusName: a.statusName,
    };
  }

  /** The row's full record, for the actions component. */
  protected admissionOf(row: AdmissionRow): Admission {
    return this.admissions().find((a) => a.admissionId === row.admissionId)!;
  }

  protected onChanged(updated: AdmissionDetail): void {
    this.admissions.update((list) => list.map((a) => (a.admissionId === updated.admissionId ? { ...a, ...updated } : a)));
  }

  protected onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected onSort(change: SortChange): void {
    this.sortKey.set(change.key);
    this.sortDirection.set(change.direction);
    this.page.set(1);
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  /** Every application the filters currently show (not just the visible page), in the order of the table, as a CSV built in the browser. */
  protected exportCsv(): void {
    const rows = this.filtered().map((r) => this.admissionOf(r));
    if (!rows.length) return;
    downloadCsv(admissionsCsv(rows), `admissions-${this.showingAll() ? 'all-years' : this.shownYearName() || 'list'}`);
  }

  protected parentDetails(): void {
    void this.router.navigate(['/parent-details']);
  }

  protected pendingDocuments(): void {
    void this.router.navigate(['/student-documents']);
  }

  protected newApplication(): void {
    void this.router.navigate(['/admissions/new']);
  }

  protected view(row: AdmissionRow): void {
    void this.router.navigate(['/admissions', row.admissionId]);
  }
}
