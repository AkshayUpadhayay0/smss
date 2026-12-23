import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, finalize } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption, TableColumn, TableComponent } from '../../../../shared/components';
import { ResetPasswordDialogComponent } from '../../../password-reset/reset-password-dialog/reset-password-dialog.component';
import { EmployeeService } from '../../services/employee.service';
import { StaffLogin, StaffLoginService } from '../../services/staff-login.service';

interface Row extends StaffLogin {
  roleText: string;
}

const COLUMNS: TableColumn<Row>[] = [
  { key: 'displayName', label: 'Employee name' },
  { key: 'loginId', label: 'Employee ID' },
  { key: 'roleText', label: 'Role' },
  { key: 'canViewPassword', label: 'Password', type: 'template' },
];

/**
 * Staff logins of the school. The TEMPORARY password can be shown (eye) and copied until the person sets their own; after that only
 * Reset Password is possible. The password is fetched only when the eye is pressed and is kept in memory only while it is shown.
 */
@Component({
  selector: 'app-staff-logins',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, ResetPasswordDialogComponent, SelectComponent, TableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './staff-logins.component.scss',
  templateUrl: './staff-logins.component.html',
})
export class StaffLoginsComponent implements OnInit {
  private readonly service = inject(StaffLoginService);
  private readonly employees = inject(EmployeeService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = COLUMNS;
  protected readonly breadcrumbs = [{ label: 'Employees', route: '/employees' }, { label: 'Staff Login' }];
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly roleControl = new FormControl('', { nonNullable: true });

  protected readonly rows = signal<Row[]>([]);
  protected readonly roleOptions = signal<SelectOption[]>([{ label: 'All roles', value: '' }]);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  /** loginId -> the password, only while it is shown. */
  protected readonly shown = signal<Record<string, string>>({});
  protected readonly fetching = signal<string | null>(null);
  /** Only a School Admin may reset a password (the API refuses everyone else); Admission Staff see the page without that button. */
  protected readonly canReset = inject(AuthService).isSchoolAdmin;
  protected readonly resetTarget = signal<Row | null>(null);
  protected readonly count = computed(() => this.rows().length);

  ngOnInit(): void {
    this.employees.lookups().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (l) => this.roleOptions.set([{ label: 'All roles', value: '' }, ...l.assignableRoles.map((r) => ({ label: r.roleName, value: String(r.roleId) }))]),
      error: () => undefined, // the filter just stays at "All roles"
    });
    this.searchControl.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.roleControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.shown.set({});
    this.service
      .list(this.searchControl.value, this.roleControl.value)
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.rows.set(list.map((l) => ({ ...l, roleText: l.roles.join(', ') }))),
        error: () => { this.rows.set([]); this.loadFailed.set(true); },
      });
  }

  protected clear(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.roleControl.setValue('', { emitEvent: false });
    this.load();
  }

  protected isShown(row: Row): boolean {
    return row.loginId in this.shown();
  }

  protected passwordOf(row: Row): string {
    return this.shown()[row.loginId] ?? '';
  }

  protected toggle(row: Row): void {
    if (this.isShown(row)) {
      this.shown.update(({ [row.loginId]: _drop, ...rest }) => rest);
      return;
    }
    if (this.fetching()) return;
    this.fetching.set(row.loginId);
    this.service
      .password(row.loginId)
      .pipe(finalize(() => this.fetching.set(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.shown.update((s) => ({ ...s, [row.loginId]: p.password })),
        error: () => this.load(), // the reason is toasted; the row may have changed (the person set their own password)
      });
  }

  protected async copy(row: Row, what: 'id' | 'password'): Promise<void> {
    const value = what === 'id' ? row.loginId : this.passwordOf(row);
    try {
      await navigator.clipboard.writeText(value);
      this.toast.success(`${what === 'id' ? 'Login ID' : 'Password'} copied to clipboard.`);
    } catch {
      this.toast.warning('Could not copy automatically — please select and copy it manually.');
    }
  }

  protected closeReset(): void {
    this.resetTarget.set(null);
    this.load();
  }
}
