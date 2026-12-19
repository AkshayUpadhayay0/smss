import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputComponent } from './input.component';

@Component({
  imports: [InputComponent, ReactiveFormsModule],
  template: `<app-input label="Mobile" [maxLength]="10" [digitsOnly]="true" [formControl]="control" />`,
})
class HostComponent {
  readonly control = new FormControl('', { nonNullable: true });
}

describe('InputComponent digitsOnly', () => {
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const type = (text: string) => {
      el.value = text;
      el.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, el, type, control: fixture.componentInstance.control };
  }

  it('drops letters and symbols as they are typed or pasted', () => {
    const { el, type, control } = setup();
    type('12ab-34 5+6');
    expect(control.value).toBe('123456');
    expect(el.value).toBe('123456');
  });

  it('keeps at most maxLength digits, even for a long paste', () => {
    const { el, type, control } = setup();
    type('12345678901234596495467');
    expect(control.value).toBe('1234567890');
    expect(el.value).toBe('1234567890');
  });

  it('asks phones for the numeric keypad', () => {
    const { el } = setup();
    expect(el.getAttribute('inputmode')).toBe('numeric');
  });
});
