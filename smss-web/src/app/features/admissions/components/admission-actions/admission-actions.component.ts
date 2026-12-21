import { accountSummary } from '../../../parent-account/models/parent-account.model';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, catchError, finalize, map, of, switchMap } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, IconComponent, ModalComponent, SelectComponent, SelectOption, TextareaComponent, InputComponent } from '../../../../shared/components';
import { FeeConcession } from '../../../fee-setup/models/fee-concession.model';
import { concessionNameWithValue } from '../../../fee-setup/models/fee-concession.model';
import { FeeConcessionService } from '../../../fee-setup/services/fee-concession.service';
import { SectionService } from '../../../school-setup/services/section.service';
import { LogoChange, LogoUploadComponent } from '../../../schools/components/logo-upload/logo-upload.component';
import { FeeConfigurationComponent } from '../../../students/components/fee-charges/fee-charges.component';
import { FeeItemSelection } from '../../../students/models/student-billing.model';
import { StudentService } from '../../../students/services/student.service';
import { ACTIONS_BY_STATUS, Admission, AdmissionAction, AdmissionDetail, Sibling } from '../../models/admission.model';
import { AdmissionService } from '../../services/admission.service';

interface ActionView {
  action: AdmissionAction;
  label: string;
  icon: 'x' | 'circle-check' | 'user';
  variant: 'primary' | 'secondary' | 'danger-ghost';
}

const ACTION_VIEWS: Record<AdmissionAction, ActionView> = {
  reject: { action: 'reject', label: 'Reject', icon: 'x', variant: 'danger-ghost' },
  cancel: { action: 'cancel', label: 'Withdraw', icon: 'x', variant: 'danger-ghost' },
  confirm: { action: 'confirm', label: 'Confirm application', icon: 'circle-check', variant: 'primary' },
};

/**
 * The workflow buttons valid for one application's current status, plus the dialogs they need.
 * Used by the list rows and the detail page, so the rules live in one place (ACTIONS_BY_STATUS).
 */
