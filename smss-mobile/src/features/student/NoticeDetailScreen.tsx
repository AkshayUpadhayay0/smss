import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { QueryState } from '../../components/QueryState';
import { AppScreen, Panel } from '../../components/look/ui';
import { Text } from '../../components/Text';
import * as family from '../../api/family';
import { getNotice } from '../../api/student';
import { toNotice } from '../family/adapt';
import { familyKeys } from '../family/queries';
import { formatFull } from '../../lib/dates';
import { studentKeys } from './queries';
import { useSource } from './source';
import { StudentHeader } from './ui';

/**
 * Opening a notice is ONE call: GET /api/Notice/{id}. The API marks it read as part of that GET, so there is no separate mark-read request.
 * Afterwards the list, the bell count and the dashboard are refreshed. gcTime/staleTime 0: every open really hits the server.
 */
export function NoticeDetail() {
  const client = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const noticeId = Number(id);
  const guardian = !!useSource();

  const notice = useQuery({
    queryKey: [guardian ? 'family' : 'student', 'notice', noticeId],
    queryFn: async () => (guardian ? toNotice(await family.getNotice(noticeId)) : getNotice(noticeId)),
    enabled: Number.isInteger(noticeId) && noticeId > 0,
    staleTime: 0,
    gcTime: 0,
  });

  const loaded = notice.isSuccess;
  useEffect(() => {
    if (!loaded) return;
    for (const queryKey of guardian ? [familyKeys.notices, familyKeys.unread] : [studentKeys.notices, studentKeys.unread, studentKeys.dashboard]) void client.invalidateQueries({ queryKey });
  }, [loaded, client, guardian]);

  const n = notice.data;
  return (
    <AppScreen header={<StudentHeader title="Notice" />} onRefresh={() => void notice.refetch()} refreshing={notice.isRefetching}>
      <QueryState loading={notice.isPending && notice.fetchStatus !== 'idle'} error={notice.error} onRetry={() => void notice.refetch()} skeletons={1}>
        {n ? (
          <Panel style={{ gap: 8 }}>
            <Text variant="title">{n.title}</Text>
            <Text variant="small">
              {formatFull(n.publishedAt)}
              {n.createdByName ? ` · ${n.createdByName}` : ''}
            </Text>
            <Text variant="body" selectable>
              {n.body}
            </Text>
          </Panel>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
