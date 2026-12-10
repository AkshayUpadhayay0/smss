import { useQuery } from '@tanstack/react-query';
import { getOpenFeatures } from '../../api/features';
import { featureKeys } from './refresh';
import { openIn, type IsOpen } from './rules';

/** Read once per launch and again on resume (refresh.ts), not each time a screen mounts. The cache is cleared on sign-in / sign-out. */
export const useOpenFeatures = () =>
  useQuery({ queryKey: featureKeys.open, queryFn: getOpenFeatures, staleTime: Infinity, gcTime: Infinity, retry: false, retryOnMount: false });

export const useIsOpen = (): IsOpen => openIn(useOpenFeatures().data);
