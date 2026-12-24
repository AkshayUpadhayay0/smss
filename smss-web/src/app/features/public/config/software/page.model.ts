/**
 * One page under /software/. Each page's words are in its own file, so the sitemap can date each page from its own file.
 * Every claim must be true of the product today; a feature that is locked until SMSS switches it on is marked `paid`. No prices, figures or testimonials.
 */
export interface SoftwarePage {
  slug: 'school-erp' | 'fee-management' | 'attendance' | 'admissions' | 'report-cards' | 'bus-tracking';
  /** Short name: footer, breadcrumb and related links. */
  name: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  /** Set when the module is a paid one. */
  paid?: string;
  sections: { heading: string; text?: string; points?: string[] }[];
  faq: { question: string; answer: string }[];
  /** Other software pages to link to, each with the sentence that leads there. */
  related: { slug: SoftwarePage['slug']; text: string }[];
}
