// The public (prerendered, indexed) pages. Keep in step with PUBLIC_ROUTES and src/app/app.routes.server.ts.
// `sources` are the files (relative to smss-web) that hold the page's words: the sitemap's lastmod is their last commit date.
const P = 'src/app/features/public';
const software = (slug) => ({ path: `/software/${slug}`, sources: [`${P}/config/software/${slug}.ts`] });

export const PUBLIC_PAGES = [
  { path: '/', sources: [`${P}/pages/landing`, `${P}/config/landing.content.ts`] },
  { path: '/contact', sources: [`${P}/pages/form-page.component.ts`, `${P}/components/enquiry-form`] },
  { path: '/request-demo', sources: [`${P}/pages/form-page.component.ts`, `${P}/components/enquiry-form`] },
  { path: '/register', sources: [`${P}/pages/register`] },
  { path: '/free-school-management-software', sources: [`${P}/pages/free-software`, `${P}/config/plans.ts`] },
  { path: '/software/school-erp', sources: [`${P}/config/software/school-erp.ts`, `${P}/config/plans.ts`] },
  software('fee-management'),
  software('attendance'),
  software('admissions'),
  software('report-cards'),
  software('bus-tracking'),
  { path: '/privacy-policy', sources: [`${P}/pages/privacy-policy.component.ts`] },
];

// Prerendered but kept out of search (noindex, not in the sitemap) until their words are final.
export const NOINDEX_PATHS = ['/terms'];

export const PUBLIC_PATHS = PUBLIC_PAGES.map((p) => p.path);
