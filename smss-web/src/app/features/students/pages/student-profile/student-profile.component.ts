import { injectOpen } from '../../../../core/services/feature.service';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { FEATURES } from '../../../../core/config/features';
import { FeatureService } from '../../../../core/services/feature.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { initialsOf } from '../../../../core/utils/upload-url';
import { ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, TableColumn, TableComponent, SecureImageComponent } from '../../../../shared/components';
import { ROLES } from '../../../../core/config/route-roles';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { saveBlob } from '../../../homework/utils/homework-format';
import { StudentFeesTabComponent } from '../../components/student-fees-tab/student-fees-tab.component';
import { ResetPasswordDialogComponent } from '../../../password-reset/reset-password-dialog/reset-password-dialog.component';
import { ParentAccountCardComponent } from '../../../parent-account/components/parent-account-card/parent-account-card.component';
import { SectionHistoryComponent } from '../../../student-leaving/components/section-history/section-history.component';
import { StudentLoginDialogComponent } from '../../components/student-login-dialog/student-login-dialog.component';
import { StudentDocumentsComponent } from '../../../student-documents/components/student-documents/student-documents.component';
import { StudentTransportCardComponent } from '../../components/student-transport-card/student-transport-card.component';
import { StudentPhotoDialogComponent } from '../../components/student-photo-dialog/student-photo-dialog.component';
import { formatDate } from '../../../admissions/models/admission.model';
import { GuardianRow, StudentLoginCreated, StudentPhoto, StudentProfile } from '../../models/student.model';
import { StudentService } from '../../services/student.service';

const GUARDIAN_COLUMNS: TableColumn<GuardianRow>[] = [
  { key: 'fullName', label: 'Name' },
  { key: 'relationship', label: 'Relationship' },
  { key: 'mobileNumber', label: 'Mobile' },
  { key: 'email', label: 'Email' },
  { key: 'primaryLabel', label: 'Primary', type: 'badge' },
  { key: 'emergencyLabel', label: 'Emergency Contact', type: 'badge' },
  { key: 'pickupLabel', label: 'Can Pickup', type: 'badge' },
];

