import { useState } from 'react';
import { Image } from 'react-native';
import { AppScreen, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Segmented } from '../../components/Segmented';
import { ID_CARD_PDF } from '../../api/student';
import { useIdCard } from './queries';
import { DownloadButton, StudentHeader } from './ui';

/** The school's own card design, drawn by the server: the app only shows the two pictures and downloads the PDF. */
export function StudentIdCard() {
  const card = useIdCard();
  const [face, setFace] = useState<'front' | 'back'>('front');
  const [ratio, setRatio] = useState(0.63);
  const png = face === 'front' ? card.data?.frontPng : card.data?.backPng;
  return (
    <AppScreen header={<StudentHeader title="My ID card" subtitle="Front and back" />} onRefresh={() => void card.refetch()} refreshing={card.isRefetching}>
      <QueryState loading={card.isPending} error={card.error} onRetry={() => void card.refetch()} skeletons={1}>
        <Segmented value={face} onChange={setFace} options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} />
        <Panel>
          {png ? (
            <Image
              source={{ uri: `data:image/png;base64,${png}` }}
              style={{ width: '100%', aspectRatio: ratio }}
              resizeMode="contain"
              onLoad={(e) => {
                const { width, height } = e.nativeEvent.source;
                if (width && height) setRatio(width / height);
              }}
              accessibilityLabel={`${face} of your ID card`}
            />
          ) : null}
        </Panel>
        <DownloadButton title="Download ID card" path={ID_CARD_PDF} fileName="id-card.pdf" />
      </QueryState>
    </AppScreen>
  );
}
