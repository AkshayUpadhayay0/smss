import { useRouter, type Href } from 'expo-router';
import { createContext, useContext } from 'react';

/**
 * Whose data the student screens show. null (no provider): the signed-in student's own. A provider means a GUARDIAN is looking:
 * with a studentId the screens show that child, read only, from /api/Family; without one they are the family-wide pages (notices, calendar).
 */
export interface Source { studentId: string | null }
export const SourceContext = createContext<Source | null>(null);
export const useSource = () => useContext(SourceContext);
export const useChildId = () => useContext(SourceContext)?.studentId ?? null;

export type Page = 'home' | 'timetable' | 'homework' | 'marks' | 'notices' | 'profile' | 'attendance' | 'fees' | 'leave' | 'calendar' | 'report-cards' | 'id-card' | 'bus';
const TABS: readonly Page[] = ['timetable', 'homework', 'marks', 'notices'];

export function pagePath(source: Source | null, page: Page): string {
  if (source && !source.studentId) return page === 'home' ? '/(family)/(tabs)' : `/(family)/(tabs)/${page}`;
  const base = source ? `/(family)/child/${encodeURIComponent(source.studentId!)}` : '/(student)';
  if (page === 'home') return `${base}/(tabs)`;
  return TABS.includes(page) ? `${base}/(tabs)/${page}` : `${base}/${page}`;
}
export const noticePath = (source: Source | null, noticeId: number): string => `${source ? '/(family)' : '/(student)'}/notice/${noticeId}`;

export function useStudentNav() {
  const source = useSource();
  const router = useRouter();
  return {
    go: (page: Page) => router.navigate(pagePath(source, page) as Href),
    openNotice: (noticeId: number) => router.push(noticePath(source, noticeId) as Href),
  };
}
