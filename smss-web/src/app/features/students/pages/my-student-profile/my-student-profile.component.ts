import { injectOpen } from '../../../../core/services/feature.service';
import { StudentYearBannerComponent } from '../../../students/components/student-year-banner/student-year-banner.component';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, SecureImageComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { DashboardAttendance } from '../../../dashboard/models/student-dashboard.model';
import { StudentDashboardService } from '../../../dashboard/services/student-dashboard.service';
import { StudentMyLeaveComponent } from '../../../leave/components/student-my-leave/student-my-leave.component';
import { StudentMyFeesComponent } from '../../components/student-my-fees/student-my-fees.component';
import { ToastService } from '../../../../core/services/toast.service';
import { saveBlob } from '../../../homework/utils/homework-format';
import { StudentMyProfile } from '../../models/student.model';
import { StudentService } from '../../services/student.service';

type Tab = 'details' | 'attendance' | 'leave' | 'fees';

function initialsOf(name?: string | null): string {
  return (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
}

/**
 * "My Profile" for a Student login: their OWN record (GET /api/Student/me), read-only: no edit, no photo change. The Attendance tab shows the
 * year summary the Student dashboard already reads (no extra endpoint). Fees, exams, library, bank and previous-school sections do not exist yet.
 */
@Component({
  selector: 'app-my-student-profile',
  imports: [ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, SecureImageComponent, StudentMyLeaveComponent, StudentMyFeesComponent, StudentYearBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './my-student-profile.component.scss',
  templateUrl: './my-student-profile.component.html',
})
export class MyStudentProfileComponent implements OnInit {
  private readonly students = inject(StudentService);
  protected readonly open = injectOpen();
  private readonly dashboard = inject(StudentDashboardService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);

  protected readonly profile = signal<StudentMyProfile | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly tab = signal<Tab>('details');

  protected readonly attendance = signal<DashboardAttendance | null>(null);
  protected readonly attendanceLoading = signal(false);
  protected readonly attendanceFailed = signal(false);
  private attendanceLoaded = false;

  protected readonly fmt = formatDate;
  protected readonly initialsOf = initialsOf;
  protected readonly breadcrumbs = [{ label: 'My Profile' }];
  protected readonly photoUrl = computed(() => this.profile()?.profilePhotoUrl ?? null);
  protected readonly initials = computed(() => initialsOf(this.profile()?.fullName));
  /** The Leave tab loads its requests the first time it is opened. */
  protected readonly leaveOpened = signal(false);
  /** The Fees tab loads the fees the first time it is opened. */
  protected readonly feesOpened = signal(false);
  protected readonly isActive = computed(() => this.profile()?.statusName === 'Active');

  ngOnInit(): void {
    this.students
      .me()
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (p) => this.profile.set(p), error: () => this.loadFailed.set(true) }); // already toasted by the interceptor
  }

  protected readonly cardBusy = signal(false);

  /** The student's OWN ID card as a PDF (the server answers a calm message when no card can be issued). */
  protected downloadIdCard(): void {
    const p = this.profile();
    if (!p || this.cardBusy()) return;
    this.cardBusy.set(true);
    this.students
      .downloadMyIdCard()
      .pipe(finalize(() => this.cardBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          saveBlob(blob, `IDCard_${p.admissionNumber}.pdf`);
          this.toast.success('ID card downloaded.');
        },
        error: (e: Error) => this.toast.error(e.message),
      });
  }

  protected selectTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab === 'leave') this.leaveOpened.set(true);
    if (tab === 'fees') this.feesOpened.set(true);
    if (tab === 'attendance' && !this.attendanceLoaded) this.loadAttendance();
  }

  protected loadAttendance(): void {
    this.attendanceLoaded = true;
    this.attendanceLoading.set(true);
    this.attendanceFailed.set(false);
    this.dashboard
      .get()
      .pipe(finalize(() => this.attendanceLoading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (d) => this.attendance.set(d.attendance ?? null), error: () => this.attendanceFailed.set(true) });
  }
}
