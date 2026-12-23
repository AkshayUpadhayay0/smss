import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, finalize, of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption, TableColumn, TableComponent } from '../../../../shared/components';
import { ResetPasswordDialogComponent } from '../../../password-reset/reset-password-dialog/reset-password-dialog.component';
import { Section } from '../../../school-setup/models/section.model';
import { SectionService } from '../../../school-setup/services/section.service';
import { LoginDirectoryService, StudentLoginRow, loginState, loginStateTone } from '../../services/login-directory.service';
import { StudentService } from '../../services/student.service';

interface Row extends StudentLoginRow {
  classText: string;
  loginIdText: string;
  state: string;
}

const COLUMNS: TableColumn<Row>[] = [
  { key: 'studentId', label: 'Student ID' },
  { key: 'studentName', label: 'Student name' },
  { key: 'classText', label: 'Class' },
  { key: 'loginIdText', label: 'Username' },
  { key: 'state', label: 'Password', type: 'badge', tone: loginStateTone },
];

/**
 * Student logins of the school. A student login has NO stored password: the primary guardian chooses it through a one-time link, so this screen shows the
 * state (no login / waiting for the password / active) and offers Create login, Send link again and Reset password. Nothing here ever shows a password.
 */
@Component({
  selector: 'app-student-logins',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, IconComponent, InputComponent, PageHeaderComponent, ResetPasswordDialogComponent, SelectComponent, TableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './student-logins.component.scss',
  templateUrl: './student-logins.component.html',
})
export class StudentLoginsComponent implements OnInit {
  private readonly directory = inject(LoginDirectoryService);
  private readonly students = inject(StudentService);
  private readonly sections = inject(SectionService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = COLUMNS;
  protected readonly breadcrumbs = [{ label: 'Students', route: '/students' }, { label: 'Student Login' }];
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly classControl = new FormControl('', { nonNullable: true });

  protected readonly rows = signal<Row[]>([]);
  private readonly allSections = signal<Section[]>([]);
  protected readonly classOptions = computed<SelectOption[]>(() => {
    const seen = new Map<number, string>();
    for (const s of this.allSections()) if (s.statusName === 'Active' || s.statusName == null) seen.set(s.classId, s.className);
    return [{ label: 'All classes', value: '' }, ...[...seen.entries()].map(([value, label]) => ({ value: String(value), label })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))];
  });
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busyId = signal<string | null>(null);
  /** Only a School Admin may reset a password (the API refuses everyone else); Admission Staff see the page without that button. */
  protected readonly canReset = inject(AuthService).isSchoolAdmin;
  protected readonly resetTarget = signal<Row | null>(null);
  protected readonly count = computed(() => this.rows().length);

  ngOnInit(): void {
    this.sections.list().pipe(catchError(() => of([] as Section[])), takeUntilDestroyed(this.destroyRef)).subscribe((l) => this.allSections.set(l ?? []));
    this.searchControl.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.classControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.directory
      .students(this.searchControl.value, this.classControl.value)
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.rows.set(list.map((r) => ({
          ...r,
          classText: [r.className, r.sectionName].filter(Boolean).join(' - ') || '—',
          loginIdText: r.loginId ?? '—',
          state: loginState(r),
        }))),
        error: () => { this.rows.set([]); this.loadFailed.set(true); },
      });
  }

  protected clear(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.classControl.setValue('', { emitEvent: false });
    this.load();
  }

  protected create(row: Row): void {
    this.run(row, this.students.createLogin(row.studentId), 'Login created.');
  }

  protected resend(row: Row): void {
    this.run(row, this.students.resendLoginLink(row.studentId), 'A new link was sent.');
  }

  private run(row: Row, call: ReturnType<StudentService['createLogin']>, done: string): void {
    if (this.busyId()) return;
    this.busyId.set(row.studentId);
    call.pipe(finalize(() => this.busyId.set(null)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        // the link goes to the primary guardian; say plainly when it could not be delivered
        if (r.linkSent) this.toast.success(`${done} The link was sent to the parent.`);
        else this.toast.warning(r.message || `${done} The link could not be sent: check the parent's WhatsApp number or email.`);
        this.load();
      },
      error: () => this.load(), // the reason is toasted by the interceptor; show the truth
    });
  }

  protected async copyId(loginId: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(loginId);
      this.toast.success('Login ID copied to clipboard.');
    } catch {
      this.toast.warning('Could not copy automatically — please select and copy it manually.');
    }
  }

  protected closeReset(): void {
    this.resetTarget.set(null);
    this.load();
  }
}