@Component({
  selector: 'app-admission-actions',
  imports: [ReactiveFormsModule, ButtonComponent, FeeConfigurationComponent, IconComponent, InputComponent, LogoUploadComponent, ModalComponent, SelectComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './admission-actions.component.scss',
  templateUrl: './admission-actions.component.html',
})
export class AdmissionActionsComponent {
  private readonly service = inject(AdmissionService);
  private readonly sections = inject(SectionService);
  private readonly studentApi = inject(StudentService);
  private readonly toast = inject(ToastService);
  private readonly concessionApi = inject(FeeConcessionService);

  readonly admission = input.required<Admission>();
  /** Emits the updated application after any successful action. */
  readonly changed = output<AdmissionDetail>();

  /** School Admin, Principal and Admission Staff may all confirm, reject and withdraw an added application (the API refuses every other role). */
  protected readonly views = computed(() => (ACTIONS_BY_STATUS[this.admission().statusName] ?? []).map((a) => ACTION_VIEWS[a]));

  protected readonly busy = signal(false);
  /** Which dialog is open (reject / cancel / confirm). */
  protected readonly dialog = signal<AdmissionAction | null>(null);
  protected readonly remarks = new FormControl('', { nonNullable: true });
  protected readonly remarksError = signal<string | undefined>(undefined);

  // confirm-admission dialog
  protected readonly sectionControl = new FormControl('', { nonNullable: true });
  protected readonly rollNumber = new FormControl('', { nonNullable: true });
  protected readonly sectionOptions = signal<SelectOption[]>([]);
  protected readonly sectionsLoading = signal(false);
  protected readonly sectionError = signal<string | undefined>(undefined);
  /** Optional photo, uploaded right after the admission is confirmed (the student exists only then). */
  private photo: File | null = null;
  /** Frequency choices from the Fee Configuration section of the confirm dialog. */
  private feeSelections: FeeItemSelection[] = [];
  /** Brothers / sisters already in the school (same parent), shown in the confirm dialog. */
  protected readonly siblings = signal<Sibling[]>([]);
  /** The school's active concessions, offered on the Fee Configuration step. */
  protected readonly concessions = signal<FeeConcession[]>([]);
  /** Ticked concessions (ids). */
  protected readonly chosenConcessions = signal<ReadonlySet<number>>(new Set());
  protected readonly concessionLabel = (c: FeeConcession): string => concessionNameWithValue(c.concessionName, c.concessionType, c.value) + (c.applicableFeeTypeName ? ` · ${c.applicableFeeTypeName}` : ' · all fee heads');

  protected place(s: Sibling): string {
    return [s.className, s.sectionName].filter((p) => !!p).join(' – ') || s.studentId;
  }

  protected toggleConcession(id: number, on: boolean): void {
    this.chosenConcessions.update((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  }

  /** Confirming admits the student today, so fees are owed from this month. */
  protected readonly today = new Date().toLocaleDateString('en-CA');   // yyyy-MM-dd in the browser's own time zone

  protected onFeeSelections(selections: FeeItemSelection[]): void {
    this.feeSelections = selections;
  }

  protected readonly dialogTitle = computed(() => {
    switch (this.dialog()) {
      case 'reject': return 'Reject application';
      case 'cancel': return 'Withdraw application';
      case 'confirm': return 'Confirm application';
      default: return '';
    }
  });

  protected run(action: AdmissionAction): void {
    if (this.busy()) return;
    this.remarks.reset('');
    this.remarksError.set(undefined);
    this.sectionError.set(undefined);
    if (action === 'confirm') this.openConfirm();
    this.dialog.set(action);
  }

  /** Sections of the class applied for that are offered in the application's year (active only), loaded when the dialog opens. */
  private openConfirm(): void {
    this.sectionControl.reset('');
    this.rollNumber.reset('');
    this.photo = null;
    this.feeSelections = [];
    this.siblings.set([]);
    this.concessions.set([]);
    this.chosenConcessions.set(new Set());
    // best effort: a failed lookup only means no sibling notice / no concession list (the admission itself is unaffected)
    this.service.getById(this.admission().admissionId).pipe(catchError(() => of(null))).subscribe((d) => {
      const found = d?.siblings ?? [];
      this.siblings.set(found);
      this.concessionApi.list().pipe(catchError(() => of([] as FeeConcession[]))).subscribe((list) => {
        const active = list.filter((c) => c.isActive);
        this.concessions.set(active);
        // a sibling at the school: the concession that looks like the sibling discount starts ticked (the admin can untick it)
        if (found.length > 0) {
          const sib = active.find((c) => /sibling/i.test(c.concessionCode) || /sibling/i.test(c.concessionName));
          if (sib) this.chosenConcessions.set(new Set([sib.concessionId]));
        }
      });
    });
    this.sectionOptions.set([]);
    this.sectionsLoading.set(true);
    const classId = this.admission().appliedClassId;
    this.sections
      .list(this.admission().academicYearId)
      .pipe(
        catchError(() => of([])), // already toasted by the interceptor
        finalize(() => this.sectionsLoading.set(false)),
      )
      .subscribe((list) =>
        this.sectionOptions.set(
          list.filter((s) => s.classId === classId && s.statusName === 'Active').map((s) => ({ label: `${s.className} – ${s.sectionName}`, value: String(s.sectionId) })),
        ),
      );
  }

  protected onPhotoChanged(change: LogoChange): void {
    this.photo = change.file;
  }

  protected closeDialog(): void {
    if (!this.busy()) this.dialog.set(null);
  }

  protected submitDialog(): void {
    const action = this.dialog();
    const a = this.admission();
    if (!action || this.busy()) return;

    const text = this.remarks.value.trim();
    if (action === 'confirm') {
      if (!this.sectionControl.value) {
        this.sectionError.set('Select a section');
        return;
      }
      const photo = this.photo;
      this.send(
        this.service.confirmAdmission(a.admissionId, { classSectionId: Number(this.sectionControl.value), rollNumber: this.rollNumber.value.trim() || null, feeItems: this.feeSelections.length ? this.feeSelections : null, concessionIds: this.chosenConcessions().size ? [...this.chosenConcessions()] : null }).pipe(
          // the admission is confirmed first; the photo is a best-effort follow-up that must never undo or fail that
          switchMap((updated) =>
            photo && updated.studentId
              ? this.studentApi.uploadPhoto(updated.studentId, photo).pipe(
                  map(() => updated),
                  catchError((e) => {
                    const err = e as { error?: { message?: string }; message?: string };
                    this.toast.warning(
                      `${err?.error?.message ?? err?.message ?? 'The photo could not be uploaded.'} You can add it later from the student's profile.`,
                      'Application confirmed, but the photo was not uploaded',
                    );
                    return of(updated);
                  }),
                )
              : of(updated),
          ),
        ),
        'Application confirmed. The student has been created.',
      );
    } else if (action === 'reject') {
      if (!text) {
        this.remarksError.set('A reason is required to reject an application');
        return;
      }
      this.send(this.service.reject(a.admissionId, text), 'Application rejected.');

    } else if (action === 'cancel') {
      this.send(this.service.cancel(a.admissionId, text || null), 'Application withdrawn.');
    }
  }

  private send(request$: Observable<AdmissionDetail>, successMessage: string): void {
    this.busy.set(true);
    request$.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (updated) => {
        this.dialog.set(null);
        this.toast.success(successMessage);
        for (const w of updated.warnings ?? []) this.toast.warning(w, 'Fee structure not assigned');
        if (updated.parentAccount) {   // what happened to the parent account (never a link or password); a problem is shown with where to resend
          const s = accountSummary(updated.parentAccount);
          if (s.kind === 'success') this.toast.success(s.text); else this.toast.warning(s.text, 'Parent account');
        }
        this.changed.emit(updated);
      },
      // The server's refusal (e.g. the status changed meanwhile) is already toasted by the interceptor
      error: () => undefined,
    });
  }
}
