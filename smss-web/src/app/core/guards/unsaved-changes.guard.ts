import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { ConfirmDialogService } from '../services/confirm-dialog.service';

/** A page that can say whether the user has typed something that is not saved yet. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** Asks before leaving a page that has unsaved changes (route `canDeactivate`). Leaving is simply allowed when there is nothing unsaved. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component?.hasUnsavedChanges?.()) return true;
  return inject(ConfirmDialogService).confirm({
    title: 'Leave without saving?',
    message: 'You have changes that are not saved. If you leave now they are lost.',
    confirmText: 'Leave without saving',
    cancelText: 'Stay on this page',
    variant: 'danger',
  });
};