const titleCase = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/** Read-only student profile (only the photo can be changed here; other student edits aren't built on the backend yet). */
@Component({
  selector: 'app-student-profile',
  imports: [SectionHistoryComponent, ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, ParentAccountCardComponent, ResetPasswordDialogComponent, SecureImageComponent, StudentFeesTabComponent, StudentLoginDialogComponent, StudentPhotoDialogComponent, StudentTransportCardComponent, TableComponent, StudentDocumentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './student-profile.component.scss',
  templateUrl: './student-profile.component.html',
})
export class StudentProfileComponent implements OnInit {
  private readonly students = inject(StudentService);
  private readonly features = inject(FeatureService);
  protected readonly open = injectOpen();

  /** "Class – Section" of a sibling, or a note when they are not enrolled. */
  protected place(b: { className?: string | null; sectionName?: string | null }): string {
    return [b.className, b.sectionName].filter((p) => !!p).join(' – ') || 'Not enrolled';
  }
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  /** Bound from the :studentId route param (withComponentInputBinding). */
  readonly studentId = input.required<string>();
  /**
   * Restricted (read-only) mode, set by the /my-students/:studentId route data (a Teacher looking at a student of their own class): loads from the narrow
   * my-class endpoint and shows the Profile only, with no photo change, no login, no Aadhaar and no Fees tab.
   */
  readonly restricted = input(false);

  protected readonly student = signal<StudentProfile | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly guardianColumns = GUARDIAN_COLUMNS;
  protected readonly fmt = formatDate;

  /** The list's filter, carried in the URL so "Back to Students" returns to the same class and section. */
  private readonly filterParams = computed(() => {
    const q = this.route.snapshot.queryParamMap;
    const params: Record<string, string> = {};
    for (const k of ['academicYearId', 'classId', 'sectionId', 'feeStatus']) {
      const v = q.get(k);
      if (v) params[k] = v;
    }
    return params;
  });

  protected readonly breadcrumbs = computed(() => [
    this.restricted() ? { label: 'My Students', link: '/my-students' } : { label: 'Students', link: '/students' },
    { label: this.student()?.fullName ?? 'Student' },
  ]);

  protected readonly guardianRows = computed<GuardianRow[]>(() =>
    (this.student()?.guardians ?? []).map((g) => ({
      guardianId: g.guardianId,
      fullName: g.fullName,
      relationship: titleCase(g.relationship),
      mobileNumber: g.mobileNumber,
      email: g.email ?? '—',
      primaryLabel: g.isPrimary ? 'Yes' : 'No',
      emergencyLabel: g.isEmergencyContact ? 'Yes' : 'No',
      pickupLabel: g.canPickupStudent ? 'Yes' : 'No',
    })),
  );

  protected readonly hasEnrollment = computed(() => !!this.student()?.enrollmentId);

  /** The student's years, newest first: a tab per year. Fewer than two years need no tabs. */
  protected readonly years = computed(() => this.student()?.enrollments ?? []);
  private readonly pickedEnrollmentId = signal<number | null>(null);
  /** The year shown: the one the user picked, else the current one, else the newest. */
  protected readonly shownYear = computed(() => {
    const list = this.years();
    return list.find((e) => e.enrollmentId === this.pickedEnrollmentId()) ?? list.find((e) => e.isCurrentYear) ?? list[0] ?? null;
  });
  protected pickYear(enrollmentId: number): void {
    this.pickedEnrollmentId.set(enrollmentId);
  }

  protected readonly photoUrl = computed(() => this.student()?.profilePhotoUrl ?? null);
  protected readonly initials = computed(() => initialsOf(this.student()?.fullName));
  protected readonly photoDialogOpen = signal(false);

  /** "Download ID Card" is running. */
  protected readonly cardBusy = signal(false);

  /** The student ID card (front + back) as a PDF. School Admin only; the server refuses anyone else and explains why a card cannot be issued (inactive, not enrolled). */
  protected downloadIdCard(): void {
    const s = this.student();
    if (!s || this.cardBusy()) return;
    this.cardBusy.set(true);
    this.students
      .downloadIdCard(s.studentId)
      .pipe(finalize(() => this.cardBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          saveBlob(blob, `IDCard_${s.admissionNumber}.pdf`);
          this.toast.success('ID card downloaded.');
        },
        error: (e: Error) => this.toast.error(e.message),
      });
  }

  /** Profile (default) or Fees. The Fees tab is created only when first opened, so it loads on demand. */
  /**
   * The Profile tab has edit actions (photo, creating / resetting the student's login) and personal details: School Admin only.
   * An Accountant, who is here to collect and void payments, gets the student summary and the Fees tab only.
   */
  protected readonly isSchoolAdmin = computed(() => this.auth.currentUserRoles().some((r) => r.trim().toLowerCase() === ROLES.SCHOOL_ADMIN.toLowerCase()));
  /** The Profile tab is shown to a School Admin and, read-only, in restricted mode; everyone else (an Accountant) gets the Fees tab only. */
  /** The section-change history is for the School Admin and the Principal only (a Teacher's restricted view never shows it). */
  protected readonly canSeeSectionHistory = computed(() => !this.features.isLocked(FEATURES.SECTION_CHANGE) && !this.restricted() && this.auth.currentUserRoles().some((r) => [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL].some((x) => r.trim().toLowerCase() === x.toLowerCase())));
  protected readonly showProfile = computed(() => this.restricted() || this.isSchoolAdmin());
  /** Fees are never part of the restricted view. */
  protected readonly showFees = computed(() => !this.restricted());
  /**
   * Derived, not initialised once: the route binds `restricted` AFTER construction, so a field initialiser would still see false and open the Fees tab
   * (and call the fee endpoints) for a Teacher. The tab the user picked wins; otherwise Profile when it exists, else Fees. The Fees tab is created only when first
   * opened, so it loads on demand.
   */
  private readonly pickedTab = signal<'profile' | 'fees' | null>(null);
  private readonly feesVisited = signal(false);
  protected readonly tab = computed<'profile' | 'fees'>(() => {
    const picked = this.pickedTab();
    if (picked && (picked === 'profile' ? this.showProfile() : this.showFees())) return picked;
    return this.showProfile() ? 'profile' : 'fees';
  });
  protected readonly feesOpened = computed(() => this.showFees() && (this.feesVisited() || !this.showProfile()));

  protected selectTab(tab: 'profile' | 'fees'): void {
    this.pickedTab.set(tab);
    if (tab === 'fees') this.feesVisited.set(true);
  }

  protected readonly loginDialogOpen = signal(false);
  /** The primary guardian, whose parent account the School Admin can look at. */
  protected readonly primaryGuardianId = computed(() => this.student()?.guardians?.find((g) => g.isPrimary)?.guardianId ?? null);
  protected readonly resetDialogOpen = signal(false);

  /** The user has seen the credentials: close the dialog and show the Login ID on the profile. */
  protected onLoginCreated(login: StudentLoginCreated): void {
    this.student.update((s) => (s ? { ...s, loginId: login.orgUserId } : s));
    this.loginDialogOpen.set(false);
  }

  protected onPhotoSaved(photo: StudentPhoto): void {
    this.student.update((s) => (s ? { ...s, profilePhotoUrl: photo.profilePhotoUrl } : s));
    this.photoDialogOpen.set(false);
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    // The route param IS the student id (a string like DPS001ST001): never convert it to a number
    const id = this.studentId().trim();
    if (!id) {
      this.loadFailed.set(true);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    (this.restricted() ? this.students.getMyClassStudent(id) : this.students.getProfile(id))
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.student.set(s),
        error: () => this.loadFailed.set(true), // already toasted by the interceptor
      });
  }

  /** Where "back" goes: the student list for a School Admin; the class report they came from for anyone else. */
  protected readonly backLabel = computed(() => (this.restricted() ? 'Back to My Students' : this.isSchoolAdmin() ? 'Back to Students' : this.open('FEES') ? 'Back to Class Report' : 'Back to Dashboard'));

  protected back(): void {
    if (this.restricted()) {
      void this.router.navigate(['/my-students']);
      return;
    }
    if (!this.isSchoolAdmin() && !this.open('FEES')) {
      void this.router.navigate(['/dashboard']); // the class report is closed with Fees
      return;
    }
    void this.router.navigate([this.isSchoolAdmin() ? '/students' : '/fee-reports/class'], { queryParams: this.filterParams() });
  }
}
