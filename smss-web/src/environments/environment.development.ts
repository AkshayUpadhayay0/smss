// Swapped in for `ng serve` / the development build via angular.json fileReplacements.
export const environment = {
  production: false,
  /** Public origin of the marketing site (canonical URLs, sitemap, Open Graph). Set the real domain before deploying. */
  siteUrl: 'http://localhost:4200',
  apiUrl: 'https://localhost:7037',
  parentPushSettings: true,
};