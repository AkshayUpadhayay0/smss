import { ViewingYearBannerComponent } from '../../../../shared/components/viewing-year-banner/viewing-year-banner.component';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Observable, catchError, distinctUntilChanged, finalize, map, of, switchMap } from 'rxjs';
import { ROLES } from '../../../../core/config/route-roles';
import { AuthService } from '../../../../core/services/auth.service';
import { MasterDataService } from '../../../../core/services/master-data.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Breadcrumb, ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption, TextareaComponent } from '../../../../shared/components';
import { GUARDIAN_RELATIONSHIPS } from '../../../admissions/models/admission.model';
import { BackdatingSummary, FeeConfigurationComponent } from '../../../students/components/fee-charges/fee-charges.component';
import { FeeItemSelection } from '../../../students/models/student-billing.model';
import { StudentService } from '../../../students/services/student.service';
import { LogoChange, LogoUploadComponent } from '../../../schools/components/logo-upload/logo-upload.component';
import { AcademicYearService } from '../../../school-setup/services/academic-year.service';
import { SectionService } from '../../../school-setup/services/section.service';
import { GuardianFieldsComponent } from '../../../guardians/components/guardian-fields/guardian-fields.component';
import { GuardianPicks, picksToRequest } from '../../../guardians/models/guardian.model';
import { whatsAppValidator } from '../../../../core/utils/whatsapp';
import { firstErrorMessage, mobileValidator, pattern, requiredTrimmed } from '../../../schools/utils/school-validators';
import { DirectStudentEntryRequest, StudentOnboardingResult, StudentOnboardingService } from '../../services/student-onboarding.service';

/** The school's own Admission Type used for these students (must match the API's StudentOnboardingService). */
const EXISTING_STUDENT_CODE = 'EXISTING_STUDENT';
const AADHAAR_RE = /^[0-9]{12}$/;

const today = () => new Date().toISOString().slice(0, 10);
const str = (v: string): string | null => (v.trim() === '' ? null : v.trim());
const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));

function notFuture(c: AbstractControl): ValidationErrors | null {
  const v = String(c.value ?? '');
  return v && v > today() ? { custom: 'Admission date cannot be in the future' } : null;
}

function pastDate(c: AbstractControl): ValidationErrors | null {
  const v = String(c.value ?? '');
  return v && v >= today() ? { custom: 'Date of birth must be in the past' } : null;
}

