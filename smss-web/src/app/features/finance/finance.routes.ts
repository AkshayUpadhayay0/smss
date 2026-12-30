import { Routes } from '@angular/router';

// School finance (the school's own money; the Super Admin's company finance is a separate feature). Mounted at the root.
export const SCHOOL_FINANCE_ROUTES: Routes = [
  {
    path: 'finance/reports',
    loadComponent: () => import('./pages/finance-reports-page/finance-reports-page.component').then((m) => m.FinanceReportsPageComponent),
  },
  {
    path: 'finance/vehicle-earnings',
    loadComponent: () => import('./pages/vehicle-earnings-page/vehicle-earnings-page.component').then((m) => m.VehicleEarningsPageComponent),
  },
  {
    path: 'finance/transactions',
    loadComponent: () => import('./pages/transactions-page/transactions-page.component').then((m) => m.TransactionsPageComponent),
  },
  {
    path: 'finance/cash-book',
    loadComponent: () => import('./pages/cash-book-page/cash-book-page.component').then((m) => m.CashBookPageComponent),
  },
  {
    path: 'finance/expenses',
    data: { kind: 'EXPENSE' },
    loadComponent: () => import('./pages/finance-book-page/finance-book-page.component').then((m) => m.FinanceBookPageComponent),
  },
  {
    path: 'finance/income',
    data: { kind: 'INCOME' },
    loadComponent: () => import('./pages/finance-book-page/finance-book-page.component').then((m) => m.FinanceBookPageComponent),
  },
  {
    path: 'finance/payroll',
    loadComponent: () => import('./pages/payroll-page/payroll-page.component').then((m) => m.PayrollPageComponent),
  },
];
