import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnInit, computed, inject, output, signal } from '@angular/core';
import { FEATURES } from '../../../core/config/features';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { canAccess } from '../../../core/config/route-roles';
import { searchNav } from '../nav.config';
import { FeatureService } from '../../../core/services/feature.service';
import { AuthService } from '../../../core/services/auth.service';
import { YearContextService } from '../../../core/services/year-context.service';
import { Notice } from '../../../features/notices/models/notice.model';
import { NoticeService } from '../../../features/notices/services/notice.service';
import { publishedLabel, snippet } from '../../../features/notices/utils/notice-format';
import { SchoolService } from '../../../features/schools/services/school.service';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SecureImageComponent } from '../../../shared/components/secure-image/secure-image.component';

type MenuName = 'org' | 'notifications' | 'user';

/** How many unread notices the bell lists; the rest are one click away on My Notices. */
const BELL_LIMIT = 5;

@Component({
  selector: 'app-topbar',
  imports: [RouterLink, IconComponent, SecureImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './topbar.component.scss',
  templateUrl: './topbar.component.html',
})
export class TopbarComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly auth = inject(AuthService);
  private readonly features = inject(FeatureService);
  /** The viewing year: a selector (School Admin, Principal, Accountant only) and a chip whenever it is not the current year. */
  protected readonly year = inject(YearContextService);
  private readonly router = inject(Router);
  private readonly notices = inject(NoticeService);
  private readonly schoolApi = inject(SchoolService);
  private readonly destroyRef = inject(DestroyRef);

  readonly menuToggle = output<void>();

  /** Signed-in user's organization (their school) and identity, from the login session. */
  protected readonly org = computed(() => {
    const u = this.auth.user();
    return { name: u?.schoolName ?? u?.displayName ?? '', code: u?.schoolCode ?? u?.orgUserId ?? '', logoUrl: u?.logoUrl ?? null };
  });
  protected readonly user = computed(() => {
    const u = this.auth.user();
    // displayName is the person's name; the login ID is orgUserId.
    return { name: u?.displayName ?? '', role: u?.roles?.[0] ?? u?.userType ?? '' };
  });
  /** "My profile" is offered to employee logins only (the same role list as the /my-profile route, read from ROUTE_ROLES and not repeated). */
  protected readonly canSeeProfile = computed(() => this.profileLink() !== null);
  /** Where "My profile" goes: an employee's own record, or a Student's own (each route's roles are read from ROUTE_ROLES). */
  protected readonly profileLink = computed(() => {
    const roles = this.auth.user()?.roles ?? [];
    return ['/my-profile', '/my-student-profile'].find((r) => canAccess(r, roles)) ?? null;
  });
  /** Notices locked: no bell, and nothing is asked. */
  protected readonly noticesLocked = computed(() => this.features.isLocked(FEATURES.NOTICES));
  /** The bell: the unread count (shared with My Notices) and the latest unread notices, loaded when the dropdown opens. Only users of a school have notices. */
  protected readonly unreadCount = this.notices.unreadCount;
  protected readonly latestUnread = signal<Notice[]>([]);
  protected readonly bellLoaded = signal(false);
  protected readonly hasSchool = computed(() => !!this.auth.user()?.schoolId);
  protected readonly published = publishedLabel;
  protected readonly preview = (body: string) => snippet(body, 70);

  protected readonly openMenu = signal<MenuName | null>(null);
  protected readonly searchOpen = signal(false);
  protected readonly searchTerm = signal('');
  /** Pages this role can open that match what was typed (the same set the sidebar offers). */
  protected readonly searchHits = computed(() =>
    searchNav(this.searchTerm(), this.auth.currentUserRoles(), this.auth.hasEmployeeRecord(), 8, (route) => !this.features.isStaff() && this.features.isRouteLocked(route)),
  );

  protected onYearPick(event: Event): void {
    this.year.select((event.target as HTMLSelectElement).value);
  }

  protected onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  protected closeSearch(): void {
    this.searchOpen.set(false);
    this.searchTerm.set('');
  }

  /** Enter opens the best match. */
  protected openFirstHit(): void {
    const first = this.searchHits()[0];
    if (!first) return;
    this.closeSearch();
    void this.router.navigateByUrl(first.route);
  }

  ngOnInit(): void {
    if (!this.auth.user()?.schoolId) return;
    // The session holds the logo as it was at sign-in. Read the school's current name + logo (any role; the school comes from the token) so a logo
    // uploaded since, by the School Admin, shows for everyone of the school without signing in again. A failure keeps what the session has.
    this.schoolApi.getMyBrand().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (b) => this.auth.patchUser({ schoolName: b.schoolName, logoUrl: b.logoUrl ?? null }),
      error: () => undefined,
    });
    this.refreshUnread();
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refreshUnread());
  }

  protected logout(): void {
    this.openMenu.set(null);
    this.auth.logout().subscribe(() => void this.router.navigate(['/login']));
  }

  protected initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }

  protected toggle(menu: MenuName): void {
    this.openMenu.update((current) => (current === menu ? null : menu));
    if (menu === 'notifications' && this.openMenu() === 'notifications' && this.auth.user()?.schoolId) this.loadLatest();
  }

  private loadLatest(): void {
    this.bellLoaded.set(false);
    this.notices.my({ unreadOnly: true }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        this.latestUnread.set(list.slice(0, BELL_LIMIT));
        this.bellLoaded.set(true);
      },
      error: () => this.bellLoaded.set(true),
    });
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.openMenu.set(null);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.openMenu.set(null);
    this.closeSearch();
  }

  private refreshUnread(): void {
    if (!this.features.isLocked(FEATURES.NOTICES)) this.notices.refreshUnread();
  }
}
