import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as daily from '../../../api/adminDaily';
import type { Notice, NoticeAudience } from '../../../api/adminDaily';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { ErrorLine, LinkButton, Muted, useAdminAction } from './parts';
import { publishedText } from './rules';

const AUDIENCES: { value: NoticeAudience; label: string }[] = [
  { value: 'ALL', label: 'Everyone' },
  { value: 'STAFF', label: 'Staff' },
  { value: 'STUDENTS_GUARDIANS', label: 'Students & guardians' },
];
const audienceName = (a: string) => AUDIENCES.find((x) => x.value === a)?.label ?? a;

function NoticeForm({ notice, done }: { notice: Notice | null; done: () => void }) {
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(notice?.body ?? '');
  const [audience, setAudience] = useState<NoticeAudience | null>(notice?.audience ?? null);
  const [missing, setMissing] = useState<string | null>(null);
  const save = useAdminAction(() => daily.saveNotice(notice?.noticeId ?? null, { title: title.trim(), body: body.trim(), audience: audience! }));

  function submit() {
    if (!title.trim() || !body.trim() || !audience) return setMissing('Enter a title and message, and choose who it is for.');
    setMissing(null);
    save.mutate(undefined, { onSuccess: done });
  }

  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Title" maxLength={200} value={title} onChangeText={setTitle} />
      <Input label="Message" multiline maxLength={5000} showCount value={body} onChangeText={setBody} />
      <Select label="Send to" value={audience} onChange={setAudience} options={AUDIENCES} />
      <ErrorLine error={missing ?? save.error} />
      <Button title={notice ? 'Save notice' : 'Publish notice'} onPress={submit} loading={save.isPending} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminNotices() {
  const [audience, setAudience] = useState('');
  const [editing, setEditing] = useState<Notice | 'new' | null>(null);
  const close = useCallback(() => setEditing(null), []);
  useCloseOnBack(editing !== null, close);
  const list = useQuery({ queryKey: ['admin', 'notices', audience], queryFn: () => daily.getNotices(audience) });
  const remove = useAdminAction(daily.deleteNotice);

  return (
    <AppScreen header={<PageHeader back title="Notices" subtitle="Publish to staff or students" />} onRefresh={() => void list.refetch()}>
      {editing ? (
        <NoticeForm notice={editing === 'new' ? null : editing} done={close} />
      ) : (
        <>
          <Button title="New notice" icon="plus" onPress={() => setEditing('new')} />
          <Select label="Show" value={audience} onChange={setAudience} options={[{ value: '', label: 'All notices' }, ...AUDIENCES]} />
          <ErrorLine error={remove.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No notices', icon: 'bell' } : null}>
            {(list.data ?? []).map((n) => (
              <Panel key={n.noticeId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {n.title}
                </Text>
                <Muted>
                  {audienceName(n.audience)} · {publishedText(n.publishedAt)}
                </Muted>
                <Text variant="small">{n.body}</Text>
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <LinkButton title="Edit" onPress={() => setEditing(n)} />
                  <LinkButton title="Delete" color={palette.red} disabled={remove.isPending} onPress={() => confirm('Delete notice?', n.title, 'Delete', () => remove.mutate(n.noticeId))} />
                </View>
              </Panel>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}

export function AdminMyNotices() {
  const client = useQueryClient();
  const [openId, setOpenId] = useState<number | null>(null);
  const list = useQuery({ queryKey: ['admin', 'my-notices'], queryFn: daily.getMyNotices });

  // asking the server for a notice is what records it as read
  async function toggle(n: Notice) {
    setOpenId(openId === n.noticeId ? null : n.noticeId);
    if (openId === n.noticeId || n.isRead) return;
    try {
      await daily.openNotice(n.noticeId);
      await client.invalidateQueries({ queryKey: ['admin', 'my-notices'] });
      await client.invalidateQueries({ queryKey: ['admin', 'unread'] });
    } catch {
      // it stays marked as new; opening it again retries
    }
  }

  return (
    <AppScreen header={<PageHeader back title="My Notices" subtitle="Notice board" />} onRefresh={() => void list.refetch()}>
      <QueryState loading={list.isPending} error={list.data ? null : list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No notices', icon: 'bell' } : null}>
        {(list.data ?? []).map((n) => (
          <Pressable key={n.noticeId} onPress={() => void toggle(n)} accessibilityRole="button" accessibilityState={{ expanded: openId === n.noticeId }}>
            <Panel style={{ gap: 4 }}>
              <Text variant="body" weight={n.isRead ? 'medium' : 'bold'} color={palette.ink}>
                {n.title}
                {n.isRead ? '' : ' · New'}
              </Text>
              <Muted>{publishedText(n.publishedAt)}</Muted>
              <Text variant="small" numberOfLines={openId === n.noticeId ? undefined : 2}>
                {n.body}
              </Text>
            </Panel>
          </Pressable>
        ))}
      </QueryState>
    </AppScreen>
  );
}
