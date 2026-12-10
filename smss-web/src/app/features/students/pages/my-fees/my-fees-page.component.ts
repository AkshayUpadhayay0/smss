import { injectOpen } from '../../../../core/services/feature.service';
import { StudentYearBannerComponent } from '../../../students/components/student-year-banner/student-year-banner.component';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PageHeaderComponent } from '../../../../shared/components';
import { StudentMyFeesComponent } from '../../components/student-my-fees/student-my-fees.component';

/** "My Fees" in the Student sidebar: the shared read-only fees component under a page header. */
@Component({
  selector: 'app-my-fees-page',
  imports: [PageHeaderComponent, StudentMyFeesComponent, StudentYearBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="My Fees" [subtitle]="open('FEES') ? 'What is due, what you have paid, and the balance' : 'Your receipts'" icon="file-text" [breadcrumbs]="breadcrumbs" />
    <app-student-year-banner #year />
    <app-student-my-fees />
  `,
})
export class MyFeesPageComponent {
  protected readonly breadcrumbs = [{ label: 'My Fees' }];
  protected readonly open = injectOpen();
}
