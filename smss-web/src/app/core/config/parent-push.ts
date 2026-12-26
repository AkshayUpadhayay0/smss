import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * Whether Notification Settings offers the parent push controls (Docs/parent-push-notifications-design.md). Off in production builds until the API
 * sends those notifications. A token, so a test can render both ways.
 */
export const PARENT_PUSH_SETTINGS = new InjectionToken<boolean>('PARENT_PUSH_SETTINGS', { providedIn: 'root', factory: () => environment.parentPushSettings });
