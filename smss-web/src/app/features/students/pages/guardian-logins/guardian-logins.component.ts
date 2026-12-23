import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, finalize } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, TableColumn, TableComponent } from '../../../../shared/components';
import { ResetPasswordDialogComponent } from '../../../password-reset/reset-password-dialog/reset-password-dialog.component';
import { ParentAccountService } from '../../../parent-account/services/parent-account.service';
import { ParentAccountResult } from '../../../parent-account/models/parent-account.model';
import { GuardianLoginRow, LoginDirectoryService, loginState, loginStateTone } from '../../services/login-directory.service';

interface Row extends GuardianLoginRow {
  childrenText: string;
  loginIdText: string;
  state: string;
}

const COLUMNS: TableColumn<Row>[] = [
  { key: 'guardianName', label: 'Guardian name' },
  { key: 'relationship', label: 'Relation' },
  { key: 'mobileNumber', label: 'Mobile' },
  { key: 'childrenText', label: 'Children' },
  { key: 'loginIdText', label: 'Username' },
  { key: 'state', label: 'Password', type: 'badge', tone: loginStateTone },
];

/**
 * Guardian logins of the school. Like the student logins, a guardian's password is chosen through a one-time link and is never stored or shown: the screen shows the
 * state and offers "Send link again" (password not chosen yet) and "Reset Password" (the same dialog as Staff Login: a reason, then a new temporary password shown once). A guardian with no login gets one when a child's login is created.
 */
@Component({
  selector: 'app-guardian-logins',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, ResetPasswordDialogComponent, TableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../student-logins/student-logins.component.scss',
  templateUrl: './guardian-logins.component.html',
})
export class GuardianLoginsComponent implements OnInit {
  private readonly directory = inject(LoginDirectoryService);
  private readonly accounts = inject(ParentAccountService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = COLUMNS;
  protected readonly breadcrumbs = [{ label: 'Students', route: '/students' }, { label: 'Guardian Login' }];
  protected readonly searchControl = new FormControl('', { nonNullable: true });

  protected readonly rows = signal<Row[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busyId = signal<number | null>(null);
  /** Only a School Admin may reset a password (the API refuses everyone else); Admission Staff see the page without that button. */
  protected readonly canReset = inject(AuthService).isSchoolAdmin;
  protected readonly resetTarget = signal<Row | null>(null);
  protected readonly count = computed(() => this.rows().length);

  ngOnInit(): void {
    this.searchControl.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.directory
      .guardians(this.searchControl.value)
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.rows.set(list.map((r) => ({
          ...r,
          relationship: r.relationship ? r.relationship.charAt(0) + r.relationship.slice(1).toLowerCase() : '—',
          mobileNumber: r.mobileNumber ?? '—',
          childrenText: r.children.join(', ') || '—',
          loginIdText: r.loginId ?? '—',
          state: loginState(r),
        }))),
        error: () => { this.rows.set([]); this.loadFailed.set(true); },
      });
  }

  protected clear(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.load();
  }

  protected async copyId(loginId: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(loginId);
      this.toast.success('Login ID copied to clipboard.');
    } catch {
      this.toast.warning('Could not copy automatically — please select and copy it manually.');
    }
  }

  protected resend(row: Row): void {
    this.run(row, this.accounts.resend(row.guardianId), 'A new link was sent.');
  }

  protected closeReset(): void {
    this.resetTarget.set(null);
    this.load();
  }

  private run(row: Row, call: ReturnType<ParentAccountService['resend']>, done: string): void {
    if (this.busyId() !== null) return;
    this.busyId.set(row.guardianId);
    call.pipe(finalize(() => this.busyId.set(null)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r: ParentAccountResult) => {
        if (r.outcome === 'FAILED' || r.outcome === 'NOT_CREATED') this.toast.warning(r.reason || 'The link could not be sent.');
        else if (r.deliveries.length > 0 && r.deliveries.every((d) => d.status === 'FAILED')) this.toast.warning(`${done.replace('was sent', 'was made')} but it could not be delivered: check the parent's WhatsApp number or email.`);
        else this.toast.success(done);
        this.load();
      },
      error: () => this.load(), // the reason is toasted by the interceptor; show the truth
    });
  }
}
