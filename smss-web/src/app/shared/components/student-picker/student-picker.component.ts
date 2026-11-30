import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { StudentSearchResult, StudentSearchScope, StudentSearchService } from '../../../core/services/student-search.service';
import { IconComponent } from '../icon/icon.component';

let nextId = 0;
export const MIN_SEARCH_LENGTH = 2;
export const SEARCH_DEBOUNCE_MS = 300;
/** The most height the list takes: about six two-line rows; more results scroll inside it. */
export const LIST_MAX_HEIGHT = 336;
const GAP = 4;
const EDGE = 8;

/**
 * The student picker (ARIA combobox): type a name or admission number, pick one of the results, and the component emits that student's id. It searches only the school of the signed-in user (the server decides
 * that from the token) and only inside the given `scope` (and `yearId` for PROMOTION_OUTCOME). Changing the scope or the year clears the picked student. The picker only finds students: whether the page's action
 * is allowed for the student is still decided by the page's own check, exactly as when the id was typed.
 *
 * The result list is a real overlay: while it is open its element is moved to the end of <body> and positioned with `position: fixed` under (or, when there is no room, above) the input, as wide as the input,
 * so no card, dialog or scroll container can clip it. It closes on Escape, selection and a click outside.
 *
 * Keys: Down / Up move through the results, Enter picks the highlighted one, Escape closes the list (and clears the text when the list is already closed).
 */
