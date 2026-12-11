import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { IconName } from '../../../../../shared/components/icon/icons';

/** A drawing of the School Admin's screen with made-up numbers, labelled "Sample data". Decoration only: hidden from screen readers. */
@Component({
  selector: 'app-dashboard-preview',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dashboard-preview.component.scss',
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="window">
      <div class="top">
        <span class="brand"><i>S</i> SMSS <small>SCHOOL ADMIN</small></span>
        <span class="sample">Sample data</span>
      </div>
      <div class="body">
        <ul class="side">
          @for (item of menu; track item.label; let first = $first) {
            <li [class.active]="first"><app-icon [name]="item.icon" [size]="12" /> {{ item.label }}</li>
          }
        </ul>
        <div class="main">
          <p class="date">WEDNESDAY, 02 DECEMBER 2026</p>
          <p class="hello">Good morning, Admin</p>
          <div class="stats">
            <div><span>Total students</span><b>1,248</b></div>
            <div><span>Attendance today</span><b>94.6%</b></div>
            <div><span>Fees collected</span><b>₹8.4L</b></div>
          </div>
          <div class="lower">
            <div class="card">
              <p>Attendance this week</p>
              <div class="bars">@for (h of bars; track $index) {<i [style.height.%]="h"></i>}</div>
            </div>
            <div class="card updates">
              <p>Quick updates</p>
              <span><b>New admission</b>09:42</span>
              <span><b>Fee received</b>09:18</span>
              <span><b>Attendance marked</b>08:55</span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="float one"><app-icon name="circle-check" [size]="18" /><span><b>Attendance updated</b>Your school at a glance</span></div>
    <div class="float two"><app-icon name="lock" [size]="18" /><span><b>Role-based access</b>Right access, right people</span></div>
  `,
})
export class DashboardPreviewComponent {
  protected readonly bars = [58, 76, 67, 88, 72, 96];
  protected readonly menu: { icon: IconName; label: string }[] = [
    { icon: 'layout-dashboard', label: 'Overview' },
    { icon: 'users', label: 'Students' },
    { icon: 'inbox', label: 'Admissions' },
    { icon: 'calendar-check', label: 'Attendance' },
    { icon: 'indian-rupee', label: 'Fees' },
    { icon: 'megaphone', label: 'Notices' },
  ];
}
