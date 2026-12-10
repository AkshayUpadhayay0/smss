import { injectOpen } from '../../../../core/services/feature.service';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { initialsOf } from '../../../../core/utils/upload-url';
import { CardComponent, IconComponent, IconName, SecureImageComponent } from '../../../../shared/components';
import { describeWhen } from '../../../calendar/utils/calendar-dates';
import { publishedLabel, snippet } from '../../../notices/utils/notice-format';
import { WelcomeBannerComponent } from '../../components/welcome-banner/welcome-banner.component';
import { TeacherDashboard } from '../../models/teacher-dashboard.model';
import { TeacherDashboardService } from '../../services/teacher-dashboard.service';
import { TeacherStat, buildTeacherStats, sectionLabel } from '../../utils/teacher-dashboard-format';

const STAT_ICONS: Record<TeacherStat['key'], IconName> = {
  students: 'graduation-cap',
  fees: 'file-text',
  present: 'circle-check',
  absent: 'x',
};

/**
 * The Teacher dashboard: read-only, one request (GET /api/TeacherDashboard). Everything shown is the signed-in teacher's own data.
 * No edit-profile; the fee card is a head count only (no amounts, no student list).
 */
@Component({
  selector: 'app-teacher-dashboard',
  imports: [CardComponent, IconComponent, RouterLink, WelcomeBannerComponent, SecureImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './teacher-dashboard.component.scss',
  templateUrl: './teacher-dashboard.component.html',
})
export class TeacherDashboardComponent implements OnInit {
  private readonly service = inject(TeacherDashboardService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly initials = initialsOf;
  protected readonly sectionLabel = sectionLabel;
  protected readonly icons = STAT_ICONS;
  protected readonly open = injectOpen();
  protected readonly published = publishedLabel;
  protected readonly preview = snippet;
  protected readonly when = describeWhen;

  protected readonly data = signal<TeacherDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly welcomeTitle = computed(() => {
    const name = this.data()?.profile.fullName.split(' ')[0];
    return name ? `Welcome Back, ${name}!` : 'Welcome Back!';
  });
  protected readonly subtitle = computed(() => {
    const year = this.data()?.academicYearName;
    return year ? `Here is your classroom at a glance · academic year ${year}` : 'Here is your classroom at a glance.';
  });
  protected readonly badge = computed(() => this.data()?.profile.designationName ?? null);

  protected readonly stats = computed(() => {
    const d = this.data();
    // the student count stays: the roster stays readable
    return d ? buildTeacherStats(d).filter((s) => (s.key === 'fees' ? this.open('FEES') : s.key === 'students' || this.open('ATTENDANCE'))) : [];
  });

  protected readonly classTeacherDown = computed(() => this.data()?.partsUnavailable.includes('classTeacherOf') ?? false);
  protected readonly subjectsDown = computed(() => this.data()?.partsUnavailable.includes('subjectsTaught') ?? false);

  protected readonly eventsDown = computed(() => this.data()?.partsUnavailable.includes('upcomingEvents') ?? false);
  protected readonly noticesDown = computed(() => this.data()?.partsUnavailable.includes('recentNotices') ?? false);

  ngOnInit(): void {
    this.service
      .get()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ next: (d) => this.data.set(d), error: () => this.loadFailed.set(true) });
  }
}
