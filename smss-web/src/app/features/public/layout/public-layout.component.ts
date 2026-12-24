import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SITE_CONFIG } from '../../../core/config/site.config';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PUBLIC_NAV } from '../config/landing.content';
import { SOFTWARE_PAGES } from '../config/software';

/** Announcement bar, header and footer around every public page. Separate from the signed-in app's layout. */
@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./public-layout.component.scss', './public-footer.scss'],
  template: `
    <a class="skip" href="#main">Skip to main content</a>

    <p class="announcement">
      One connected platform for your school community <a routerLink="/" fragment="features">Explore SMSS <span aria-hidden="true">↗</span></a>
    </p>

    <header class="header">
      <div class="lp-wrap bar">
        <a class="brand" routerLink="/" aria-label="SMSS home">
          <span class="mark" aria-hidden="true">S</span>
          <span>smss<span class="dot">.</span><small>SCHOOL MANAGEMENT</small></span>
        </a>

        <nav class="nav" aria-label="Main navigation" [class.open]="menuOpen()" id="primary-nav">
          @for (link of nav; track link.label) {
            <a [routerLink]="link.route" [fragment]="link.fragment" (click)="menuOpen.set(false)">{{ link.label }}</a>
          }
          <a class="sign-in" routerLink="/login" (click)="menuOpen.set(false)">Sign in</a>
          <a class="lp-btn lp-btn-line" routerLink="/request-demo" (click)="menuOpen.set(false)">Request a demo</a>
        </nav>

        <a class="lp-btn lp-btn-dark register" routerLink="/register" (click)="menuOpen.set(false)">Register free</a>

        <button type="button" class="burger" aria-controls="primary-nav" [attr.aria-expanded]="menuOpen()" (click)="menuOpen.set(!menuOpen())">
          <app-icon [name]="menuOpen() ? 'x' : 'menu'" [size]="24" />
          <span class="sr-only">{{ menuOpen() ? 'Close menu' : 'Open menu' }}</span>
        </button>
      </div>
    </header>

    <main id="main" tabindex="-1">
      <router-outlet />
    </main>

    <footer class="footer">
      <div class="lp-wrap grid">
        <div>
          <a class="brand" routerLink="/" aria-label="SMSS home">
            <span class="mark" aria-hidden="true">S</span>
            <span>smss<span class="dot">.</span><small>SCHOOL MANAGEMENT</small></span>
          </a>
          <p>{{ site.description }}</p>
        </div>

        <nav aria-label="Footer navigation">
          <h2>Explore</h2>
          <ul>
            @for (link of nav; track link.label) {
              <li><a [routerLink]="link.route" [fragment]="link.fragment">{{ link.label }}</a></li>
            }
            <li><a routerLink="/register">Register free</a></li>
            <li><a routerLink="/free-school-management-software">Free to start</a></li>
            <li><a routerLink="/request-demo">Request a demo</a></li>
            <li><a routerLink="/login">Sign in</a></li>
          </ul>
        </nav>

        <nav aria-label="Software">
          <h2>Software</h2>
          <ul>
            @for (p of software; track p.slug) {
              <li><a [routerLink]="['/software', p.slug]">{{ p.name }}</a></li>
            }
          </ul>
        </nav>

        <div>
          <h2>Contact</h2>
          <ul>
            <li><app-icon name="mail" [size]="16" /><a [href]="'mailto:' + site.email">{{ site.email }}</a></li>
            <li><app-icon name="phone" [size]="16" /><a [href]="'tel:' + site.phoneHref">{{ site.phone }}</a></li>
            <li><app-icon name="map-pin" [size]="16" /><span>{{ site.address }}</span></li>
          </ul>
        </div>
      </div>
      <div class="lp-wrap legal">
        <span>&copy; {{ site.year }} {{ site.legalName }}. All rights reserved.</span>
        <span>Made for better-run schools.</span>
        <nav aria-label="Legal"><a routerLink="/privacy-policy">Privacy Policy</a> · <a routerLink="/terms">Terms of Use</a></nav>
      </div>
    </footer>
  `,
})
export class PublicLayoutComponent {
  protected readonly site = SITE_CONFIG;
  protected readonly nav = PUBLIC_NAV;
  protected readonly software = SOFTWARE_PAGES;
  protected readonly menuOpen = signal(false);

  constructor() {
    // A page change closes the mobile menu
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));
  }
}
