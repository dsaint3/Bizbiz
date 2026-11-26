export type DateRangePreset =
  | 'TODAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_YEAR'
  | 'ALL_TIME'
  | 'CUSTOM';

export interface DateRangeOption {
  value: DateRangePreset;
  label: string;
}

export const DATE_RANGE_OPTIONS: readonly DateRangeOption[] = [
  { value: 'TODAY', label: 'Today' },
  { value: 'LAST_7_DAYS', label: 'Last 7 Days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 Days' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'LAST_MONTH', label: 'Last Month' },
  { value: 'THIS_YEAR', label: 'This Year' },
  { value: 'ALL_TIME', label: 'All Time' },
  { value: 'CUSTOM', label: 'Custom Range' },
] as const;

export interface ResolvedDateBounds {
  startDate: string | null; // Inclusive YYYY-MM-DD, or null for unbounded
  endDate: string | null; // Inclusive YYYY-MM-DD, or null for unbounded
}

function parseIsoDateUTC(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, (month || 1) - 1, day || 1));
}

function formatIsoDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIsoDays(isoDate: string, deltaDays: number): string {
  const dt = parseIsoDateUTC(isoDate);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDateUTC(dt);
}

/**
 * Resolves inclusive [startDate, endDate] ISO bounds for any graph date range preset,
 * anchored to `todayIso` (YYYY-MM-DD).
 */
export function resolveDateRangeBounds(
  preset: DateRangePreset,
  todayIso: string,
  customStart?: string,
  customEnd?: string
): ResolvedDateBounds {
  const today = parseIsoDateUTC(todayIso);
  const year = today.getUTCFullYear();
  const monthIndex = today.getUTCMonth(); // 0-11

  switch (preset) {
    case 'TODAY':
      return { startDate: todayIso, endDate: todayIso };

    case 'LAST_7_DAYS':
      return { startDate: shiftIsoDays(todayIso, -6), endDate: todayIso };

    case 'LAST_30_DAYS':
      return { startDate: shiftIsoDays(todayIso, -29), endDate: todayIso };

    case 'THIS_MONTH': {
      const firstDay = new Date(Date.UTC(year, monthIndex, 1));
      const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
      return {
        startDate: formatIsoDateUTC(firstDay),
        endDate: formatIsoDateUTC(lastDay),
      };
    }

    case 'LAST_MONTH': {
      const firstDayPrev = new Date(Date.UTC(year, monthIndex - 1, 1));
      const lastDayPrev = new Date(Date.UTC(year, monthIndex, 0));
      return {
        startDate: formatIsoDateUTC(firstDayPrev),
        endDate: formatIsoDateUTC(lastDayPrev),
      };
    }

    case 'THIS_YEAR':
      return {
        startDate: `${year}-01-01`,
        endDate: `${year}-12-31`,
      };

    case 'ALL_TIME':
      return { startDate: null, endDate: null };

    case 'CUSTOM': {
      const cleanStart = customStart && customStart.trim() ? customStart.trim() : null;
      const cleanEnd = customEnd && customEnd.trim() ? customEnd.trim() : null;
      if (cleanStart && cleanEnd && cleanStart > cleanEnd) {
        return { startDate: cleanEnd, endDate: cleanStart };
      }
      return { startDate: cleanStart, endDate: cleanEnd };
    }
  }
}

/**
 * Filters dated records by inclusive ISO bounds and returns them sorted ascending by date.
 */
export function filterRecordsByDateRange<T extends { date: string }>(
  records: readonly T[],
  preset: DateRangePreset,
  todayIso: string,
  customStart?: string,
  customEnd?: string
): T[] {
  const { startDate, endDate } = resolveDateRangeBounds(preset, todayIso, customStart, customEnd);
  return [...records]
    .filter((item) => {
      if (startDate && item.date < startDate) return false;
      if (endDate && item.date > endDate) return false;
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
