import { Routes } from '@angular/router';

// Mounted at the root inside the signed-in layout. Super Admin only: see '/school-registrations' in ROUTE_ROLES.
export const SCHOOL_REGISTRATIONS_ROUTES: Routes = [
  {
    path: 'school-registrations',
    loadComponent: () => import('./pages/registration-list/registration-list.component').then((m) => m.RegistrationListComponent),
  },
];
