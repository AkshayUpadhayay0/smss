import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { featureGuard } from './core/guards/feature.guard';
import { roleGuard } from './core/guards/role.guard';
import { setupGuard } from './core/guards/setup.guard';

// Feature route files are mounted at the ROOT path (e.g. /schools, /masters/board-type).
export const routes: Routes = [
  // Public marketing site (/, /contact, /request-demo, /privacy-policy, /terms) in its own header + footer layout.
  // Must come first: otherwise the empty-path auth layout below matches "/" and renders an empty card.
  // A URL none of its children match falls through to the branches below.
  {
    path: '',
    loadComponent: () => import('./features/public/layout/public-layout.component').then((m) => m.PublicLayoutComponent),
    loadChildren: () => import('./features/public/public.routes').then((m) => m.PUBLIC_ROUTES),
  },

  // Auth layout branch: centered card, no sidebar
  {
    path: '',
    loadComponent: () => import('./layouts/auth-layout/auth-layout.component').then((m) => m.AuthLayoutComponent),
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },

  // Parent shell: its own minimal navigation, no staff sidebar. Signed-in users only; the roleGuard (ROUTE_ROLES, fail closed) lets only a Guardian in.
  {
    path: 'family',
    canActivate: [authGuard],
    canActivateChild: [roleGuard, featureGuard],
    loadComponent: () => import('./features/family/layout/parent-layout.component').then((m) => m.ParentLayoutComponent),
    loadChildren: () => import('./features/family/family.routes').then((m) => m.FAMILY_ROUTES),
  },

  // Main layout branch: sidebar + topbar. Everything inside requires a signed-in user.
  {
    path: '',
    canActivate: [authGuard],
    canActivateChild: [roleGuard, featureGuard, setupGuard], // per-page role check, feature lock + unfinished-setup redirect, re-run on every child navigation
    loadComponent: () => import('./layouts/main-layout/main-layout.component').then((m) => m.MainLayoutComponent),
    children: [
      { path: '', loadChildren: () => import('./features/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES) },
      { path: '', loadChildren: () => import('./features/schools/schools.routes').then((m) => m.SCHOOLS_ROUTES) },
      { path: '', loadChildren: () => import('./features/enquiries/enquiries.routes').then((m) => m.ENQUIRIES_ROUTES) },
      { path: '', loadChildren: () => import('./features/school-registrations/school-registrations.routes').then((m) => m.SCHOOL_REGISTRATIONS_ROUTES) },
      { path: '', loadChildren: () => import('./features/subscriptions/subscriptions.routes').then((m) => m.SUBSCRIPTIONS_ROUTES) },
      { path: '', loadChildren: () => import('./features/company-finance/company-finance.routes').then((m) => m.COMPANY_FINANCE_ROUTES) },
      { path: '', loadChildren: () => import('./features/school-profile/school-profile.routes').then((m) => m.SCHOOL_PROFILE_ROUTES) },
      { path: '', loadChildren: () => import('./features/admissions/admissions.routes').then((m) => m.ADMISSIONS_ROUTES) },
      { path: '', loadChildren: () => import('./features/guardians/guardians.routes').then((m) => m.GUARDIANS_ROUTES) },
      { path: '', loadChildren: () => import('./features/promotion/promotion.routes').then((m) => m.PROMOTION_ROUTES) },
      { path: '', loadChildren: () => import('./features/transfer-certificates/transfer-certificates.routes').then((m) => m.TRANSFER_CERTIFICATE_ROUTES) },
      { path: '', loadChildren: () => import('./features/student-leaving/student-leaving.routes').then((m) => m.STUDENT_LEAVING_ROUTES) },
      { path: '', loadChildren: () => import('./features/student-documents/student-documents.routes').then((m) => m.STUDENT_DOCUMENTS_ROUTES) },
      { path: '', loadChildren: () => import('./features/student-onboarding/student-onboarding.routes').then((m) => m.STUDENT_ONBOARDING_ROUTES) },
      { path: '', loadChildren: () => import('./features/student-directory/student-directory.routes').then((m) => m.STUDENT_DIRECTORY_ROUTES) },
      // after student-onboarding: '/students/onboard-existing' must match before '/students/:studentId'
      { path: '', loadChildren: () => import('./features/students/students.routes').then((m) => m.STUDENTS_ROUTES) },
      { path: '', loadChildren: () => import('./features/school-setup/school-setup.routes').then((m) => m.SCHOOL_SETUP_ROUTES) },
      { path: '', loadChildren: () => import('./features/transport/transport.routes').then((m) => m.TRANSPORT_ROUTES) },
      { path: '', loadChildren: () => import('./features/fee-setup/fee-setup.routes').then((m) => m.FEE_SETUP_ROUTES) },
      { path: '', loadChildren: () => import('./features/fee-reports/fee-reports.routes').then((m) => m.FEE_REPORTS_ROUTES) },
      { path: '', loadChildren: () => import('./features/inventory/inventory.routes').then((m) => m.INVENTORY_ROUTES) },
      { path: '', loadChildren: () => import('./features/employees/employees.routes').then((m) => m.EMPLOYEES_ROUTES) },
      { path: '', loadChildren: () => import('./features/finance/finance.routes').then((m) => m.SCHOOL_FINANCE_ROUTES) },
      { path: '', loadChildren: () => import('./features/attendance/attendance.routes').then((m) => m.ATTENDANCE_ROUTES) },
      { path: '', loadChildren: () => import('./features/calendar/calendar.routes').then((m) => m.CALENDAR_ROUTES) },
      { path: '', loadChildren: () => import('./features/assessments/assessments.routes').then((m) => m.ASSESSMENTS_ROUTES) },
      { path: '', loadChildren: () => import('./features/homework/homework.routes').then((m) => m.HOMEWORK_ROUTES) },
      { path: '', loadChildren: () => import('./features/notices/notices.routes').then((m) => m.NOTICES_ROUTES) },
      { path: '', loadChildren: () => import('./features/leave/leave.routes').then((m) => m.LEAVE_ROUTES) },
      { path: '', loadChildren: () => import('./features/timetable/timetable.routes').then((m) => m.TIMETABLE_ROUTES) },
      { path: '', loadChildren: () => import('./features/examinations/examinations.routes').then((m) => m.EXAMINATIONS_ROUTES) },
      { path: '', loadChildren: () => import('./features/masters/masters.routes').then((m) => m.MASTERS_ROUTES) },
      { path: 'feature-locked', loadComponent: () => import('./features/feature-locked/feature-locked.component').then((m) => m.FeatureLockedComponent) },
      {
        path: 'change-password',
        loadComponent: () => import('./features/auth/change-password/change-password.component').then((m) => m.ChangePasswordComponent),
      },
      // Throwaway: remove once the look & feel is approved.
      {
        path: 'dev/components-preview',
        loadComponent: () => import('./dev/components-preview/components-preview.component').then((m) => m.ComponentsPreviewComponent),
      },
    ],
  },

  { path: '**', redirectTo: 'dashboard' },
];
