import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PublicSiteService } from '../../services/public-site.service';
import { ContactComponent } from './sections/contact.component';
import { FaqComponent } from './sections/faq.component';
import { FeaturesComponent } from './sections/features.component';
import { HeroComponent } from './sections/hero.component';
import { JourneyComponent } from './sections/journey.component';
import { ModulesComponent } from './sections/modules.component';
import { SchoolsSectionComponent } from './sections/schools.component';
import { SummaryComponent } from './sections/summary.component';

/** The home page, one component per section. Prerendered; what comes from the API (trial length, map) is added in the browser. */
@Component({
  selector: 'app-landing',
  imports: [HeroComponent, FeaturesComponent, ModulesComponent, JourneyComponent, SchoolsSectionComponent, SummaryComponent, FaqComponent, ContactComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: block; }',
  template: `
    <app-landing-hero [trialDays]="trialDays()" />
    <app-landing-features />
    <app-landing-modules />
    <app-landing-journey />
    <app-landing-schools />
    <app-landing-summary />
    <app-landing-faq />
    <app-landing-contact />
  `,
})
export class LandingComponent {
  private readonly site = inject(PublicSiteService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly trialDays = signal<number | null>(null);

  constructor() {
    afterNextRender(() =>
      this.site
        .trialDays()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (days) => this.trialDays.set(days), error: () => undefined }),
    );
  }
}
