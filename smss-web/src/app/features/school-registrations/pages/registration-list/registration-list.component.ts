import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, of, switchMap, tap } from 'rxjs';
import {
  ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, PaginationComponent, TableColumn, TableComponent,
} from '../../../../shared/components';
import { RegistrationResultComponent } from '../../../schools/components/registration-result/registration-result.component';
import { SchoolRegistrationResponse } from '../../../schools/models/school.model';
import { RegistrationDetailDialogComponent } from '../../components/registration-detail-dialog/registration-detail-dialog.component';
import { RegistrationListItem, RegistrationQuery, STATUS_LABEL, statusTone } from '../../models/registration-request.model';
import { SchoolRegistrationRequestService } from '../../services/school-registration-request.service';

interface Row {
  requestId: number;
  received: string;
  school: string;
  udise: string;
  contact: string;
  email: string;
  check: string;
  status: string;
  [key: string]: unknown;
}

type Tab = RegistrationQuery['status'];

/** Requests from the public "Register free" form (Super Admin): waiting ones first, with search and server-side paging. */
@Component({
  selector: 'app-registration-list',
  imports: [
    ReactiveFormsModule, RouterLink, PageHeaderComponent, CardComponent, ButtonComponent, IconComponent, InputComponent, TableComponent, PaginationComponent,
    RegistrationDetailDialogComponent, RegistrationResultComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './registration-list.component.scss',
  providers: [DatePipe],
  template: `
    <app-page-header title="Registration Requests" subtitle="Schools that asked to be registered from the website" icon="inbox" [breadcrumbs]="[{ label: 'Registration Requests' }]" />

    @if (created(); as result) {
      <app-registration-result [result]="result" (done)="created.set(null)" />
      <p class="next">
        After you have copied the password: <a [routerLink]="['/schools', result.school.schoolId, 'edit']">add the school's address and map location</a>.
        The request form does not ask for them.
      </p>
    } @else {
      <app-card [noPadding]="true">
        <div class="tabs" role="tablist" aria-label="Request status">
          @for (t of tabs; track t.value) {
            <button type="button" role="tab" [attr.aria-selected]="tab() === t.value" [class.active]="tab() === t.value" (click)="selectTab(t.value)">{{ t.label }}</button>
          }
        </div>

        <div class="filters">
          <div class="f-search"><app-input placeholder="Search school, UDISE code or email…" prefixIcon="search" [formControl]="search" /></div>
          <span class="count">{{ total() }} {{ total() === 1 ? 'request' : 'requests' }}</span>
        </div>

        <app-table [columns]="columns" [rows]="rows()" [loading]="loading()" [hasActions]="true" [emptyMessage]="emptyMessage()">
          <ng-template #rowActions let-row>
            <app-button variant="secondary" size="sm" aria-label="View request" title="View" (click)="openId.set(row.requestId)"><app-icon name="eye" [size]="14" /> View</app-button>
          </ng-template>
        </app-table>

        @if (loadFailed()) {
          <div class="retry"><app-button variant="secondary" size="sm" (click)="reload()">Try again</app-button></div>
        }

        <app-pagination [currentPage]="page()" [totalItems]="total()" [pageSize]="pageSize()" (pageChange)="goToPage($event)" (pageSizeChange)="onPageSize($event)" />
      </app-card>
    }

    @if (openId(); as id) {
      <app-registration-detail-dialog [requestId]="id" (closed)="openId.set(null)" (changed)="reload()" (approved)="showCreated($event)" />
    }
  `,
})
export class RegistrationListComponent implements OnInit {
  private readonly service = inject(SchoolRegistrationRequestService);
  private readonly datePipe = inject(DatePipe);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly tabs: { value: Tab; label: string }[] = [
    { value: 'PENDING', label: 'Waiting' },
    { value: 'APPROVED', label: 'Approved' },
    { value: 'REJECTED', label: 'Rejected' },
    { value: '', label: 'All' },
  ];

  protected readonly columns: TableColumn<Row>[] = [
    { key: 'received', label: 'Received' },
    { key: 'school', label: 'School' },
    { key: 'udise', label: 'UDISE code' },
    { key: 'contact', label: 'Contact' },
    { key: 'email', label: 'Email' },
    { key: 'check', label: 'To check' },
    { key: 'status', label: 'Status', type: 'badge', tone: statusTone },
  ];

  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly tab = signal<Tab>('PENDING');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly total = signal(0);
  protected readonly items = signal<RegistrationListItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly openId = signal<number | null>(null);
  /** The school an approval has just created; its password is shown once. */
  protected readonly created = signal<SchoolRegistrationResponse | null>(null);
  private readonly searched = signal('');

  protected readonly rows = computed<Row[]>(() =>
    this.items().map((i) => ({
      requestId: i.requestId,
      received: this.datePipe.transform(i.createdAt, 'dd MMM yyyy, h:mm a') ?? '',
      school: i.schoolName,
      udise: i.schoolCode,
      contact: i.contactName,
      email: i.contactEmail,
      check: i.warnings.length ? i.warnings.join(' ') : '–',
      status: STATUS_LABEL[i.status],
    })),
  );

  protected readonly emptyMessage = computed(() => {
    if (this.loadFailed()) return 'Could not load the requests.';
    if (this.searched()) return 'No requests match this search.';
    return this.tab() === 'PENDING' ? 'No requests are waiting.' : 'No requests here yet.';
  });

  private readonly load$ = new Subject<void>();

  constructor() {
    // Latest request wins: a slow answer to an old filter can never overwrite a newer one
    this.load$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.loadFailed.set(false);
        }),
        switchMap(() =>
          this.service.list({ status: this.tab(), search: this.search.value, page: this.page(), pageSize: this.pageSize() }).pipe(
            catchError(() => {
              this.loadFailed.set(true);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        this.items.set(res?.items ?? []);
        this.total.set(res?.total ?? 0);
        this.loading.set(false);
      });
  }

  ngOnInit(): void {
    this.search.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.searched.set(v.trim());
      this.page.set(1);
      this.load$.next();
    });
    this.load$.next();
  }

  protected selectTab(value: Tab): void {
    if (this.tab() === value) return;
    this.tab.set(value);
    this.page.set(1);
    this.load$.next();
  }

  protected goToPage(p: number): void {
    this.page.set(p);
    this.load$.next();
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
    this.load$.next();
  }

  protected showCreated(result: SchoolRegistrationResponse): void {
    this.openId.set(null);
    this.created.set(result);
  }

  protected reload(): void {
    this.load$.next();
  }
}
