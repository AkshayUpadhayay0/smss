import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { ROLES, canAccess } from '../config/route-roles';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

/**
 * Role check on top of "is signed in", driven by ROUTE_ROLES (the same config the sidebar uses).
 * Registered as canActivateChild on the main layout so it re-runs for EVERY navigation between child pages
 * (a plain canActivate on the layout would only run once, when the layout is first entered).
 * Fails closed: a URL with no ROUTE_ROLES entry is denied.
 * Also holds a first-login user (isFirstLogin) on /change-password until they have set their own password.
 */
const isFamilyUrl = (url: string) => /^\/family(?:[?#/]|$)/.test(url);
const PARENT_CHANGE_PASSWORD = '/family/account/change-password';
const isUrl = (url: string, path: string) => url === path || url.startsWith(path + '?') || url.startsWith(path + '#') || url.startsWith(path + '/');

export const roleGuard: CanActivateChildFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  }
  const parent = auth.currentUserRoles().includes(ROLES.GUARDIAN) && !auth.currentUserRoles().includes(ROLES.STUDENT);
  // A temporary password (first login) must be replaced before ANY other page loads, whatever URL was typed.
  // Runs on every child navigation, so it also covers links clicked after landing on the change-password page.
  // A parent changes it inside the parent shell: sending them to /change-password would bounce them to /family and back for ever.
  if (auth.user()?.isFirstLogin) {
    const target = parent ? PARENT_CHANGE_PASSWORD : '/change-password';
    if (!isUrl(state.url, target)) return router.createUrlTree([target]);
  }
  // A parent (Guardian) only ever lives in the parent shell: any other URL (a staff page, /dashboard, a typo) lands on /family. /change-password is the one shared page and is not reached by a parent (they use /family/account/change-password).
  if (parent && !isFamilyUrl(state.url)) return router.createUrlTree(['/family']);
  if (canAccess(state.url, auth.currentUserRoles())) return true;
  if (parent) return router.createUrlTree(['/family']);

  toast.danger("You don't have permission to view that page.", 'Access denied');
  return router.createUrlTree(['/dashboard']);
};
