import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as admin from '../../api/admin';
import { getAdmissionSummary } from '../../api/admission';
import { useSession } from '../../auth/session';

// The cache is cleared on sign-in / sign-out, so the keys need no user id.
export const adminKeys = { dashboard: ['admin', 'dashboard'] as const, whatsApp: ['admin', 'whatsapp'] as const, school: ['admin', 'school'] as const };

export const useSchoolAdminDashboard = () => useQuery({ queryKey: adminKeys.dashboard, queryFn: admin.getSchoolAdminDashboard });
export const useAdmissionSummary = (enabled = true) => useQuery({ queryKey: ['admin', 'admission-summary'], queryFn: getAdmissionSummary, enabled });

/** The server's "today" on the screens Admission Staff share: each role may read only its own dashboard. */
export function useServerToday(): string | undefined {
  const staff = useSession().role === 'ADMISSION_STAFF';
  const admission = useAdmissionSummary(staff);
  const school = useQuery({ queryKey: adminKeys.dashboard, queryFn: admin.getSchoolAdminDashboard, enabled: !staff });
  return (staff ? admission : school).data?.today;
}
export const useWhatsAppUsage = () => useQuery({ queryKey: adminKeys.whatsApp, queryFn: admin.getWhatsAppUsage });
// always read again when the form opens: a save replaces the whole record, so it must start from the server's current one
export const useMySchool = () => useQuery({ queryKey: adminKeys.school, queryFn: admin.getMySchool, staleTime: 0, gcTime: 0, refetchOnReconnect: false });

export function useUpdateMySchool() {
  const client = useQueryClient();
  return useMutation({ mutationFn: admin.updateMySchool, onSuccess: () => client.invalidateQueries({ queryKey: adminKeys.school }) });
}
