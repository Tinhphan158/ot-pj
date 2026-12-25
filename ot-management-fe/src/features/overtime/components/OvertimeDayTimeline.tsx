'use client';

import { useMemo } from 'react';
import type { Overtime } from '@/shared/api';
import { userColor } from '@/features/overtime/utils/userColor';
import { OvertimeBar, type OvertimeBarProps } from '@/features/overtime/components/OvertimeBar';
import { OvertimeUserAvatar } from '@/features/overtime/components/OvertimeUserAvatar';
import { timeToMinutes } from '@/features/overtime/utils/period';
import { buildTimeDomain, formatTick } from '@/features/overtime/utils/timeDomain';
import { isDateLocked, windowFor } from '@/features/overtime/utils/rules';
import { useOvertimeRulesQuery } from '@/features/overtime/hooks/queries/useOvertimeRulesQuery';
import { OvertimeDayBadges } from '@/features/overtime/components/OvertimeDayBadges';

interface OvertimeDayTimelineProps {
  /** The day shown, YYYY-MM-DD — its type decides the hour axis. */
  date: string;
  overtimes: Overtime[];
  currentUserId?: string;
  onSelect?: (overtime: Overtime) => void;
  onResize?: OvertimeBarProps['onResize'];
}

export function OvertimeDayTimeline({
  date,
  overtimes,
  currentUserId,
  onSelect,
  onResize,
}: OvertimeDayTimelineProps) {
  const rows = useMemo(() => {
    return [...overtimes].sort((a, b) => {
      const aMine = a.userId === currentUserId ? 0 : 1;
      const bMine = b.userId === currentUserId ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    });
  }, [overtimes, currentUserId]);

  const { data: rules } = useOvertimeRulesQuery();
  const allowed = windowFor(date, rules);
  const locked = isDateLocked(date, rules);
  const { start: domainStart, span, hourTicks } = useMemo(() => buildTimeDomain(allowed), [allowed]);
  const percent = (minutes: number) => ((minutes - domainStart) / span) * 100;

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
        <OvertimeDayBadges date={date} rules={rules} className="mb-2 justify-center" />
        <p>No one registered overtime on this day.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <OvertimeDayBadges date={date} rules={rules} className="mb-3" />
      <div className="flex">
        <div className="w-80 shrink-0" />
        <div className="relative h-5 flex-1">
          {hourTicks.map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2 text-[11px] text-muted-foreground"
              style={{ left: `${percent(tick)}%` }}
            >
              {formatTick(tick)}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {rows.map((row) => {
          const isMine = row.userId === currentUserId;
          return (
            <div key={row.id} className="flex items-center">
              <div className="flex w-80 shrink-0 items-center gap-2 pr-3">
                <OvertimeUserAvatar userId={row.userId} name={row.user?.name ?? '—'} avatarUrl={row.user?.avatar} />
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                    <span className="truncate">{row.user?.name ?? '—'}</span>
                    {isMine && (
                      <span className="rounded bg-foreground px-1.5 py-0.5 text-[10px] font-semibold text-background">
                        You
                      </span>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{row.user?.email ?? '—'}</span>
                </div>
              </div>

              <div className="relative h-9 flex-1 rounded-md bg-muted/40">
                {hourTicks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute top-0 h-full w-px bg-border/70"
                    style={{ left: `${percent(tick)}%` }}
                  />
                ))}
                <OvertimeBar
                  overtime={row}
                  color={userColor(row.userId)}
                  isMine={isMine}
                  domainStart={domainStart}
                  domainSpan={span}
                  lunchBreak={rules?.lunchBreak}
                  locked={locked}
                  onSelect={onSelect}
                  onResize={onResize}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 border-t pt-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-full ring-2 ring-foreground" /> = You
        </span>
        <span>
          Each colour is a person · click a bar to edit · drag either end of your own bar to adjust it
          in 5-minute steps · overtime on this day runs {allowed.start}–{allowed.end}
        </span>
      </div>
    </div>
  );
}
