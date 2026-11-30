import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { StudentSearchResult, StudentSearchScope, StudentSearchService } from '../../../core/services/student-search.service';
import { IconComponent } from '../icon/icon.component';

let nextId = 0;
export const MIN_SEARCH_LENGTH = 2;
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * The student picker (ARIA combobox): type a name or admission number, pick one of the results, and the component emits that student's id. It searches only the school of the signed-in user (the server decides
 * that from the token) and only inside the given `scope` (and `yearId` for PROMOTION_OUTCOME). Changing the scope or the year clears the picked student. The picker only finds students: whether the page's action
 * is allowed for the student is still decided by the page's own check, exactly as when the id was typed.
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
      <div class="control" [class.open]="open()" [class.disabled]="disabled()">
        <app-icon name="search" [size]="16" />
        <input
          #box
          [id]="id"
          type="text"
          role="combobox"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          [attr.aria-expanded]="open()"
          aria-autocomplete="list"
          [attr.aria-controls]="listId"
          [attr.aria-activedescendant]="activeIndex() >= 0 ? optionId(activeIndex()) : null"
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
        <ul class="results" role="listbox" [id]="listId" [attr.aria-label]="label() + ' results'">
          @for (r of results(); track r.studentId; let i = $index) {
            <li role="option" [id]="optionId(i)" [attr.aria-selected]="i === activeIndex()" [class.active]="i === activeIndex()" data-option (mousedown)="$event.preventDefault()" (click)="choose(r)" (mouseenter)="activeIndex.set(i)">
              <span class="name">{{ r.name }}</span>
              <span class="meta">{{ r.admissionNumber }}<span aria-hidden="true"> · </span>{{ classText(r) }}@if (r.yearName) {<span aria-hidden="true"> · </span>{{ r.yearName }}}</span>
              <span class="tag">{{ r.label }}</span>
            </li>
          }
        </ul>
      }

      <p class="status" [id]="statusId" role="status" aria-live="polite" data-status>
        @if (state() === 'short') { Type at least {{ minLength }} characters of the name or admission number. }
        @else if (state() === 'loading') { Searching… }
        @else if (state() === 'none') { No student matches “{{ text().trim() }}”. }
        @else if (state() === 'error') { The search could not be done. Try again. }
        @else if (state() === 'results') { {{ results().length }} {{ results().length === 1 ? 'student' : 'students' }} found. Use the arrow keys and Enter. }
        @else if (picked(); as p) { Selected: {{ p.name }} ({{ p.admissionNumber }}), {{ classText(p) }}. }
      </p>
    </div>
  `,
})
export class StudentPickerComponent {
  private readonly search = inject(StudentSearchService);
  private readonly destroyRef = inject(DestroyRef);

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
  private readonly typed$ = new Subject<string>();

  /** The list is shown while the user is working in the box and there is something to show. */
  protected open(): boolean {
    return this.focused() && this.state() === 'results';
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
  }

  protected onInput(value: string): void {
    this.text.set(value);
    if (this.picked()) {
      this.picked.set(null);          // typing again drops the earlier choice
      this.selected.emit(null);
    }
    this.typed$.next(value);
  }

  protected onFocus(): void {
    this.focused.set(true);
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
      this.activeIndex.set((this.activeIndex() + 1) % n);
    } else if (e.key === 'ArrowUp') {
      if (this.state() !== 'results' || n === 0) return;
      e.preventDefault();
      this.activeIndex.set((this.activeIndex() - 1 + n) % n);
    } else if (e.key === 'Enter') {
      if (this.open() && this.activeIndex() >= 0) {
        e.preventDefault();
        this.choose(this.results()[this.activeIndex()]);
      }
    } else if (e.key === 'Escape') {
      if (this.open()) {
        e.preventDefault();
        this.state.set('idle');       // closes the list, keeps the text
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
    this.typed$.next('');
    if (emit && hadPick) this.selected.emit(null);
  }
}
