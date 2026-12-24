import { Routes } from '@angular/router';
import { SITE_CONFIG } from '../../core/config/site.config';
import { publicGuard } from '../../core/guards/auth.guard';
import { SeoData } from '../../core/services/seo.service';
import { FREE_MODULES, paidNames } from './config/plans';
import { SOFTWARE_PAGES, SoftwarePage } from './config/software';
import { FREE_PAGE } from './pages/free-software/free-software.content';

const abs = (path: string) => SITE_CONFIG.url + path;

const organization = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_CONFIG.name,
  legalName: SITE_CONFIG.legalName,
  url: abs('/'),
  logo: abs('/smss-logo.png'),
  email: SITE_CONFIG.email,
  telephone: SITE_CONFIG.phone,
  contactPoint: [{ '@type': 'ContactPoint', contactType: 'sales', email: SITE_CONFIG.email, telephone: SITE_CONFIG.phone, areaServed: 'IN', availableLanguage: ['en'] }],
  ...(SITE_CONFIG.social.length ? { sameAs: SITE_CONFIG.social.map((s) => s.url) } : {}),
};

const softwareApplication = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: SITE_CONFIG.name,
  description: SITE_CONFIG.description,
  url: abs('/'),
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web',
  publisher: { '@type': 'Organization', name: SITE_CONFIG.name, url: abs('/') },
};

/** A price of 0 for the free modules only: the paid ones are named as not part of the offer (they have no published price). */
const freeOffer = {
  ...softwareApplication,
  url: abs(FREE_PAGE.path),
  offers: {
    '@type': 'Offer',
    name: `${SITE_CONFIG.name} core modules`,
    price: '0',
    priceCurrency: 'INR',
    description: `Free: ${FREE_MODULES.map((m) => m.name).join(', ')}. Not included: ${paidNames()} are paid modules, and WhatsApp message charges are separate.`,
  },
};

const seo = (data: SeoData): { seo: SeoData } => ({ seo: { index: true, ...data } });

const crumb = (position: number, name: string, path: string) => ({ '@type': 'ListItem', position, name, item: abs(path) });

/** Matches the breadcrumb shown on the page: Home > School ERP > this page. */
function breadcrumbs(page: SoftwarePage) {
  const trail = [{ name: 'Home', path: '/' }];
  if (page.slug !== 'school-erp') trail.push({ name: 'School ERP', path: '/software/school-erp' });
  trail.push({ name: page.name, path: `/software/${page.slug}` });
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map((t, i) => crumb(i + 1, t.name, t.path)) };
}

const softwareRoutes: Routes = SOFTWARE_PAGES.map((page) => ({
  path: `software/${page.slug}`,
  loadComponent: () => import('./pages/software/software-page.component').then((m) => m.SoftwarePageComponent),
  data: { page, ...seo({ title: page.title, description: page.description, path: `/software/${page.slug}`, jsonLd: [breadcrumbs(page)] }) },
}));

/**
 * The public marketing site, inside the public layout. Mounted at the root by app.routes.ts, BEFORE the signed-in app.
 * Keep the paths in step with app.routes.server.ts (prerender list) and public/sitemap.xml.
 */
export const PUBLIC_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    // A signed-in user opening "/" goes straight to their dashboard
    canActivate: [publicGuard],
    loadComponent: () => import('./pages/landing/landing.component').then((m) => m.LandingComponent),
    data: seo({
      title: `${SITE_CONFIG.name} | School Management System for Admissions, Attendance, Exams and Fees`,
      description: SITE_CONFIG.description,
      path: '/',
      jsonLd: [organization, softwareApplication],
    }),
  },
  {
    path: 'contact',
    loadComponent: () => import('./pages/form-page.component').then((m) => m.FormPageComponent),
    data: {
      type: 'CONTACT',
      ...seo({ title: `Contact Us | ${SITE_CONFIG.name}`, description: `Questions about ${SITE_CONFIG.name}? Send us a message and we will reply by email.`, path: '/contact' }),
    },
  },
  {
    path: 'request-demo',
    loadComponent: () => import('./pages/form-page.component').then((m) => m.FormPageComponent),
    data: {
      type: 'DEMO',
      ...seo({ title: `Request a Demo | ${SITE_CONFIG.name}`, description: `Book a walkthrough of ${SITE_CONFIG.name} for your school. Tell us about your school and a time that suits you.`, path: '/request-demo' }),
    },
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register.component').then((m) => m.RegisterComponent),
    data: { ...seo({ title: `Register Your School | ${SITE_CONFIG.name}`, description: `Set up your school on ${SITE_CONFIG.name}. Fill in a short form, confirm your email and sign in.`, path: '/register' }) },
  },
  ...softwareRoutes,
  {
    path: FREE_PAGE.path.slice(1),
    loadComponent: () => import('./pages/free-software/free-software.component').then((m) => m.FreeSoftwarePageComponent),
    data: seo({
      title: FREE_PAGE.title,
      description: FREE_PAGE.description,
      path: FREE_PAGE.path,
      jsonLd: [
        freeOffer,
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [crumb(1, 'Home', '/'), crumb(2, FREE_PAGE.name, FREE_PAGE.path)] },
      ],
    }),
  },
  {
    path: 'privacy-policy',
    loadComponent: () => import('./pages/privacy-policy.component').then((m) => m.PrivacyPolicyComponent),
    data: { ...seo({ title: `Privacy Policy | ${SITE_CONFIG.name}`, description: `How ${SITE_CONFIG.name} handles personal information on its website and mobile app, including driver live location.`, path: '/privacy-policy' }) },
  },
  {
    path: 'terms',
    loadComponent: () => import('./pages/legal-page.component').then((m) => m.LegalPageComponent),
    data: { kind: 'terms', ...seo({ title: `Terms of Use | ${SITE_CONFIG.name}`, description: `The terms for using the ${SITE_CONFIG.name} website.`, path: '/terms' }) },
  },
];
