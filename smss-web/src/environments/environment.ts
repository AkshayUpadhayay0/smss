// Default (production build) environment. Set the real API URL before deploying.
export const environment = {
  production: true,
  /** Public origin of the marketing site (canonical URLs, sitemap, Open Graph). Set the real domain before deploying. */
  siteUrl: 'https://smss-erp.digital',
  apiUrl: 'https://api.smss-erp.digital',
  /** Notification Settings: due-soon days, extra overdue times, day cap, absent and notice app notifications. OFF until the API sends them. */
  parentPushSettings: false,
};
