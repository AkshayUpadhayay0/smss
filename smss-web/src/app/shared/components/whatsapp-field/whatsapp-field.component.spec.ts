import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { WhatsAppFieldComponent } from './whatsapp-field.component';

describe('WhatsAppFieldComponent: same as mobile number', () => {
  let fixture: ComponentFixture<WhatsAppFieldComponent>;
  const number = new FormControl('', { nonNullable: true });
  const same = new FormControl(false, { nonNullable: true });
  const mobile = new FormControl('9149241421', { nonNullable: true });

  beforeEach(() => {
    number.reset(''); number.enable(); same.reset(false); mobile.reset('9149241421');
    fixture = TestBed.createComponent(WhatsAppFieldComponent);
    fixture.componentRef.setInput('number', number);
    fixture.componentRef.setInput('same', same);
    fixture.componentRef.setInput('mobile', mobile);
    fixture.detectChanges();
  });

  it('ticking fills the box with the mobile number and switches it off; later edits of the mobile follow; unticking clears it', () => {
    same.setValue(true);
    expect(number.getRawValue()).toBe('9149241421');
    expect(number.disabled).toBe(true);
    mobile.setValue('9876543210');
    expect(number.getRawValue()).toBe('9876543210');
    same.setValue(false);
    expect(number.enabled).toBe(true);
    expect(number.value).toBe('');
    mobile.setValue('9000000000');
    expect(number.value).toBe('');
  });

  it('unticking never clears a number that was not copied', () => {
    number.setValue('9111111111');
    same.setValue(false);
    expect(number.value).toBe('9111111111');
  });
});
