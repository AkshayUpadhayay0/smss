import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, IconComponent, InputComponent, ModalComponent, TextareaComponent } from '../../../../shared/components';
import { SchoolDeletionPreview } from '../../models/school.model';
import { SchoolService } from '../../services/school.service';

const GENERIC_ERROR = 'Sorry, that did not work. Please try again in a little while.';

/**
 * PERMANENT deletion of an Inactive school (Super Admin). The dialog first shows what would go (or why the server refuses), then asks for the school code,
 * the Super Admin's password and a reason. The server checks all three again; nothing here is the real guard.
 */
@Component({
  selector: 'app-delete-school-dialog',
  imports: [ReactiveFormsModule, ModalComponent, ButtonComponent, IconComponent, InputComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './delete-school-dialog.component.scss',
  template: `
    <app-modal title="Delete school permanently?" [dismissible]="!deleting()" (closed)="closed.emit()">
      @if (loading()) {
        <p class="state" role="status"><app-icon name="loader-circle" [size]="18" /> Loading…</p>
      } @else if (preview(); as p) {
        @if (p.canDelete) {
          <div class="warning" role="alert">
            <app-icon name="triangle-alert" [size]="18" />
            <span><strong>This cannot be undone.</strong> {{ schoolName() }} and everything it has in SMSS will be deleted, including every login and uploaded file.</span>
          </div>
          <dl class="counts">
            <div><dt>Students</dt><dd>{{ p.students }}</dd></div>
            <div><dt>Employees</dt><dd>{{ p.employees }}</dd></div>
            <div><dt>Logins</dt><dd>{{ p.logins }}</dd></div>
            <div><dt>Fee payments</dt><dd>{{ p.feePayments }}</dd></div>
            <div><dt>All records</dt><dd>{{ p.totalRows }}</dd></div>
          </dl>
          <form [formGroup]="form" (ngSubmit)="submit()">
            <app-input [label]="'Type the school code ' + p.schoolCode + ' to confirm'" [required]="true" formControlName="schoolCode" />
            <app-input label="Your password" type="password" [required]="true" formControlName="password" />
            <app-textarea label="Reason" [required]="true" [rows]="2" [maxLength]="500" helpText="Kept in the deletion log with your name and the time (at least 5 characters)." formControlName="reason" />
          </form>
        } @else {
          @for (b of p.blockers; track b) {
            <p class="error" role="alert">{{ b }}</p>
          }
        }
      }

      @if (error(); as e) {
        <p class="error" role="alert">{{ e }}</p>
      }

      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="deleting()" (click)="closed.emit()">Cancel</app-button>
        @if (preview()?.canDelete) {
          <app-button variant="danger" data-action="confirm" [disabled]="!ready()" (click)="submit()">
            <app-icon name="trash-2" [size]="16" />{{ deleting() ? 'Deleting…' : 'Delete permanently' }}
          </app-button>
        }
      </ng-container>
    </app-modal>
  `,
})
export class DeleteSchoolDialogComponent implements OnInit {
  private readonly schools = inject(SchoolService);
  private readonly toast = inject(ToastService);

  readonly schoolId = input.required<string>();
  readonly schoolName = input<string>('');

  /** The school is gone: the id to drop from the list. */
  readonly deleted = output<string>();
  readonly closed = output<void>();

  protected readonly loading = signal(true);
  protected readonly deleting = signal(false);
  protected readonly preview = signal<SchoolDeletionPreview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    schoolCode: new FormControl('', { nonNullable: true, validators: Validators.required }),
    password: new FormControl('', { nonNullable: true, validators: Validators.required }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(500)] }),
  });

  /** The button stays disabled until the code typed matches and the other two fields are filled. */
  protected ready(): boolean {
    const v = this.form.getRawValue();
    const code = this.preview()?.schoolCode?.toLowerCase();
    return !this.deleting() && !!code && v.schoolCode.trim().toLowerCase() === code && v.password.length > 0 && v.reason.trim().length >= 5;
  }

  ngOnInit(): void {
    this.schools
      .getDeletionPreview(this.schoolId())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (p) => this.preview.set(p),
        error: (e: unknown) => this.error.set(this.messageOf(e)),
      });
  }

  protected submit(): void {
    if (!this.ready()) return;
    const v = this.form.getRawValue();
    this.deleting.set(true);
    this.error.set(null);
    this.schools
      .deleteSchool(this.schoolId(), { schoolCode: v.schoolCode.trim(), password: v.password, reason: v.reason.trim() })
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: (r) => {
          if (r.filesRemoved) this.toast.success(`${this.schoolName()} has been permanently deleted.`);
          else this.toast.error(`${this.schoolName()} has been deleted, but some of its files are still on the server.`);
          this.deleted.emit(this.schoolId());
        },
        error: (e: unknown) => {
          this.form.controls.password.reset();
          this.error.set(this.messageOf(e));
        },
      });
  }

  /** The API's refusals are written for this screen, so they are shown as they are; anything else gets the generic sentence. */
  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse && [400, 403, 404, 409, 429].includes(error.status)) {
      const m = (error.error as { message?: unknown } | null)?.message;
      if (typeof m === 'string' && m) return m;
    }
    return GENERIC_ERROR;
  }
}
