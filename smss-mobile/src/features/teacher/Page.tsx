import type { ReactNode } from 'react';
import { AppScreen, PageHeader } from '../../components/look/ui';

/** Every teacher page but Home: the gradient header with a back button (to where the teacher came from, else Home) over the scrolling body. */
export function Page({ title, subtitle, onBack, onRefresh, refreshing, footer, children }: {
  title: string;
  subtitle?: string | null;
  onBack?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <AppScreen header={<PageHeader back title={title} subtitle={subtitle} onBack={onBack} />} onRefresh={onRefresh} refreshing={refreshing} footer={footer}>
      {children}
    </AppScreen>
  );
}
