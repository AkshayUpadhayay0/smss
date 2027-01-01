import { Redirect, useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSession } from '../../auth/session';
import { AppScreen, MenuRow, PageHeader } from '../../components/look/ui';
import { WHO } from './rules';

export function RoleScreen() {
  const { status } = useSession();
  const router = useRouter();
  if (status !== 'signedOut') return <Redirect href="/" />;
  return (
    <AppScreen header={<PageHeader back title="Who is logging in?" subtitle="Choose your role to continue" />}>
      <StatusBar style="light" />
      {WHO.map((w) => (
        <MenuRow key={w.key} title={w.title} subtitle={w.subtitle} icon={w.icon} color={w.color} onPress={() => router.push({ pathname: '/sign-in', params: { who: w.key } })} />
      ))}
      <MenuRow title="Register School" subtitle="New school? Start here" icon="plus-circle" color="#6D28D9" onPress={() => router.push('/register' as Href)} />
    </AppScreen>
  );
}
