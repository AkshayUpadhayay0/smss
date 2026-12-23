import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { FEATURES } from '../../../../core/config/features';
import { FeatureService } from '../../../../core/services/feature.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, SecureImageComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { ResetPasswordDialogComponent } from '../../../password-reset/reset-password-dialog/reset-password-dialog.component';
import { SalaryCardComponent } from '../../../finance/components/salary-card/salary-card.component';
import { EmployeeDocumentsComponent } from '../../components/employee-documents/employee-documents.component';
import { EmployeeLoginDialogComponent } from '../../components/employee-login-dialog/employee-login-dialog.component';
import { EmployeePhotoDialogComponent } from '../../components/employee-photo-dialog/employee-photo-dialog.component';
import { Driver } from '../../../transport/models/transport.model';
import { TransportService } from '../../../transport/services/transport.service';
import { Employee, EmployeeLoginCreated, EmployeeLookups, EmployeePhoto, employmentStatusTone } from '../../models/employee.model';
import { EmployeeService } from '../../services/employee.service';

/** One employee: details, salary, photo, documents and the login. A School Admin page. */
@Component({
  selector: 'app-employee-detail',
  imports: [ButtonComponent, CardComponent, EmployeeDocumentsComponent, EmployeeLoginDialogComponent, EmployeePhotoDialogComponent, IconComponent, PageHeaderComponent, ResetPasswordDialogComponent, SalaryCardComponent, SecureImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './employee-detail.component.scss',
  templateUrl: './employee-detail.component.html',
})
export class EmployeeDetailComponent implements OnInit {
  private readonly service = inject(EmployeeService);
  private readonly features = inject(FeatureService);
  protected readonly transportLocked = computed(() => this.features.isLocked(FEATURES.TRANSPORT));
  protected readonly financeLocked = computed(() => this.features.isLocked(FEATURES.FINANCE));
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  private readonly transport = inject(TransportService);

  /** Bound from the :employeeId route param (withComponentInputBinding). */
  readonly employeeId = input.required<string>();

  protected readonly employee = signal<Employee | null>(null);
  protected readonly lookups = signal<EmployeeLookups | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly photoOpen = signal(false);
  protected readonly loginOpen = signal(false);
  protected readonly resetOpen = signal(false);
  /** The driving side, loaded only for an employee who is a driver. */
  protected readonly driving = signal<Driver | null>(null);
  /** Nobody resets their own password this way (the server refuses it too): a School Admin who is also an employee uses Change Password. */
  protected readonly isOwnLogin = computed(() => {
    const mine = this.auth.user()?.orgUserId?.toLowerCase();
    const login = this.employee()?.loginId?.toLowerCase();
    return !!mine && mine === login;
  });

  protected readonly fmt = formatDate;
  protected readonly tone = employmentStatusTone;
  protected readonly breadcrumbs = computed(() => [{ label: 'Employees', link: '/employees' }, { label: this.employee()?.fullName ?? 'Employee' }]);
  protected readonly photoUrl = computed(() => this.employee()?.photoUrl ?? null);
  protected readonly isActive = computed(() => this.employee()?.statusName === 'Active');
  protected readonly initials = computed(() =>
    (this.employee()?.fullName ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?',
  );

  ngOnInit(): void {
    this.load();
    this.service.lookups().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: (l) => this.lookups.set(l), error: () => undefined });
  }

  private loadDriving(id: string): void {
    this.transport.getDriver(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: (d) => this.driving.set(d), error: () => undefined });
  }

  protected openDrivers(): void {
    void this.router.navigate(['/transport/drivers']);
  }

  protected areaNames(d: Driver): string {
    return d.areas.map((a) => a.areaName).join(', ');
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.service
      .get(this.employeeId())
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (e) => {
          this.employee.set(e);
          if (e.isDriver && !this.features.isLocked(FEATURES.TRANSPORT)) this.loadDriving(e.employeeId);
        },
        error: () => this.loadFailed.set(true), // already toasted by the interceptor
      });
  }

  protected back(): void {
    void this.router.navigate(['/employees']);
  }

  protected edit(): void {
    void this.router.navigate(['/employees', this.employeeId(), 'edit']);
  }

  protected async toggleStatus(): Promise<void> {
    const e = this.employee();
    if (!e || this.busy()) return;
    const deactivate = this.isActive();
    const ok = await this.confirmDialog.confirm({
      title: deactivate ? 'Deactivate employee?' : 'Activate employee?',
      message: deactivate
        ? `${e.fullName} will be hidden as an inactive record${e.loginId ? ' and their login will stop working' : ''}. Use this for a duplicate or a mistaken record; for someone who has left, set their Employment status instead.`
        : `${e.fullName} will be active again${e.loginId ? ' and their login will work again' : ''}.`,
      confirmText: deactivate ? 'Deactivate' : 'Activate',
      variant: deactivate ? 'danger' : 'primary',
    });
    if (!ok) return;
    this.busy.set(true);
    this.service
      .toggleStatus(e.employeeId)
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.employee.set(updated);
          this.toast.success(updated.statusName === 'Active' ? 'Employee activated.' : 'Employee deactivated.');
        },
        error: () => undefined,
      });
  }

  protected onPhotoSaved(photo: EmployeePhoto): void {
    this.photoOpen.set(false);
    this.employee.update((e) => (e ? { ...e, photoUrl: photo.photoUrl ?? null } : e));
  }

  protected onLoginCreated(_: EmployeeLoginCreated): void {
    this.loginOpen.set(false);
    this.load(); // the login id and roles now show
  }
}
