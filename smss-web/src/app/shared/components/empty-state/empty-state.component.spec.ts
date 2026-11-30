import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyStateComponent } from './empty-state.component';

@Component({ imports: [EmptyStateComponent], template: '<app-empty-state icon="file-text" title="No certificates yet" message="Issued certificates appear here." />' })
class HostComponent {}

describe('EmptyStateComponent', () => {
  it('shows an icon, a title and a message as a polite status', () => {
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    expect(el.querySelector('app-icon')).not.toBeNull();
    expect(el.querySelector('.title')?.textContent).toBe('No certificates yet');
    expect(el.querySelector('.message')?.textContent).toBe('Issued certificates appear here.');
  });
});
