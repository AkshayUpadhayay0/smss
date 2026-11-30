import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { StudentSearchScope } from '../../../core/services/student-search.service';
import { SEARCH_DEBOUNCE_MS, StudentPickerComponent } from './student-picker.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const ROW = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ studentId: id, name, admissionNumber: 'ADM' + id, className: 'Class 5', sectionName: 'A', label: 'Enrolled', yearName: '2026-27', ...extra });

@Component({
  imports: [StudentPickerComponent],
  template: `<app-student-picker label="Student" [scope]="scope()" [yearId]="year()" [resetKey]="key()" (selected)="picked.push($event)" />`,
})
class HostComponent {
  readonly scope = signal<StudentSearchScope>('LIVE');
  readonly year = signal<number | null>(null);
  readonly key = signal(0);
  readonly picked: (string | null)[] = [];
}

describe('StudentPickerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let http: HttpTestingController;
  const root = () => fixture.nativeElement as HTMLElement;
  const input = () => root().querySelector('input') as HTMLInputElement;
  const status = () => (root().querySelector('[data-status]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** The list lives at the end of <body> while open, not inside the component. */
  const overlay = () => document.body.querySelector<HTMLElement>('[data-overlay]');
  const options = () => [...document.body.querySelectorAll<HTMLElement>('[data-option]')];
  const mockBox = (top: number, innerHeight = 900) => {
    const control = root().querySelector('.control') as HTMLElement;
    control.getBoundingClientRect = () => ({ left: 20, top, bottom: top + 40, width: 320, right: 340, height: 40, x: 20, y: top, toJSON: () => ({}) });
    Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true });
  };
  const search = () => http.match((r) => r.url === `${API}/api/Student/search`);
  const type = (v: string) => { input().value = v; input().dispatchEvent(new Event('input')); fixture.detectChanges(); };
  const key = (k: string) => { input().dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true })); fixture.detectChanges(); };
  const wait = () => { vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS + 5); fixture.detectChanges(); };
  /** Types, waits out the debounce, answers the one request and opens the list. */
  function find(term: string, rows: unknown[]) {
    input().focus();
    input().dispatchEvent(new Event('focus'));
    type(term);
    wait();
    const [req] = search();
    req.flush(env(rows));
    fixture.detectChanges();
    return req;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });
  afterEach(() => { http.verify(); fixture.destroy(); vi.useRealTimers(); Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true }); });

  it('is a labelled combobox: the label is tied to the input, the list is closed, and the status is a polite live region', () => {
    const label = root().querySelector('label') as HTMLLabelElement;
    expect(label.textContent).toContain('Student');
    expect(label.htmlFor).toBe(input().id);
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(input().getAttribute('aria-autocomplete')).toBe('list');
    expect(root().querySelector('[data-status]')?.getAttribute('aria-live')).toBe('polite');
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
  });

  it('asks for at least two characters and sends nothing before that', () => {
    input().dispatchEvent(new Event('focus'));
    type('a');
    wait();
    expect(search()).toHaveLength(0);
    expect(status()).toContain('at least 2 characters');
    expect(overlay()?.textContent).toContain('at least 2 characters');          // sighted users see the same sentence in the overlay
  });

  it('waits for a pause in typing (debounce), then sends one request with the term and the scope', () => {
    input().dispatchEvent(new Event('focus'));
    type('an');
    vi.advanceTimersByTime(100);
    type('ann');
    vi.advanceTimersByTime(100);
    expect(search()).toHaveLength(0);
    expect(status()).toContain('Searching');                             // the loading state while it waits and while it runs
    wait();
    const reqs = search();
    expect(reqs).toHaveLength(1);
    expect([reqs[0].request.params.get('q'), reqs[0].request.params.get('scope'), reqs[0].request.params.has('yearId')]).toEqual(['ann', 'LIVE', false]);
    reqs[0].flush(env([]));
  });

  it('sends the year only for PROMOTION_OUTCOME', () => {
    fixture.componentInstance.scope.set('PROMOTION_OUTCOME');
    fixture.componentInstance.year.set(7);
    fixture.detectChanges();
    const req = find('stu', [ROW('S1', 'Stu One')]);
    expect(req.request.params.get('scope')).toBe('PROMOTION_OUTCOME');
    expect(req.request.params.get('yearId')).toBe('7');
  });

  it('lists name, admission number, class and section, and says how many were found', () => {
    find('stu', [ROW('S1', 'Stu One'), ROW('S2', 'Stu Two', { className: null, sectionName: null, label: 'Left' })]);
    expect(input().getAttribute('aria-expanded')).toBe('true');
    const [a, b] = options().map((o) => (o.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(a).toContain('Stu One');
    expect(a).toContain('ADMS1');
    expect(a).toContain('Class 5 A');
    expect(b).toContain('No class');
    expect(b).toContain('Left');
    expect(status()).toContain('2 students found');
  });

  it('works from the keyboard: Down and Up move, Enter picks, and the picked id is emitted', () => {
    find('stu', [ROW('S1', 'Stu One'), ROW('S2', 'Stu Two')]);
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    key('ArrowDown');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    key('ArrowDown');                                                    // wraps
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    key('ArrowUp');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    key('Enter');
    expect(fixture.componentInstance.picked).toEqual(['S2']);
    expect(input().value).toBe('Stu Two (ADMS2)');
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    expect(status()).toContain('Selected: Stu Two');
  });

  it('Escape closes the list and keeps the text; Escape again clears it', () => {
    find('stu', [ROW('S1', 'Stu One')]);
    key('Escape');
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    expect(input().value).toBe('stu');
    key('Escape');
    expect(input().value).toBe('');
  });

  it('a click picks, the clear button empties the choice and tells the page, and typing again drops an earlier choice', () => {
    find('stu', [ROW('S1', 'Stu One')]);
    options()[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['S1']);
    (root().querySelector('[data-clear]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(input().value).toBe('');
    expect(fixture.componentInstance.picked).toEqual(['S1', null]);
    find('stu', [ROW('S1', 'Stu One')]);
    options()[0].click();
    type('Stu On');                                                      // editing the text of a picked student
    expect(fixture.componentInstance.picked.at(-1)).toBeNull();
    wait();
    search().forEach((r) => r.flush(env([])));
  });

  it('says "No student matches" for an empty answer and an error message for a failed one', () => {
    find('zzz', []);
    expect(status()).toContain('No student matches');
    expect(input().getAttribute('aria-expanded')).toBe('false');
    input().dispatchEvent(new Event('focus'));
    type('zzzz');
    wait();
    search()[0].flush({ message: 'x' }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(status()).toContain('could not be done');
  });

  it('a different scope or year clears the picked student and the text, and tells the page', () => {
    fixture.componentInstance.scope.set('PROMOTION_OUTCOME');
    fixture.componentInstance.year.set(7);
    fixture.detectChanges();
    find('stu', [ROW('S1', 'Stu One')]);
    options()[0].click();
    fixture.detectChanges();
    fixture.componentInstance.year.set(8);                               // "Promoted from" changed
    fixture.detectChanges();
    expect(input().value).toBe('');
    expect(fixture.componentInstance.picked).toEqual(['S1', null]);
  });

  it('the page can empty it after its action succeeded (no event)', () => {
    find('stu', [ROW('S1', 'Stu One')]);
    options()[0].click();
    fixture.detectChanges();
    fixture.componentInstance.key.set(1);
    fixture.detectChanges();
    expect(input().value).toBe('');
    expect(fixture.componentInstance.picked).toEqual(['S1']);            // nothing new was emitted
  });

  describe('overlay', () => {
    it('is a real overlay: the list is moved to <body>, fixed, as wide as the input, directly under it, and scrolls inside itself', () => {
      mockBox(100);
      find('stu', Array.from({ length: 12 }, (_, i) => ROW('S' + i, 'Stu ' + i)));
      const o = overlay()!;
      expect(o.parentElement).toBe(document.body);                          // not inside a card: nothing can clip it
      expect(root().contains(o)).toBe(false);
      expect(o.style.position).toBe('fixed');
      expect(o.style.width).toBe('320px');
      expect(o.style.left).toBe('20px');
      expect(o.style.top).toBe('144px');                                     // input bottom (140) + 4
      expect(o.dataset['placement']).toBe('below');
      expect(parseInt(o.style.maxHeight, 10)).toBeLessThanOrEqual(336);     // about six rows, the rest scrolls in the overlay
      expect(o.classList.contains('overlay')).toBe(true);
    });

    it('flips upward when there is not enough room below', () => {
      mockBox(300, 420);                                                     // 80px under the input, 288px above
      find('stu', Array.from({ length: 12 }, (_, i) => ROW('S' + i, 'Stu ' + i)));
      const o = overlay()!;
      expect(o.dataset['placement']).toBe('above');
      expect(o.style.top).toBe('auto');
      expect(o.style.bottom).toBe('124px');                                  // 420 - 300 + 4
      expect(parseInt(o.style.maxHeight, 10)).toBeLessThanOrEqual(288);
    });

    it('closes on a click outside, on Escape and on selection, and leaves nothing behind in <body>', () => {
      mockBox(100);
      find('stu', [ROW('S1', 'Stu One')]);
      expect(overlay()).not.toBeNull();
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(overlay()).toBeNull();                                          // outside click
      key('ArrowDown');
      type('stu');                                                           // typing opens it again
      wait();
      search().forEach((r) => r.flush(env([ROW('S1', 'Stu One')])));
      fixture.detectChanges();
      expect(overlay()).not.toBeNull();
      key('Escape');
      expect(overlay()).toBeNull();                                          // Escape
      key('ArrowDown');
      expect(overlay()).not.toBeNull();                                      // the keys bring it back
      options()[0].click();
      fixture.detectChanges();
      expect(overlay()).toBeNull();                                          // selection
      expect(document.body.querySelectorAll('[data-overlay]').length).toBe(0);
    });

    it('a click inside the overlay is not an outside click', () => {
      mockBox(100);
      find('stu', [ROW('S1', 'Stu One')]);
      overlay()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(overlay()).not.toBeNull();
    });

    it('shows loading, "no match" and the minimum-length message inside the overlay, and the live status says the same', () => {
      mockBox(100);
      input().dispatchEvent(new Event('focus'));
      type('s');
      expect(overlay()?.textContent).toContain('at least 2 characters');
      type('stu');
      expect(overlay()?.textContent).toContain('Searching');
      wait();
      search()[0].flush(env([]));
      fixture.detectChanges();
      expect(overlay()?.textContent).toContain('No student matches');
      expect(status()).toContain('No student matches');
    });

    it('is removed from <body> when the component is destroyed while open', () => {
      mockBox(100);
      find('stu', [ROW('S1', 'Stu One')]);
      fixture.destroy();
      expect(document.body.querySelectorAll('[data-overlay]').length).toBe(0);
      fixture = TestBed.createComponent(HostComponent);                      // for the shared afterEach
      fixture.detectChanges();
    });
  });
});
