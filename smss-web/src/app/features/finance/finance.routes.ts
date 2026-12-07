import { Routes } from '@angular/router';

// School finance (the school's own money; the Super Admin's company finance is a separate feature). Mounted at the root.
export const SCHOOL_FINANCE_ROUTES: Routes = [
  {
    path: 'finance/payroll',
    loadComponent: () => import('./pages/payroll-page/payroll-page.component').then((m) => m.PayrollPageComponent),
  },
];
