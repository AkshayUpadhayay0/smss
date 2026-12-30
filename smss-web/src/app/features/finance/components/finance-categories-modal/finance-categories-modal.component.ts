import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { ButtonComponent, InputComponent, ModalComponent } from '../../../../shared/components';
import { FinanceCategory, FinanceKind } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/** The school's own categories of one kind: add, rename, switch off. They are never deleted. */
@Component({
  selector: 'app-finance-categories-modal',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .add { display: flex; align-items: flex-end; gap: var(--space-3); margin-bottom: var(--space-4); }
    .add app-input { flex: 1; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) 0; border-top: 1px solid var(--color-border); font-size: var(--text-sm); }
    li > span, li app-input { flex: 1; }
    .off { color: var(--color-text-muted); }
  `,
  template: `
    <app-modal [title]="(kind() === 'EXPENSE' ? 'Expense' : 'Income') + ' categories'" (closed)="closed.emit()">
      @if (transport()) {
        <p class="off">Mark the categories that are transport costs (fuel, repairs and so on), for the vehicle earnings report.</p>
      }
      <form class="add" (ngSubmit)="add()">
        <app-input label="New category" [formControl]="name" />
        <app-button type="submit" [disabled]="busy()">Add</app-button>
      </form>
      <ul>
        @for (c of categories(); track c.categoryId) {
          <li [attr.data-category]="c.categoryId">
            @if (editing() === c.categoryId) {
              <app-input [formControl]="rename" />
              <app-button size="sm" [disabled]="busy()" (click)="saveName(c)">Save</app-button>
              <app-button variant="secondary" size="sm" (click)="editing.set(null)">Cancel</app-button>
            } @else {
              <span [class.off]="!c.isActive">{{ c.categoryName }}{{ c.isActive ? '' : ' (inactive)' }}</span>
              @if (transport()) {
                <app-button [variant]="c.isTransport ? 'primary' : 'secondary'" size="sm" [disabled]="busy()" (click)="toggleTransport(c)">{{ c.isTransport ? '✓ Transport' : 'Mark transport' }}</app-button>
              }
              <app-button variant="secondary" size="sm" (click)="edit(c)">Rename</app-button>
              <app-button variant="secondary" size="sm" [disabled]="busy()" (click)="toggle(c)">{{ c.isActive ? 'Deactivate' : 'Activate' }}</app-button>
            }
          </li>
        }
      </ul>
      <ng-container modal-footer>
        <app-button (click)="closed.emit()">Close</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class FinanceCategoriesModalComponent {
  private readonly service = inject(SchoolFinanceService);

  readonly kind = input.required<FinanceKind>();
  readonly categories = input.required<FinanceCategory[]>();
  /** Show the transport mark: expense categories of a school with Transport. */
  readonly transport = input(false);
  /** The list changed: the page reloads it. */
  readonly changed = output<void>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly editing = signal<number | null>(null);
  protected readonly name = new FormControl('', { nonNullable: true });
  protected readonly rename = new FormControl('', { nonNullable: true });

  protected add(): void {
    const name = this.name.value.trim();
    if (name) this.run(this.service.addCategory(this.kind(), name), () => this.name.setValue(''));
  }

  protected edit(c: FinanceCategory): void {
    this.rename.setValue(c.categoryName);
    this.editing.set(c.categoryId);
  }

  protected saveName(c: FinanceCategory): void {
    const name = this.rename.value.trim();
    if (name) this.run(this.service.renameCategory(c.categoryId, name), () => this.editing.set(null));
  }

  protected toggle(c: FinanceCategory): void {
    this.run(this.service.toggleCategory(c.categoryId));
  }

  protected toggleTransport(c: FinanceCategory): void {
    this.run(this.service.toggleTransportCategory(c.categoryId));
  }

  private run(call: Observable<FinanceCategory>, done?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        done?.();
        this.changed.emit();
      },
      error: () => undefined,
    });
  }
}
