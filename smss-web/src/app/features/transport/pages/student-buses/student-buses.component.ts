import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { StudentBusList, StudentBusRow, TRANSPORT_MANAGER_ROLES } from '../../models/transport.model';
import { TransportService } from '../../services/transport.service';

/** The server saves at most this many students at a time. */
const MAX_PER_SAVE = 500;

/** Which bus each transport student uses this year. The School Admin ticks students (a whole area at once, if wanted) and picks their bus; the Principal reads. */
@Component({
  selector: 'app-student-buses',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../transport-list.scss', './student-buses.component.scss'],
  template: `
    <app-page-header title="Student Buses" subtitle="Which bus each transport student uses" icon="truck" [breadcrumbs]="breadcrumbs" />

    @if (data(); as d) {
      @if (d.withoutBus > 0) {
        <p class="notice" role="status">
          <app-icon name="triangle-alert" [size]="18" />
          <span>{{ d.withoutBus }} {{ d.withoutBus === 1 ? 'student has' : 'students have' }} no bus yet. Their transport fees cannot be counted for any vehicle.</span>
        </p>
      }
      <app-card>
        <div class="filters">
          <app-select label="Area" [options]="areaOptions()" [formControl]="areaControl" />
          <app-select label="Show" [options]="showOptions" [formControl]="showControl" />
          @if (canEdit()) {
            <app-select label="Bus for the ticked students" [options]="vehicleOptions()" [formControl]="busControl" />
          }
        </div>
        @if (canEdit()) {
          <div class="actions">
            <app-button data-action="save" [disabled]="!ready()" (click)="save()">
              {{ saving() ? 'Saving…' : 'Set bus (' + picked().size + ')' }}
            </app-button>
            <span class="hint">A first bus counts from the day transport started. A change of bus counts from today.</span>
          </div>
        }
      </app-card>
    }

    <app-card [noPadding]="true">
      @if (loading()) {
        <p class="empty" role="status">Loading…</p>
      } @else if (rows().length === 0) {
        <p class="empty">{{ failed() ? 'Could not load the students.' : 'No students to show.' }}</p>
      } @else {
        <div class="scroll">
          <table>
            <thead>
              <tr>
                @if (canEdit()) {
                  <th class="tick"><input type="checkbox" aria-label="Tick all students shown" [checked]="allPicked()" (change)="pickAll($any($event.target).checked)" /></th>
                }
                <th>Student</th>
                <th>Area</th>
                <th>Bus</th>
              </tr>
            </thead>
            <tbody>
              @for (s of rows(); track s.studentId) {
                <tr>
                  @if (canEdit()) {
                    <td class="tick"><input type="checkbox" [attr.aria-label]="'Tick ' + s.studentName" [checked]="picked().has(s.studentId)" (change)="pick(s.studentId, $any($event.target).checked)" /></td>
                  }
                  <td>{{ s.studentName }} <span class="id">{{ s.studentId }}</span></td>
                  <td>{{ s.areaName }}</td>
                  <td>
                    @if (s.vehicleLabel) {
                      {{ s.vehicleLabel }}
                    } @else {
                      <span class="none">Not set</span>
                      @if (suggestion(s); as hint) {
                        <span class="id">{{ hint }}</span>
                      }
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
})
export class StudentBusesComponent implements OnInit {
  private readonly service = inject(TransportService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  protected readonly breadcrumbs = [{ label: 'Transport' }, { label: 'Student Buses' }];
  protected readonly showOptions: SelectOption[] = [{ label: 'All students', value: 'all' }, { label: 'Without a bus', value: 'none' }];

  protected readonly areaControl = new FormControl('all', { nonNullable: true });
  protected readonly showControl = new FormControl('all', { nonNullable: true });
  protected readonly busControl = new FormControl('', { nonNullable: true });
  private readonly area = toSignal(this.areaControl.valueChanges, { initialValue: 'all' });
  private readonly show = toSignal(this.showControl.valueChanges, { initialValue: 'all' });
  private readonly bus = toSignal(this.busControl.valueChanges, { initialValue: '' });

  protected readonly data = signal<StudentBusList | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  protected readonly picked = signal<ReadonlySet<string>>(new Set());

  protected readonly canEdit = computed(() => !!this.data() && !this.data()!.isClosedYear && this.auth.currentUserRoles().some((r) => (TRANSPORT_MANAGER_ROLES as readonly string[]).includes(r)));
  protected readonly areaOptions = computed<SelectOption[]>(() => {
    const areas = new Map((this.data()?.students ?? []).map((s) => [s.areaId, s.areaName]));
    return [{ label: 'All areas', value: 'all' }, ...[...areas].map(([id, name]) => ({ label: name, value: String(id) }))];
  });
  protected readonly vehicleOptions = computed<SelectOption[]>(() => (this.data()?.vehicles ?? []).map((v) => ({ label: `${v.vehicleLabel} (${v.registrationNumber})`, value: String(v.vehicleId) })));
  protected readonly rows = computed(() =>
    (this.data()?.students ?? []).filter((s) => (this.area() === 'all' || String(s.areaId) === this.area()) && (this.show() === 'all' || s.vehicleId === null)),
  );
  protected readonly allPicked = computed(() => this.rows().length > 0 && this.rows().every((s) => this.picked().has(s.studentId)));
  protected readonly ready = computed(() => !this.saving() && this.bus() !== '' && this.picked().size > 0 && this.picked().size <= MAX_PER_SAVE);

  constructor() {
    // a new filter starts a new selection: a hidden student is never changed by surprise
    this.areaControl.valueChanges.subscribe(() => this.picked.set(new Set()));
    this.showControl.valueChanges.subscribe(() => this.picked.set(new Set()));
  }

  ngOnInit(): void {
    this.load();
  }

  protected suggestion(s: StudentBusRow): string | null {
    const names = (this.data()?.vehicles ?? []).filter((v) => s.areaVehicleIds.includes(v.vehicleId)).map((v) => v.vehicleLabel);
    return names.length ? `Serves this area: ${names.join(', ')}` : null;
  }

  protected pick(studentId: string, on: boolean): void {
    this.picked.update((set) => {
      const next = new Set(set);
      if (on) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  }

  protected pickAll(on: boolean): void {
    this.picked.set(new Set(on ? this.rows().map((s) => s.studentId) : []));
  }

  protected save(): void {
    if (!this.ready()) return;
    this.saving.set(true);
    this.service
      .setStudentBus([...this.picked()], Number(this.busControl.value))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: ({ changed }) => {
          this.toast.success(changed === 0 ? 'Nothing to change.' : `Bus set for ${changed} ${changed === 1 ? 'student' : 'students'}.`);
          this.picked.set(new Set());
          this.load();
        },
        error: () => undefined, // already toasted by the interceptor
      });
  }

  private load(): void {
    this.failed.set(false);
    this.service
      .studentBuses()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: (d) => this.data.set(d), error: () => this.failed.set(true) });
  }
}