/** Direct entry of a student the school already has: no application, review or approval stage. */
@Component({
  selector: 'app-existing-student-form',
  imports: [ViewingYearBannerComponent, ReactiveFormsModule, ButtonComponent, CardComponent, FeeConfigurationComponent, IconComponent, InputComponent, LogoUploadComponent, PageHeaderComponent, SelectComponent, TextareaComponent, GuardianFieldsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './existing-student-form.component.scss',
  templateUrl: './existing-student-form.component.html',
})
export class ExistingStudentFormComponent implements OnInit {
  private readonly onboarding = inject(StudentOnboardingService);
  private readonly studentApi = inject(StudentService);
  private readonly auth = inject(AuthService);
  private readonly master = inject(MasterDataService);
  private readonly years = inject(AcademicYearService);
  private readonly sections = inject(SectionService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly breadcrumbs: Breadcrumb[] = [{ label: 'Add Existing Student' }];
  protected readonly relationshipOptions: SelectOption[] = GUARDIAN_RELATIONSHIPS.map((r) => ({ label: r.label, value: r.value }));
  protected readonly maxDate = today();

  protected readonly form = new FormGroup({
    // Admission record
    admissionNumber: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(50)] }),
    admissionDate: new FormControl('', { nonNullable: true, validators: [Validators.required, notFuture] }),
    // Academic placement
    academicYearId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    classSectionId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    rollNumber: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    // Fees
    chargeFrom: new FormControl(today(), { nonNullable: true, validators: [Validators.required] }),
    backdatingReason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    // Student
    firstName: new FormControl('', { nonNullable: true, validators: [requiredTrimmed, Validators.maxLength(100)] }),
    middleName: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    lastName: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),   // optional: only the first name is mandatory
    dateOfBirth: new FormControl('', { nonNullable: true, validators: [Validators.required, pastDate] }),
    genderId: new FormControl('', { nonNullable: true }),
    bloodGroupId: new FormControl('', { nonNullable: true }),
    studentCategoryId: new FormControl('', { nonNullable: true }),
    aadharNumber: new FormControl('', { nonNullable: true, validators: [pattern(AADHAAR_RE, 'Aadhaar number must be exactly 12 digits')] }),
    // Contact
    email: new FormControl('', { nonNullable: true, validators: [Validators.email, Validators.maxLength(150)] }),
    mobileNumber: new FormControl('', { nonNullable: true, validators: [mobileValidator] }),
    // Guardian
    guardianName: new FormControl('', { nonNullable: true, validators: [requiredTrimmed, Validators.maxLength(150)] }),
    guardianRelationship: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    guardianMobileNumber: new FormControl('', { nonNullable: true, validators: [requiredTrimmed, mobileValidator] }),
    // the primary guardian's WhatsApp number (or the tick) and email are mandatory
    guardianWhatsAppNumber: new FormControl('', { nonNullable: true, validators: [whatsAppValidator] }),
    guardianWhatsAppSameAsMobile: new FormControl(false, { nonNullable: true }),
    guardianEmail: new FormControl('', { nonNullable: true, validators: [requiredTrimmed, Validators.email, Validators.maxLength(150)] }),
    guardianConsent: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
  });

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly created = signal<StudentOnboardingResult | null>(null);
  /** Saving a student photo is a School Admin power on the API (Admission Staff may add the student but not the photo), so the picker is offered to the School Admin only: no box that can only fail. */
  protected readonly canUploadPhoto = computed(() => this.auth.currentUserRoles().some((r) => r.trim().toLowerCase() === ROLES.SCHOOL_ADMIN.toLowerCase()));

  /** Optional photo, uploaded right after the student is created. */
  private photo: File | null = null;
  /** Bumped after each save so the picker is re-created (clears its pending file). */
  protected readonly photoVersion = signal(0);

  // ── Lookup options ──────────────────────────────────────────────────
  protected readonly genderOptions = toSignal(this.safe(this.master.getGenderOptions()), { initialValue: [] });
  protected readonly bloodGroupOptions = toSignal(this.safe(this.master.getBloodGroupOptions()), { initialValue: [] });
  protected readonly studentCategoryOptions = toSignal(this.safe(this.master.getStudentCategoryOptions()), { initialValue: [] });
  protected readonly yearOptions = signal<SelectOption[]>([]);
  protected readonly sectionOptions = signal<SelectOption[]>([]);
  /** The chosen year's name once its sections are loaded (for the "nothing offered" hint). */
  protected readonly sectionsYear = signal<string | null>(null);

  // ── Fee configuration (needs the academic year and the class of the chosen section) ──
  private readonly sectionClass = signal<Record<string, number>>({});
  protected readonly feeYearId = signal<number | null>(null);
  protected readonly feeClassId = signal<number | null>(null);
  protected readonly feeStartDate = signal<string | null>(today());
  /** What the chosen "Charge fees from" date would back-date (count and amount), reported by the Fee Configuration section. */
  protected readonly backdating = signal<BackdatingSummary | null>(null);
  /** The installment plan choices from the Fee Configuration section; sent with the request. */
  private feeSelections: FeeItemSelection[] = [];

  protected onBackdating(summary: BackdatingSummary): void {
    this.backdating.set(summary);
  }

  protected onFeeSelections(selections: FeeItemSelection[]): void {
    this.feeSelections = selections;
  }

  private syncFeePlacement(): void {
    const year = this.form.controls.academicYearId.value;
    const section = this.form.controls.classSectionId.value;
    this.feeYearId.set(year ? Number(year) : null);
    this.feeStartDate.set(this.form.controls.chargeFrom.value || null);
    this.feeClassId.set(section ? (this.sectionClass()[section] ?? null) : null);
  }

  /** null = still checking; false = the school has no active "Existing Student" admission type yet. */
  /** Shown, never editable: every student added here is an Existing Student (the server sets it by code and ignores anything else). */
  protected readonly admissionTypeShown = new FormControl({ value: 'Existing Student', disabled: true }, { nonNullable: true });
  protected readonly typeReady = signal<boolean | null>(null);
  protected readonly typeMissing = computed(() => this.typeReady() === false);
  /** Set when the server itself reports the missing type (e.g. it was deactivated after this page loaded). */
  protected readonly serverSaysTypeMissing = signal(false);
  protected readonly showTypeBanner = computed(() => this.typeMissing() || this.serverSaysTypeMissing());

  ngOnInit(): void {
    // The fee heads depend on the class (via the section) and the academic year
    this.form.controls.academicYearId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.syncFeePlacement());
    this.form.controls.classSectionId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.syncFeePlacement());
    this.form.controls.chargeFrom.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.syncFeePlacement());
    this.loadSectionsOfChosenYear();
    this.loadSchoolOptions();
  }

  /** Only the sections OFFERED in the chosen year: the server refuses any other, so they are never offered here. */
  private loadSectionsOfChosenYear(): void {
    const year = this.form.controls.academicYearId;
    year.valueChanges
      .pipe(
        distinctUntilChanged(),
        switchMap((id) => {
          this.sectionsYear.set(null);
          this.sectionOptions.set([]);
          return id ? this.sections.list(Number(id)).pipe(map((list) => ({ id, list })), catchError(() => of(null))) : of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((loaded) => {
        if (!loaded) return;
        // The API returns sections ordered by class, then name
        const active = loaded.list.filter((s) => s.statusName === 'Active');
        this.sectionClass.set(Object.fromEntries(active.map((s) => [String(s.sectionId), s.classId])));
        this.sectionOptions.set(active.map((s) => ({ label: `${s.className} – ${s.sectionName}`, value: String(s.sectionId) })));
        const chosen = this.form.controls.classSectionId;
        if (chosen.value && !active.some((s) => String(s.sectionId) === chosen.value)) chosen.setValue('');
        this.sectionsYear.set(this.yearOptions().find((y) => y.value === loaded.id)?.label.replace(' (current)', '') ?? 'this year');
        this.syncFeePlacement();
      });
  }

  private loadSchoolOptions(): void {
    const active = <T extends { statusName?: string | null }>(l: T[]) => l.filter((x) => x.statusName === 'Active');

    this.years.list().pipe(catchError(() => of([])), takeUntilDestroyed(this.destroyRef)).subscribe((list) => {
      this.yearOptions.set(active(list).map((y) => ({ label: y.isCurrent ? `${y.yearName} (current)` : y.yearName, value: String(y.academicYearId) })));
      const current = active(list).find((y) => y.isCurrent);
      if (current && !this.form.controls.academicYearId.value) this.form.controls.academicYearId.setValue(String(current.academicYearId));
      this.syncFeePlacement();
    });

    // Admission types are a global master now; the school endpoint returns the ACTIVE ones only.
    this.master.getAdmissionTypes().pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef)).subscribe((list) => {
      if (list === null) return; // couldn't check: let the server decide on submit
      const type = list.find((t) => t.typeCode === EXISTING_STUDENT_CODE);
      this.typeReady.set(!!type);
      if (type) this.admissionTypeShown.setValue(type.typeName);
    });
  }

  // ── Template helpers ────────────────────────────────────────────────
  protected err(name: keyof typeof this.form.controls): string | undefined {
    const control = this.form.controls[name];
    const custom = control.errors?.['custom'] as string | undefined;
    if (custom && (control.touched || this.submitted())) return custom;
    return firstErrorMessage(control, this.submitted());
  }

  protected onPhotoChanged(change: LogoChange): void {
    this.photo = change.file;
  }

  protected addAnother(): void {
    const keepYear = this.form.controls.academicYearId.value;
    const keepSection = this.form.controls.classSectionId.value;
    const keepDate = this.form.controls.admissionDate.value;
    this.form.reset();
    // a school usually enters a whole class in a row: keep the placement and date they just used
    this.form.patchValue({ academicYearId: keepYear, classSectionId: keepSection, admissionDate: keepDate });
    this.submitted.set(false);
    this.created.set(null);
    this.photo = null;
    this.photoVersion.update((v) => v + 1);
    window.scrollTo({ top: 0 });
  }

  /** The sibling's parents picked for this student (null = the primary guardian is typed in). */
  protected readonly picks = signal<GuardianPicks | null>(null);
  protected readonly initialPicks = signal<GuardianPicks | null>(null);
  protected readonly errorOf = (name: string): string | undefined => this.err(name as never);

  // ── Submit ──────────────────────────────────────────────────────────
  protected submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.toast.error('Please fix the highlighted fields.');
      requestAnimationFrame(() => this.host.nativeElement.querySelector('.control.invalid')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }

    const v = this.form.getRawValue();
    const back = this.backdating();
    const backdated = !!back?.isBackdated;
    if (backdated && !back.allowed) {
      this.toast.error(back.message ?? 'Fees cannot be charged from that date.');
      return;
    }
    if (backdated && !v.backdatingReason.trim()) {
      this.form.controls.backdatingReason.markAsTouched();
      this.toast.error('Give a reason for charging fees from an earlier date.');
      return;
    }
    if (backdated) {
      void this.confirmDialog
        .confirm({
          title: 'Charge fees from an earlier date?',
          message: `This creates ${back.count} due(s) worth ${back.amount.toLocaleString('en-IN', { style: 'currency', currency: 'INR' })} that are already past. They are recorded as back-dated and logged with your reason.`,
          confirmText: 'Charge earlier dues',
          variant: 'danger',
        })
        .then((ok) => {
          if (ok) this.save(true);
        });
      return;
    }
    this.save(false);
  }

  private save(backdated: boolean): void {
    const v = this.form.getRawValue();
    const payload: DirectStudentEntryRequest = {
      admissionNumber: str(v.admissionNumber),
      admissionDate: v.admissionDate,
      academicYearId: Number(v.academicYearId),
      classSectionId: Number(v.classSectionId),
      rollNumber: str(v.rollNumber),
      firstName: v.firstName.trim(),
      middleName: str(v.middleName),
      lastName: str(v.lastName),
      dateOfBirth: v.dateOfBirth,
      genderId: num(v.genderId),
      bloodGroupId: num(v.bloodGroupId),
      studentCategoryId: num(v.studentCategoryId),
      aadharNumber: str(v.aadharNumber),
      email: str(v.email),
      mobileNumber: str(v.mobileNumber),
      guardianName: v.guardianName.trim(),
      guardianRelationship: v.guardianRelationship,
      guardianMobileNumber: v.guardianMobileNumber.trim(),
      guardianEmail: str(v.guardianEmail),
      guardianWhatsAppNumber: v.guardianWhatsAppSameAsMobile ? null : str(v.guardianWhatsAppNumber),
      guardianWhatsAppSameAsMobile: v.guardianWhatsAppSameAsMobile,
      guardianConsent: v.guardianConsent,
      ...picksToRequest(this.picks()),
      feeItems: this.feeSelections.length ? this.feeSelections : null,
      chargeFrom: v.chargeFrom || null,
      confirmBackdating: backdated,
      backdatingReason: backdated ? v.backdatingReason.trim() : null,
    };

    this.saving.set(true);
    const photo = this.photo;
    this.onboarding
      .createExistingStudent(payload)
      .pipe(
        // the student is saved first; the photo is a best-effort follow-up that must never undo or fail that
        switchMap((result) =>
          photo
            ? this.studentApi.uploadPhoto(result.studentId, photo).pipe(
                map(() => ({ result, photoError: null as string | null })),
                catchError((e) => of({ result, photoError: this.messageOf(e) })),
              )
            : of({ result, photoError: null as string | null }),
        ),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ result, photoError }) => {
          this.created.set(result);
          this.toast.success(`${result.fullName} added with admission number ${result.admissionNumber}.`);
          for (const w of result.warnings ?? []) this.toast.warning(w, 'Fee structure not assigned');
          if (photoError) this.toast.warning(`${photoError} You can add the photo later from the student's profile.`, 'Student added, but the photo was not uploaded');
          window.scrollTo({ top: 0 });
        },
        error: (e) => {
          const message = this.messageOf(e);
          // The API's "add an 'Existing Student' admission type" refusal gets a one-click way to fix it
          if (/existing student/i.test(message) && /admission type/i.test(message)) this.serverSaysTypeMissing.set(true);
          this.toast.error(message);
        },
      });
  }

  private messageOf(e: unknown): string {
    const err = e as { error?: { message?: string }; message?: string };
    return err?.error?.message ?? err?.message ?? 'Something went wrong. Please try again.';
  }

  /** A failed lookup shouldn't break the form: the field just stays empty (the interceptor already toasted). */
  private safe<T>(source: Observable<T[]>): Observable<T[]> {
    return source.pipe(catchError(() => of([] as T[])));
  }
}
