import { useRouter, type Href } from 'expo-router';
import type { IconName } from '../../../components/Icon';
import { palette } from '../../../components/look/theme';
import { AppScreen, MenuRow, PageHeader } from '../../../components/look/ui';
import { Heading } from '../people/parts';

const SETUP: { title: string; subtitle: string; icon: IconName; route: string }[] = [
  { title: 'Grade scales', subtitle: 'How a percentage becomes a grade', icon: 'bar-chart', route: 'exam-scales' },
  { title: 'Activity areas', subtitle: 'Discipline, art, music and so on', icon: 'star', route: 'exam-areas' },
  { title: 'Report schemes', subtitle: 'Terms, exams, subjects and pass rules', icon: 'layers', route: 'exam-schemes' },
  { title: 'Report card settings', subtitle: 'Colours, design and signature', icon: 'sliders', route: 'exam-settings' },
  { title: 'Exam schedule', subtitle: 'When each exam is held', icon: 'calendar', route: 'exam-schedule' },
];
const RESULTS: typeof SETUP = [
  { title: 'Marks entry', subtitle: 'Enter, submit and accept marks', icon: 'edit-3', route: 'exam-marks' },
  { title: 'Class report', subtitle: 'Completeness, remarks and term lock', icon: 'clipboard', route: 'exam-class-report' },
  { title: 'Results and publish', subtitle: 'Report cards', icon: 'award', route: 'exam-results' },
];

export function AdminExamsMenu() {
  const router = useRouter();
  const rows = (items: typeof SETUP) =>
    items.map((i) => <MenuRow key={i.route} title={i.title} subtitle={i.subtitle} icon={i.icon} color={palette.violet} onPress={() => router.push(`/(admin)/${i.route}` as Href)} />);
  return (
    <AppScreen header={<PageHeader back title="Examinations" subtitle="Marks and report cards" />}>
      <Heading>Marks and results</Heading>
      {rows(RESULTS)}
      <Heading>Set up</Heading>
      {rows(SETUP)}
    </AppScreen>
  );
}
