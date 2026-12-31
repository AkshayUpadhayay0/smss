import { ChangeDetectionStrategy, Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IconComponent } from '../icon/icon.component';

/** Values are always strings — convert numeric ids with `.toString()` when building options. */
export interface SelectOption {
  label: string;
  value: string;
  /** Shown but not selectable (e.g. already picked in another row). */
  disabled?: boolean;
}

let nextId = 0;

@Component({
  selector: 'app-select',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './select.component.scss',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SelectComponent), multi: true }],
  template: `
    <div class="field">
      @if (label()) {
        <label [for]="id">{{ label() }}@if (required()) {<span class="required">*</span>}</label>
      }
      <div class="control" [class.multi]="multiple()" [class.invalid]="!!errorText()" [class.disabled]="isDisabled()">
        @if (multiple()) {
          <!-- a plain list of tick boxes: no Ctrl+click needed, every choice and every tick is visible -->
          <div class="checklist" role="group" [attr.aria-label]="label()" [attr.aria-invalid]="!!errorText()">
            @for (opt of options(); track opt.value) {
              <label class="check" [class.disabled]="isDisabled() || !!opt.disabled">
                <input
                  type="checkbox"
                  [checked]="selected().includes(opt.value)"
                  [disabled]="isDisabled() || !!opt.disabled"
                  (change)="toggle(opt.value, $any($event.target).checked)"
                  (blur)="onTouched()"
                />
                <span>{{ opt.label }}</span>
              </label>
            } @empty {
              <span class="none">Nothing to choose from yet.</span>
            }
          </div>
          @if (selected().length > 0) {
            <span class="picked">{{ selected().length }} selected</span>
          }
        } @else {
          <select
            [id]="id"
            [disabled]="isDisabled()"
            [attr.aria-invalid]="!!errorText()"
            (change)="onSelect($event)"
            (blur)="onTouched()"
          >
            <!-- an option of our own with a blank value (e.g. "follow the current year") replaces the placeholder -->
            @if (!hasBlankOption()) {
              <option value="" [selected]="selected().length === 0">{{ placeholder() }}</option>
            }
            @for (opt of options(); track opt.value) {
              <option [value]="opt.value" [disabled]="!!opt.disabled" [selected]="selected().includes(opt.value) || (opt.value === '' && selected().length === 0)">{{ opt.label }}</option>
            }
          </select>
          <app-icon name="chevron-down" [size]="16" />
        }
      </div>
      @if (errorText()) {
        <span class="error">{{ errorText() }}</span>
      }
    </div>
  `,
})
export class SelectComponent implements ControlValueAccessor {
  protected readonly id = `app-select-${nextId++}`;

  readonly label = input<string>();
  readonly options = input<SelectOption[]>([]);
  readonly required = input(false);
  readonly multiple = input(false);
  readonly placeholder = input('Select…');
  readonly errorText = input<string>();
  readonly disabled = input(false);

  protected readonly hasBlankOption = computed(() => this.options().some((o) => o.value === ''));
  protected readonly selected = signal<string[]>([]);
  private readonly formDisabled = signal(false);
  protected isDisabled(): boolean {
    return this.disabled() || this.formDisabled();
  }

  private onChange: (v: string | string[]) => void = () => {};
  protected onTouched: () => void = () => {};

  protected onSelect(event: Event): void {
    const el = event.target as HTMLSelectElement;
    this.selected.set(el.value ? [el.value] : []);
    this.onChange(el.value);
  }

  /** Multiple mode: tick / untick one option; keeps the order of the options list. */
  protected toggle(value: string, on: boolean): void {
    const next = new Set(this.selected());
    if (on) next.add(value);
    else next.delete(value);
    const values = this.options().map((o) => o.value).filter((v) => next.has(v));
    // a value that is selected but no longer offered (e.g. an inactive area) stays selected
    for (const v of next) if (!values.includes(v)) values.push(v);
    this.selected.set(values);
    this.onChange(values);
  }

  writeValue(v: string | string[] | null): void {
    this.selected.set(v == null || v === '' ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);
  }
  registerOnChange(fn: (v: string | string[]) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(isDisabled: boolean): void {
    this.formDisabled.set(isDisabled);
  }
}
