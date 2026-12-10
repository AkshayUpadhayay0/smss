import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { FeatureService } from '../services/feature.service';

/**
 * A typed or followed URL of a locked feature: staff get the "paid version" page, students are sent to their dashboard (and a parent on from there to their own home). Runs after the role guard, and waits
 * for the school's feature list so that every page renders already knowing it. /feature-locked belongs to no feature, so this can never loop.
 */
export const featureGuard: CanActivateChildFn = (_route, state) => {
  const features = inject(FeatureService);
  const router = inject(Router);

  return features.ensureLoaded().pipe(
    map(() => {
      if (!features.isRouteLocked(state.url)) return true;
      return router.createUrlTree([features.isStaff() ? '/feature-locked' : '/dashboard']);
    }),
  );
};
