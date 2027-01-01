import { useRouter, type Href } from 'expo-router';
import type { IconName } from '../../../components/Icon';
import { palette } from '../../../components/look/theme';
import { AppScreen, MenuRow, PageHeader } from '../../../components/look/ui';

const ITEMS: { title: string; subtitle: string; icon: IconName; route: string }[] = [
  { title: 'Import masters', subtitle: 'Ready-made classes, subjects and more', icon: 'download', route: 'setup-import' },
  { title: 'Academic years', subtitle: 'Current year, close, copy setup', icon: 'calendar', route: 'setup-years' },
  { title: 'This year’s classes', subtitle: 'Which classes and sections run, capacity', icon: 'layers', route: 'setup-offering' },
  { title: 'Classes and sections', subtitle: 'The school’s lists', icon: 'grid', route: 'setup-classes' },
  { title: 'Class subjects', subtitle: 'Subjects of each class, per year', icon: 'book-open', route: 'setup-class-subjects' },
  { title: 'Class teachers', subtitle: 'One per section, with history', icon: 'user-check', route: 'setup-teachers' },
  { title: 'Bell schedules', subtitle: 'Periods, breaks and who follows them', icon: 'clock', route: 'setup-schedules' },
  { title: 'Subjects', subtitle: 'What the school teaches', icon: 'book', route: 'setup-subjects' },
  { title: 'Departments', subtitle: 'For employees', icon: 'briefcase', route: 'setup-departments' },
  { title: 'Designations', subtitle: 'For employees', icon: 'user', route: 'setup-designations' },
  { title: 'Document types', subtitle: 'Collected from students and staff', icon: 'file-text', route: 'setup-documents' },
  { title: 'ID card', subtitle: 'Design, colours, signature', icon: 'credit-card', route: 'setup-id-card' },
  { title: 'Notifications', subtitle: 'Fee reminders and parent messages', icon: 'bell', route: 'setup-notifications' },
];

export function AdminSetupMenu() {
  const router = useRouter();
  return (
    <AppScreen header={<PageHeader back title="School Setup" subtitle="Years, classes and masters" />}>
      {ITEMS.map((i) => (
        <MenuRow key={i.route} title={i.title} subtitle={i.subtitle} icon={i.icon} color={palette.violet} onPress={() => router.push(`/(admin)/${i.route}` as Href)} />
      ))}
    </AppScreen>
  );
}
