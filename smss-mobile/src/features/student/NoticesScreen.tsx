import { Chip } from '../../components/Chip';
import { palette } from '../../components/look/theme';
import { AppScreen } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { formatFull } from '../../lib/dates';
import { useNotices } from './queries';
import { useSource, useStudentNav } from './source';
import { EmptyPanel, Line, StudentHeader } from './ui';

export function StudentNotices() {
  const { openNotice } = useStudentNav();
  const guardian = !!useSource();
  const notices = useNotices();
  const list = notices.data ?? []; // the API returns most recently published first
  const unread = list.filter((n) => !n.isRead).length;

  return (
    <AppScreen header={<StudentHeader title={guardian ? 'Notices' : 'My notices'} subtitle={unread > 0 ? `${unread} unread` : null} />} onRefresh={() => void notices.refetch()} refreshing={notices.isRefetching}>
      <QueryState loading={notices.isPending} error={notices.error} onRetry={() => void notices.refetch()}>
        {list.length === 0 ? <EmptyPanel title="No notices" message="Notices from your school will show up here." /> : null}
        {list.map((n) => (
          <Line
            key={n.noticeId}
            icon="bell"
            color={n.isRead ? palette.grey : palette.orange}
            title={n.title}
            subtitle={[formatFull(n.publishedAt), n.createdByName].filter(Boolean).join(' · ')}
            right={n.isRead ? undefined : <Chip label="New" tone="primary" />}
            onPress={() => openNotice(n.noticeId)}
          />
        ))}
      </QueryState>
    </AppScreen>
  );
}