@Component({
  selector: 'app-student-picker',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './student-picker.component.scss',
  template: `
    <div class="field">
      <label [for]="id">{{ label() }}@if (required()) {<span class="required">*</span>}</label>
      <div #control class="control" [class.open]="open()" [class.disabled]="disabled()">
        <app-icon name="search" [size]="16" />
        <input
          #box
          [id]="id"
          type="text"
          role="combobox"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          [attr.aria-expanded]="open() && state() === 'results'"
          aria-autocomplete="list"
          [attr.aria-controls]="state() === 'results' ? listId : null"
          [attr.aria-activedescendant]="state() === 'results' && activeIndex() >= 0 ? optionId(activeIndex()) : null"
          [attr.aria-describedby]="statusId"
          [placeholder]="placeholder()"
          [disabled]="disabled()"
          [value]="text()"
          (input)="onInput($any($event.target).value)"
          (keydown)="onKey($event)"
          (focus)="onFocus()"
          (blur)="onBlur()"
        />
        @if (text() || picked()) {
          <button type="button" class="clear" data-clear aria-label="Clear the student" (mousedown)="$event.preventDefault()" (click)="clear(box)">
            <app-icon name="x" [size]="14" />
          </button>
        }
      </div>

      @if (open()) {
        <div #list class="overlay" data-overlay (mousedown)="$event.preventDefault()">
          @if (state() === 'results') {
            <ul class="results" role="listbox" [id]="listId" [attr.aria-label]="label() + ' results'">
              @for (r of results(); track r.studentId; let i = $index) {
                <li role="option" [id]="optionId(i)" [attr.aria-selected]="i === activeIndex()" [class.active]="i === activeIndex()" data-option (click)="choose(r)" (mouseenter)="activeIndex.set(i)">
                  <span class="name">{{ r.name }}</span>
                  <span class="meta">{{ r.admissionNumber }}<span aria-hidden="true"> · </span>{{ classText(r) }}@if (r.yearName) {<span aria-hidden="true"> · </span>{{ r.yearName }}}</span>
                  <span class="tag">{{ r.label }}</span>
                </li>
              }
            </ul>
          } @else {
            <p class="note" data-overlay-note>{{ message() }}</p>
          }
        </div>
      }

      <p class="sr-only" [id]="statusId" role="status" aria-live="polite" data-status>{{ message() }}</p>
    </div>
  `,
})
export class StudentPickerComponent {
  private readonly search = inject(StudentSearchService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly controlRef = viewChild<ElementRef<HTMLElement>>('control');
  private readonly listRef = viewChild<ElementRef<HTMLElement>>('list');

  readonly scope = input.required<StudentSearchScope>();
  /** The academic year to search in (PROMOTION_OUTCOME only). */
  readonly yearId = input<number | null>(null);
  readonly label = input('Student');
  readonly placeholder = input('Type a name or admission number');
  readonly required = input(false);
  readonly disabled = input(false);
  /** Change this number to empty the picker (a page does it after the action succeeded and its own id was cleared). Nothing is emitted. */
  readonly resetKey = input(0);
  /** The picked student's id, or null when the choice is cleared or reset. */
  readonly selected = output<string | null>();

  protected readonly id = `app-student-picker-${nextId++}`;
  protected readonly listId = `${this.id}-list`;
  protected readonly statusId = `${this.id}-status`;
  protected readonly minLength = MIN_SEARCH_LENGTH;

  protected readonly text = signal('');
  protected readonly results = signal<StudentSearchResult[]>([]);
  protected readonly picked = signal<StudentSearchResult | null>(null);
  protected readonly activeIndex = signal(-1);
  protected readonly state = signal<'idle' | 'short' | 'loading' | 'results' | 'none' | 'error'>('idle');
  protected readonly focused = signal(false);
  /** Closed by Escape or a click outside until the user types or focuses again. */
  protected readonly dismissed = signal(false);
  private readonly typed$ = new Subject<string>();

  /** The overlay is shown while the user is working in the box and there is something to say or show. */
  protected open(): boolean {
    return this.focused() && !this.dismissed() && this.state() !== 'idle';
  }

  /** The one line that says what is going on: shown in the overlay and, for screen readers, in the live status. */
  protected message(): string {
    const s = this.state();
    if (s === 'short') return `Type at least ${MIN_SEARCH_LENGTH} characters of the name or admission number.`;
    if (s === 'loading') return 'Searching…';
    if (s === 'none') return `No student matches “${this.text().trim()}”.`;
    if (s === 'error') return 'The search could not be done. Try again.';
    if (s === 'results') return `${this.results().length} ${this.results().length === 1 ? 'student' : 'students'} found. Use the arrow keys and Enter.`;
    const p = this.picked();
    return p ? `Selected: ${p.name} (${p.admissionNumber}), ${this.classText(p)}.` : '';
  }

  protected optionId(i: number): string {
    return `${this.id}-opt-${i}`;
  }

  protected classText(r: StudentSearchResult): string {
    return r.className ? `${r.className}${r.sectionName ? ' ' + r.sectionName : ''}` : 'No class';
  }

  constructor() {
    this.typed$
      .pipe(
        map((v) => v.trim()),
        distinctUntilChanged(),
        tap((v) => {
          this.activeIndex.set(-1);
          if (v.length < MIN_SEARCH_LENGTH) {
            this.results.set([]);
            this.state.set(v.length === 0 ? 'idle' : 'short');
          }
        }),
        filter((v) => v.length >= MIN_SEARCH_LENGTH),
        tap(() => this.state.set('loading')),
        debounceTime(SEARCH_DEBOUNCE_MS),
        switchMap((v) =>
          this.search.search(v, this.scope(), this.yearId()).pipe(
            map((rows) => ({ rows, failed: false })),
            catchError(() => of({ rows: [] as StudentSearchResult[], failed: true })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ rows, failed }) => {
        this.results.set(rows);
        this.activeIndex.set(rows.length > 0 ? 0 : -1);
        this.state.set(failed ? 'error' : rows.length > 0 ? 'results' : 'none');
      });

    // A different scope or year is a different search: forget the picked student and what was found.
    let first = true;
    effect(() => {
      this.scope();
      this.yearId();
      untracked(() => {
        if (first) { first = false; return; }
        this.reset(true);
      });
    });
    // The page asks for an empty picker (its action succeeded).
    let firstKey = true;
    effect(() => {
      this.resetKey();
      untracked(() => {
        if (firstKey) { firstKey = false; return; }
        this.reset(false);
      });
    });

    // The overlay: while it is open its element lives at the end of <body>, placed with position: fixed (see place()).
    effect((onCleanup) => {
      const list = this.listRef()?.nativeElement;
      this.results();
      this.state();
      if (!list || typeof document === 'undefined') return;
      if (list.parentElement !== document.body) document.body.appendChild(list);
      const place = () => this.place(list);
      place();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(place);   // once the rows are laid out
      const outside = (e: Event) => {
        const t = e.target as Node | null;
        if (t && !list.contains(t) && !this.host.nativeElement.contains(t)) this.dismissed.set(true);
      };
      window.addEventListener('resize', place);
      window.addEventListener('scroll', place, true);                  // any scroll container moving the input
      document.addEventListener('pointerdown', outside, true);
      onCleanup(() => {
        window.removeEventListener('resize', place);
        window.removeEventListener('scroll', place, true);
        document.removeEventListener('pointerdown', outside, true);
      });
    });
    // Keep the highlighted row visible while moving with the keys.
    effect(() => {
      const i = this.activeIndex();
      const list = this.listRef()?.nativeElement;
      if (i < 0 || !list) return;
      const el = list.querySelector<HTMLElement>('[aria-selected="true"]');
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
    });
    this.destroyRef.onDestroy(() => this.listRef()?.nativeElement.remove());
  }

  /** Under the input, as wide as the input; above it when there is not enough room below. */
  private place(list: HTMLElement): void {
    const control = this.controlRef()?.nativeElement;
    if (!control) return;
    const r = control.getBoundingClientRect();
    const vh = window.innerHeight;
    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const want = Math.min(list.scrollHeight || LIST_MAX_HEIGHT, LIST_MAX_HEIGHT);
    list.style.position = 'fixed';
    list.style.left = `${r.left}px`;
    list.style.width = `${r.width}px`;
    if (want > below && above > below) {
      list.style.top = 'auto';
      list.style.bottom = `${vh - r.top + GAP}px`;
      list.style.maxHeight = `${Math.min(LIST_MAX_HEIGHT, above)}px`;
      list.dataset['placement'] = 'above';
    } else {
      list.style.bottom = 'auto';
      list.style.top = `${r.bottom + GAP}px`;
      list.style.maxHeight = `${Math.min(LIST_MAX_HEIGHT, Math.max(below, 80))}px`;
      list.dataset['placement'] = 'below';
    }
  }

  protected onInput(value: string): void {
    this.text.set(value);
    this.dismissed.set(false);
    if (this.picked()) {
      this.picked.set(null);          // typing again drops the earlier choice
      this.selected.emit(null);
    }
    this.typed$.next(value);
  }

  protected onFocus(): void {
    this.focused.set(true);
    this.dismissed.set(false);
    if (!this.picked()) this.typed$.next(this.text());
  }

  protected onBlur(): void {
    this.focused.set(false);
  }

  protected onKey(e: KeyboardEvent): void {
    const n = this.results().length;
    if (e.key === 'ArrowDown') {
      if (this.state() !== 'results' || n === 0) return;
      e.preventDefault();
      this.dismissed.set(false);
      this.activeIndex.set((this.activeIndex() + 1) % n);
    } else if (e.key === 'ArrowUp') {
      if (this.state() !== 'results' || n === 0) return;
      e.preventDefault();
      this.dismissed.set(false);
      this.activeIndex.set((this.activeIndex() - 1 + n) % n);
    } else if (e.key === 'Enter') {
      if (this.open() && this.state() === 'results' && this.activeIndex() >= 0) {
        e.preventDefault();
        this.choose(this.results()[this.activeIndex()]);
      }
    } else if (e.key === 'Escape') {
      if (this.open()) {
        e.preventDefault();
        this.dismissed.set(true);      // closes the list, keeps the text
      } else if (this.text()) {
        e.preventDefault();
        this.reset(true);
      }
    }
  }

  protected choose(r: StudentSearchResult): void {
    this.picked.set(r);
    this.text.set(`${r.name} (${r.admissionNumber})`);
    this.results.set([]);
    this.activeIndex.set(-1);
    this.state.set('idle');
    this.selected.emit(r.studentId);
  }

  protected clear(box: HTMLInputElement): void {
    this.reset(true);
    box.focus();
  }

  /** Empties the box, the results and the choice; tells the page when a student had been picked. */
  private reset(emit: boolean): void {
    const hadPick = this.picked() !== null;
    this.text.set('');
    this.results.set([]);
    this.picked.set(null);
    this.activeIndex.set(-1);
    this.state.set('idle');
    this.dismissed.set(false);
    this.typed$.next('');
    if (emit && hadPick) this.selected.emit(null);
  }
}
