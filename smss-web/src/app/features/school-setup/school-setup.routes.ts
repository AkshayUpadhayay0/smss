import { Route, Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import {
  EMPLOYEE_DEPARTMENT_CONFIG,
  EMPLOYEE_DESIGNATION_CONFIG,
  FEE_TYPE_CONFIG,
  SUBJECT_CONFIG,
} from './configs/school-lookups.config';
import { SchoolLookupConfig } from './models/school-lookup.model';

const lookupList = () => import('./pages/school-lookup-list/school-lookup-list.component').then((m) => m.SchoolLookupListComponent);

/** Each simple school-owned master is a config handed to the one generic list (bound to its `config` input). */
const lookup = (path: string, config: SchoolLookupConfig): Route => ({ path: `school-setup/${path}`, loadComponent: lookupList, data: { config } });

// Mounted at the root: /school-setup/...  School-owned records, as opposed to the global /masters lookups.
export const SCHOOL_SETUP_ROUTES: Routes = [
  { path: 'school-setup', pathMatch: 'full', redirectTo: 'school-setup/academic-year' },
  {
    path: 'school-setup/import-masters',
    loadComponent: () => import('./pages/import-masters/import-masters.component').then((m) => m.ImportMastersComponent),
  },
  {
    path: 'school-setup/academic-year',
    loadComponent: () => import('./pages/academic-year-list/academic-year-list.component').then((m) => m.AcademicYearListComponent),
  },
  {
    path: 'school-setup/academic-setup',
    loadComponent: () => import('./pages/academic-setup/academic-setup.component').then((m) => m.AcademicSetupComponent),
  },
  {
    path: 'school-setup/classes',
    loadComponent: () => import('./pages/class-list/class-list.component').then((m) => m.ClassListComponent),
  },
  {
    path: 'school-setup/sections',
    loadComponent: () => import('./pages/section-list/section-list.component').then((m) => m.SectionListComponent),
  },
  {
    path: 'school-setup/class-subjects',
    loadComponent: () => import('./pages/class-subject-mapping/class-subject-mapping.component').then((m) => m.ClassSubjectMappingComponent),
  },
  {
    path: 'school-setup/id-card',
    loadComponent: () => import('./pages/id-card-settings/id-card-settings.component').then((m) => m.IdCardSettingsComponent),
  },
  {
    path: 'school-setup/notifications',
    loadComponent: () => import('./pages/notification-settings/notification-settings.component').then((m) => m.NotificationSettingsComponent),
    canDeactivate: [unsavedChangesGuard], // asks before leaving with unsaved changes
  },
  {
    path: 'school-setup/document-types',
    loadComponent: () => import('./pages/document-type-list/document-type-list.component').then((m) => m.DocumentTypeListComponent),
  },
  // Fee Setup (its own sidebar group, mounted at /fee-setup): same generic list as the masters above
  { path: 'fee-setup', pathMatch: 'full', redirectTo: 'fee-setup/fee-types' },
  { path: 'fee-setup/fee-types', loadComponent: lookupList, data: { config: FEE_TYPE_CONFIG } },
  lookup('subjects', SUBJECT_CONFIG),
  lookup('employee-designations', EMPLOYEE_DESIGNATION_CONFIG),
  lookup('employee-departments', EMPLOYEE_DEPARTMENT_CONFIG),
];
