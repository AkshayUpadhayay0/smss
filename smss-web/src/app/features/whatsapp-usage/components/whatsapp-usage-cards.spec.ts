import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { WhatsAppUsage, WhatsAppUsagePeriod } from '../models/whatsapp-usage.model';
import { WhatsAppUsageService } from '../services/whatsapp-usage.service';
import { WhatsAppMonthCardComponent } from './whatsapp-month-card.component';
import { WhatsAppUsageCardComponent } from './whatsapp-usage-card.component';

const none: WhatsAppUsagePeriod = { sent: 0, delivered: 0, read: 0, failed: 0, byPurpose: [] };
const some: WhatsAppUsagePeriod = { sent: 1200, delivered: 3, read: 2, failed: 4, byPurpose: [{ purpose: 'ABSENT_ALERT', sent: 1200, delivered: 3, read: 2, failed: 4 }, { purpose: 'NEW_CODE', sent: 0, delivered: 0, read: 0, failed: 0 }] };
const usage = (over: Partial<WhatsAppUsage> = {}): WhatsAppUsage => ({ sendingEnabled: true, thisMonthStart: '2026-12-01', lastMonthStart: '2026-11-01', thisMonth: some, lastMonth: none, allTime: some, ...over });

describe('WhatsApp usage cards', () => {
  let answer: () => Observable<WhatsAppUsage>;
  const asked: string[] = [];

  beforeEach(() => {
    asked.length = 0;
    answer = () => of(usage());
    TestBed.configureTestingModule({
      providers: [{ provide: WhatsAppUsageService, useValue: { mine: () => answer(), forSchool: (id: string) => { asked.push(id); return answer(); } } }],
    });
  });

  function month(): HTMLElement {
    const f = TestBed.createComponent(WhatsAppMonthCardComponent);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }
  function school() {
    const f = TestBed.createComponent(WhatsAppUsageCardComponent);
    f.componentRef.setInput('schoolId', 'SCH-B');
    f.detectChanges();
    return f;
  }
  const state = (el: HTMLElement) => el.querySelector('[data-state]')!.getAttribute('data-state');

  it('shows this month sent and failed', () => {
    const el = month();
    expect(el.querySelector('[data-count="sent"]')!.textContent).toContain('1,200');
    expect(el.querySelector('[data-count="failed"]')!.textContent).toContain('4');
    expect(el.querySelector('[data-note="off"]')).toBeNull();
  });

  it('shows a skeleton while loading', () => {
    answer = () => new Observable<WhatsAppUsage>(() => undefined);
    expect(state(month())).toBe('loading');
  });

  it('says so when there is nothing, and that sending is off', () => {
    answer = () => of(usage({ sendingEnabled: false, thisMonth: none, allTime: none }));
    const el = month();
    expect(state(el)).toBe('empty');
    expect(el.textContent).toContain('WhatsApp sending is off. No WhatsApp messages this month.');
    expect(school().nativeElement.textContent).toContain('WhatsApp sending is off. This school has no WhatsApp messages yet.');
  });

  it('keeps the sending-off note beside real counts', () => {
    answer = () => of(usage({ sendingEnabled: false }));
    expect(month().querySelector('[data-note="off"]')).not.toBeNull();
  });

  it('shows its own error and loads again on retry', () => {
    answer = () => throwError(() => new Error('down'));
    const f = TestBed.createComponent(WhatsAppMonthCardComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(state(el)).toBe('error');
    answer = () => of(usage());
    el.querySelector('button')!.click();
    f.detectChanges();
    expect(state(el)).toBe('ready');
  });

  it('asks for the school it is given and labels each purpose, keeping an unknown code', () => {
    const el = school().nativeElement as HTMLElement;
    expect(asked).toEqual(['SCH-B']);
    expect(el.querySelectorAll('[data-table="periods"] tbody tr').length).toBe(3);
    expect(el.querySelector('[data-purpose="ABSENT_ALERT"]')!.textContent).toContain('Absence notice');
    expect(el.querySelector('[data-purpose="ABSENT_ALERT"]')!.textContent).toContain('1200 / 4');
    expect(el.querySelector('[data-purpose="NEW_CODE"]')!.textContent).toContain('NEW_CODE');
  });
});
