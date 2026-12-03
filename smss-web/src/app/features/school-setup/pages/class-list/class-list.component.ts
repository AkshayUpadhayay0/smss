import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { YearContextService } from '../../../../core/services/year-context.service';
import { followViewingYear } from '../../../../core/utils/follow-viewing-year';
import { ToastService } from '../../../../core/services/toast.service';
import {
  ButtonComponent,
  CardComponent,
  IconComponent,
  InputComponent,
  PageHeaderComponent,
  PaginationComponent,
  SortChange,
  SortDirection,
  TableColumn,
  TableComponent,
} from '../../../../shared/components';
import { ClassFormModalComponent } from '../../components/class-form-modal/class-form-modal.component';
import { YearEmptyStateComponent } from '../../components/year-empty-state/year-empty-state.component';
import { ClassRow, SchoolClass } from '../../models/class.model';
import { ClassService } from '../../services/class.service';

const COLUMNS: TableColumn<ClassRow>[] = [
  { key: 'className', label: 'Class Name', sortable: true },
  { key: 'classCode', label: 'Class Code', sortable: true },
  { key: 'sequenceOrder', label: 'Sequence Order', sortable: true },
  { key: 'nextClassName', label: 'Next Class', sortable: true },
  { key: 'statusName', label: 'Status', type: 'status', sortable: true },
];
/** Shown only while "All classes of the school" is on: whether the class runs in the viewed year. */
const OFFERED_COLUMN: TableColumn<ClassRow> = { key: 'offeredLabel', label: 'In this year', type: 'badge', sortable: true };

/** The signed-in school's own classes (the server scopes everything to the token's school). */
@Component({
  selector: 'app-class-list',
  imports: [ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, PaginationComponent, TableComponent, ClassFormModalComponent, YearEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './class-list.component.scss',
  templateUrl: './class-list.component.html',
})
export class ClassListComponent {
  private readonly service = inject(ClassService);
  private readonly router = inject(Router);
  protected readonly years = inject(YearContextService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly breadcrumbs = [{ label: 'School Setup' }, { label: 'Class' }];

  /** EVERY class of the school (the master list): needed for the next-class choices and for the "All classes" view. */
  protected readonly classes = signal<SchoolClass[]>([]);
  /** The ids of the classes OFFERED in the viewed year. */
  protected readonly offeredIds = signal<ReadonlySet<number>>(new Set());
  /** The year on screen: the viewing year chosen in the top bar. null = not known (loading, or the school has none). */
  protected readonly yearId = signal<number | null>(null);
  /** Off (default): only the classes offered in the viewed year. On: every class of the school, with a column saying whether it runs this year. */
  protected readonly showAll = signal(false);
  protected readonly columns = computed(() => (this.showAll() ? [...COLUMNS, OFFERED_COLUMN] : COLUMNS));
  protected readonly yearClosed = computed(() => this.years.viewingYear()?.isClosed === true);
  /** A new class is offered in the viewed year, so adding needs a year that is known and open. */
  protected readonly canAdd = computed(() => this.yearId() !== null && !this.yearClosed());
  protected readonly noYear = computed(() => this.yearId() === null && this.years.state() !== 'loading');
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busyId = signal<number | null>(null);
  /** null = closed; { schoolClass: null } = create; { schoolClass } = edit */
  protected readonly modal = signal<{ schoolClass: SchoolClass | null } | null>(null);

  protected readonly search = signal('');
  // Display order, not alphabetical: Nursery before Class 1
  protected readonly sortKey = signal<string | null>('sequenceOrder');
  protected readonly sortDirection = signal<SortDirection>('asc');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);

  private readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const key = this.sortKey();
    const dir = this.sortDirection() === 'asc' ? 1 : -1;

    const shown = this.showAll() ? this.classes() : this.classes().filter((c) => this.offeredIds().has(c.classId));
    const rows = shown.map((c) => this.toRow(c)).filter(
      (r) => !q || [r.className, r.classCode, String(r.sequenceOrder), r.statusName].some((t) => t.toLowerCase().includes(q)),
    );
    if (!key) return rows;

    return [...rows].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      // Ties (and the default order) fall back to the class name, matching the server's ordering
      const primary =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { sensitivity: 'base', numeric: true });
      return (primary || a.className.localeCompare(b.className, undefined, { sensitivity: 'base', numeric: true })) * (primary ? dir : 1);
    });
  });

  protected readonly total = computed(() => this.filtered().length);
  protected readonly pageRows = computed<ClassRow[]>(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  constructor() {
    // follows the viewing year (the top-bar selector): reloads for the new year each time it changes
    followViewingYear((id) => this.load(id));
  }

  private lastYear: number | null | undefined;

  protected load(year: number | null | undefined = this.lastYear): void {
    this.lastYear = year;
    this.yearId.set(year ?? null);
    this.loading.set(true);
    this.loadFailed.set(false);
    forkJoin({ all: this.service.list(), offered: year != null ? this.service.list(year) : this.service.list() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ all, offered }) => {
          this.classes.set(all);
          // with no year known there is no "offered" view: every class is shown, and adding is off
          this.offeredIds.set(new Set(offered.map((c) => c.classId)));
        },
        error: () => this.loadFailed.set(true), // already toasted by the interceptor
      });
  }

  protected goToAcademicSetup(): void {
    void this.router.navigate(['/school-setup/academic-setup']);
  }

  private toRow(c: SchoolClass): ClassRow {
    return {
      classId: c.classId,
      className: c.className,
      classCode: c.classCode ?? '',
      sequenceOrder: c.sequenceOrder,
      nextClassName: c.nextClassName ?? '— (students pass out)',
      statusName: c.statusName ?? 'Inactive',
      isActive: c.statusName === 'Active',
      offeredLabel: this.offeredIds().has(c.classId) ? 'Yes' : 'No',
    };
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

  protected openCreate(): void {
    if (!this.canAdd()) return;
    this.modal.set({ schoolClass: null });
  }

  protected openEdit(row: ClassRow): void {
    this.modal.set({ schoolClass: this.classes().find((c) => c.classId === row.classId) ?? null });
  }

  protected onSaved(saved: SchoolClass): void {
    const wasNew = !this.classes().some((c) => c.classId === saved.classId);
    this.modal.set(null);
    if (wasNew) this.offeredIds.update((s) => new Set([...s, saved.classId]));   // a new class is offered in the viewed year by the server in the same step
    this.classes.update((list) => (list.some((c) => c.classId === saved.classId) ? list.map((c) => (c.classId === saved.classId ? saved : c)) : [...list, saved]));
  }

  protected async toggleStatus(row: ClassRow): Promise<void> {
    const deactivating = row.isActive;
    const confirmed = await this.confirmDialog.confirm({
      title: `${deactivating ? 'Deactivate' : 'Activate'} class?`,
      message: deactivating
        ? `"${row.className}" will be marked Inactive. Nothing is deleted and you can activate it again later.`
        : `"${row.className}" will be marked Active again.`,
      confirmText: deactivating ? 'Deactivate' : 'Activate',
      variant: deactivating ? 'danger' : 'primary',
    });
    if (!confirmed) return;

    this.busyId.set(row.classId);
    this.service
      .toggleStatus(row.classId)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (updated) => {
          this.classes.update((list) => list.map((c) => (c.classId === updated.classId ? updated : c)));
          this.toast.success(`${updated.className} is now ${updated.statusName}.`);
        },
        error: () => undefined, // already toasted by the interceptor
      });
  }
}
