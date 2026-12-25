import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  OVERTIME_MONTHLY_LIMIT_HOURS,
  OVERTIME_YEARLY_LIMIT_HOURS,
  canSeeOvertime,
  isWeekendOvertimeHiddenFrom,
  roundHours,
  startOfToday,
  toDateString,
} from '@/utils';
import type { JwtPayload } from '@/common';
import { DashboardRepository, OvertimeMemberDayGroup, OvertimeTotals } from './dashboard.repository';
import { QueryDashboardDto } from './dto';
import { DashboardDailyPointDto, DashboardMemberStatDto, DashboardResponseDto } from './dashboard.response';

type MemberAccumulator = { hours: number; entries: number; days: number };

/** Fold one (member, day) bucket into a per-member running total. */
function accumulate(byMember: Map<string, MemberAccumulator>, group: OvertimeMemberDayGroup): void {
  const member = byMember.get(group.userId) ?? { hours: 0, entries: 0, days: 0 };
  member.hours += group.hours;
  member.entries += group.entries;
  member.days += 1;
  byMember.set(group.userId, member);
}

@Injectable()
export class DashboardService {
  constructor(private readonly dashboardRepository: DashboardRepository) {}

  /** Totals across all time up to `before`, limited to what the viewer may see. */
  private async allTimeTotals(viewer: JwtPayload, before: Date): Promise<OvertimeTotals> {
    const where: Prisma.OvertimeWhereInput = { date: { lt: before } };
    if (!isWeekendOvertimeHiddenFrom(viewer)) return this.dashboardRepository.sumOvertime(where);

    // The database cannot filter on the weekday through Prisma, so sum the day buckets.
    const groups = await this.dashboardRepository.groupByMemberAndDay(where);
    return groups
      .filter((group) => canSeeOvertime(viewer, group))
      .reduce((sum, group) => ({ hours: sum.hours + group.hours, entries: sum.entries + group.entries }), {
        hours: 0,
        entries: 0,
      });
  }

  /**
   * Company-wide overtime statistics for [from, to). The caller owns the period
   * maths (week / OT month cycle / year), so the same endpoint serves every tab.
   * Overtime the viewer may not see is left out of every figure.
   */
  async getStats(viewer: JwtPayload, query: QueryDashboardDto): Promise<DashboardResponseDto> {
    const where: Prisma.OvertimeWhereInput = {
      date: { gte: new Date(query.from), lt: new Date(query.to) },
    };

    const today = startOfToday();

    const [totalMembers, allTimeTotals, allGroups] = await Promise.all([
      this.dashboardRepository.countMembers(),
      this.allTimeTotals(viewer, today),
      this.dashboardRepository.groupByMemberAndDay(where),
    ]);
    const groups = allGroups.filter((group) => canSeeOvertime(viewer, group));

    const byMember = new Map<string, MemberAccumulator>();
    // The headline figures and the leaderboard count overtime that has actually
    // been worked, so they stop at yesterday — a registration for a day that has
    // not arrived yet is a plan, not hours anybody has put in.
    const byMemberElapsed = new Map<string, MemberAccumulator>();
    const byDay = new Map<string, DashboardDailyPointDto>();
    // The trend for one member when the dashboard is filtered to them.
    const byDayForMember = new Map<string, DashboardDailyPointDto>();
    const rangeTotals = { hours: 0, entries: 0 };

    for (const group of groups) {
      accumulate(byMember, group);
      if (group.date < today) {
        accumulate(byMemberElapsed, group);
        rangeTotals.hours += group.hours;
        rangeTotals.entries += group.entries;
      }

      const date = toDateString(group.date);
      const day = byDay.get(date) ?? { date, hours: 0, entries: 0 };
      day.hours += group.hours;
      day.entries += group.entries;
      byDay.set(date, day);

      if (group.userId === query.userId) {
        byDayForMember.set(date, { date, hours: group.hours, entries: group.entries });
      }
    }

    const members = byMember.size
      ? await this.dashboardRepository.findMembersByIds([...byMember.keys()])
      : [];
    const memberById = new Map(members.map((member) => [member.id, member]));

    // Ranked on hours worked, so upcoming overtime never buys a place — but it is
    // reported alongside, which keeps members whose overtime is still ahead of
    // them on the board with an empty progress bar instead of dropping them.
    // On equal hours, whoever needed fewer entries (then fewer days) to get there
    // ranks higher; registered total and name only break what is left.
    const topMembers: DashboardMemberStatDto[] = [...byMember.entries()]
      .map(([userId, total]) => {
        const member = memberById.get(userId);
        const worked = byMemberElapsed.get(userId);
        return {
          userId,
          name: member?.name ?? 'Unknown',
          email: member?.email ?? '',
          avatar: member?.avatar ?? null,
          hours: roundHours(worked?.hours ?? 0),
          entries: worked?.entries ?? 0,
          days: worked?.days ?? 0,
          totalHours: roundHours(total.hours),
          totalEntries: total.entries,
          totalDays: total.days,
        };
      })
      .sort(
        (a, b) =>
          b.hours - a.hours ||
          a.entries - b.entries ||
          a.days - b.days ||
          b.totalHours - a.totalHours ||
          a.name.localeCompare(b.name),
      );

    const toSortedDaily = (days: Map<string, DashboardDailyPointDto>) =>
      [...days.values()]
        .map((day) => ({ ...day, hours: roundHours(day.hours) }))
        .sort((a, b) => a.date.localeCompare(b.date));
    const companyDaily = toSortedDaily(byDay);

    // The trend keeps upcoming days; the busiest day is company-wide and picked
    // from the days already worked.
    const todayString = toDateString(today);
    const busiestDay = companyDaily
      .filter((day) => day.date < todayString)
      .reduce<DashboardDailyPointDto | null>(
        (best, day) => (best === null || day.hours > best.hours ? day : best),
        null,
      );

    const activeMembers = byMemberElapsed.size;

    return {
      range: { from: query.from, to: query.to },
      totalMembers,
      activeMembers,
      totalHours: roundHours(rangeTotals.hours),
      totalEntries: rangeTotals.entries,
      avgHoursPerActiveMember: activeMembers > 0 ? roundHours(rangeTotals.hours / activeMembers) : 0,
      busiestDay,
      allTimeHours: roundHours(allTimeTotals.hours),
      allTimeEntries: allTimeTotals.entries,
      topMembers,
      daily: query.userId ? toSortedDaily(byDayForMember) : companyDaily,
      limits: { monthlyHours: OVERTIME_MONTHLY_LIMIT_HOURS, yearlyHours: OVERTIME_YEARLY_LIMIT_HOURS },
    };
  }
}
