import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SITE_CONFIG } from '../../../../../core/config/site.config';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { EnquiryFormComponent } from '../../../components/enquiry-form/enquiry-form.component';

/** The closing section, with the same demo request form (and rules) as /request-demo. */
@Component({
  selector: 'app-landing-contact',
  imports: [IconComponent, EnquiryFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="contact" class="band" aria-labelledby="contact-title">
      <div class="lp-wrap panel">
        <div class="intro">
          <p class="lp-eyebrow">Let's make school life simpler</p>
          <h2 id="contact-title" class="lp-h2">See what a more connected school feels like.</h2>
          <p class="lead">Tell us a little about your school. Our team will help you explore the SMSS platform.</p>
          <ul>
            <li><app-icon name="mail" [size]="16" /><a [href]="'mailto:' + site.email">{{ site.email }}</a></li>
            <li><app-icon name="phone" [size]="16" /><a [href]="'tel:' + site.phoneHref">{{ site.phone }}</a></li>
            <li><app-icon name="map-pin" [size]="16" /><span>{{ site.address }}</span></li>
          </ul>
        </div>
        <div class="form">
          <h3>Request a personal demo</h3>
          <app-enquiry-form type="DEMO" />
        </div>
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .band { padding-block: 5rem; background: #222741; scroll-margin-top: 80px; }
    .panel { display: grid; grid-template-columns: 0.8fr 1.2fr; gap: clamp(2rem, 6vw, 5rem); align-items: start; }
    .intro, .intro .lp-h2 { color: #fff; }
    .intro .lp-eyebrow { color: #bdb7ff; }
    .lead { margin: 0; line-height: 1.8; color: #c3c9da; }
    ul { display: grid; gap: 0.75rem; margin: 1.8rem 0 0; padding: 0; list-style: none; font-size: 0.875rem; color: #e1e4f2; }
    li { display: flex; align-items: center; gap: 0.6rem; }
    li a { color: inherit; }
    li a:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
    .form { min-width: 0; padding: clamp(1.25rem, 3vw, 2rem); border-radius: 14px; background: #fff; color: var(--lp-ink); box-shadow: 0 20px 55px #10142b45; }
    h3 { margin: 0 0 1.25rem; font-size: 1.2rem; }
    @media (max-width: 860px) { .panel { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class ContactComponent {
  protected readonly site = SITE_CONFIG;
}
