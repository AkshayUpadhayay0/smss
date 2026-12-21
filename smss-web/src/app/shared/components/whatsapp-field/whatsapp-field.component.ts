import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputComponent } from '../input/input.component';

/**
 * A WhatsApp number box with a "same as mobile number" tick. Ticking it fills the box with the mobile number (when `mobile` is given) and switches it off (the server then uses the mobile number as the WhatsApp number); unticking it
 * switches the box back on. The two controls live in the caller's form; this only draws them and keeps them in step.
 */
@Component({
  selector: 'app-whatsapp-field',
  imports: [ReactiveFormsModule, InputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wa">
      <app-input [label]="label()" type="tel" [required]="required()" placeholder="10 digits or +91 98765 43210" [formControl]="number()" [errorText]="error()" />
      <label class="same"><input type="checkbox" [formControl]="same()" data-field="whatsapp-same" /> <span>Same as mobile number</span></label>
    </div>
  `,
  styles: `
    .wa {
      display: flex;
      flex-direction: column;
      gap: var(--space-2, 0.5rem);
    }
    .same {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      font-size: 0.875rem;
      cursor: pointer;
    }
  `,
})
export class WhatsAppFieldComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  readonly label = input('WhatsApp number');
  /** Mandatory by default (admission, direct entry, school); the parent-details edit makes it optional for a guardian who is not a primary guardian. */
  readonly required = input(true);
  readonly number = input.required<FormControl<string>>();
  readonly same = input.required<FormControl<boolean>>();
  /** The mobile number box. When given, ticking "same" shows that number in the (switched-off) box and keeps it in step; the request still sends null for "same". */
  readonly mobile = input<FormControl<string> | undefined>(undefined);
  readonly error = input<string | undefined>();

  /** True while the box holds a number copied from the mobile box (so unticking clears it, but never a number the user or the server typed). */
  private copied = false;

  ngOnInit(): void {
    const apply = (on: boolean) => {
      if (this.same().disabled) return;   // a read-only (view) form: leave both boxes exactly as the form put them
      if (on) {
        this.copied = this.mobile() !== undefined;
        this.number().setValue(this.mobile()?.value ?? '', { emitEvent: false });
        this.number().disable({ emitEvent: false });
      } else {
        if (this.copied) this.number().setValue('', { emitEvent: false });
        this.copied = false;
        this.number().enable({ emitEvent: false });
      }
      this.number().updateValueAndValidity();
    };
    apply(this.same().value);
    this.same().valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(apply);
    // typing in the mobile box while "same" is ticked updates the copy
    this.mobile()?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((m) => {
      if (this.same().value && this.copied) this.number().setValue(m ?? '', { emitEvent: false });
    });
  }
}
