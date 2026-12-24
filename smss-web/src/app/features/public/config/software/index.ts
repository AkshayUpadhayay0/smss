import { ADMISSIONS } from './admissions';
import { ATTENDANCE } from './attendance';
import { BUS_TRACKING } from './bus-tracking';
import { FEE_MANAGEMENT } from './fee-management';
import { SoftwarePage } from './page.model';
import { REPORT_CARDS } from './report-cards';
import { SCHOOL_ERP } from './school-erp';

export type { SoftwarePage } from './page.model';

/** A new page here also needs its path in app.routes.server.ts and in PUBLIC_PATHS (scripts/seo-files.mjs). */
export const SOFTWARE_PAGES: SoftwarePage[] = [SCHOOL_ERP, FEE_MANAGEMENT, ATTENDANCE, ADMISSIONS, REPORT_CARDS, BUS_TRACKING];
