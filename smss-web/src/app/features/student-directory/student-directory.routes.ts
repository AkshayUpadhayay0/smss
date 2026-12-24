import { Routes } from '@angular/router';

// Mounted at the root: /student-directory and /student-directory/:studentId. Read-only; Admission Staff only (ROUTE_ROLES).
export const STUDENT_DIRECTORY_ROUTES: Routes = [
  {
    path: 'student-directory',
    loadComponent: () => import('./pages/directory-list/directory-list.component').then((m) => m.DirectoryListComponent),
  },
  {
    path: 'student-directory/:studentId',
    loadComponent: () => import('./pages/directory-profile/directory-profile.component').then((m) => m.DirectoryProfileComponent),
  },
];
