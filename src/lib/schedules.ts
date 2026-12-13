// Custom location-sharing schedules (Family Premium).
import type { LocationSchedule } from './types';

export const MAX_SCHEDULES = 5;
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Day of week (0 = Sunday) and minutes after midnight of an instant, in a time zone. */
export function localWeekMinutes(now: number, timeZone: string): { day: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(now));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: DAY_NAMES.indexOf(get('weekday')), minute: Number(get('hour')) * 60 + Number(get('minute')) };
}

/**
 * If a schedule is active right now, returns when the current window ends (ms
 * since epoch); otherwise null. Overlapping windows are joined.
 */
export function activeScheduleEnd(schedules: LocationSchedule[] | undefined, timeZone: string, now: number): number | null {
  if (!schedules?.length) return null;
  const { day, minute } = localWeekMinutes(now, timeZone);
  let end: number | null = null;
  let extended = true;
  let cursor = minute;
  // Join windows that overlap or touch, so sharing doesn't blink off between them.
  while (extended) {
    extended = false;
    for (const s of schedules) {
      if (!s.days.includes(day)) continue;
      const a = minutes(s.start);
      const b = minutes(s.end);
      if (a <= cursor && cursor < b) {
        cursor = b;
        end = b;
        extended = true;
      }
    }
  }
  return end === null ? null : now + (end - minute) * 60_000 - (new Date(now).getSeconds() * 1000 + new Date(now).getMilliseconds());
}

export function isValidSchedule(s: Pick<LocationSchedule, 'label' | 'days' | 'start' | 'end'>): string | null {
  if (!s.label.trim()) return 'Please name this schedule, e.g. "School run".';
  if (s.days.length === 0) return 'Choose at least one day.';
  if (minutes(s.end) <= minutes(s.start)) return 'The end time must be later than the start time.';
  if (minutes(s.end) - minutes(s.start) > 12 * 60) return 'A schedule can be at most 12 hours long.';
  return null;
}

export function describeDays(days: number[]): string {
  const sorted = [...days].sort();
  if (sorted.length === 7) return 'Every day';
  if (sorted.join() === '1,2,3,4,5') return 'Weekdays';
  if (sorted.join() === '0,6') return 'Weekends';
  return sorted.map((d) => DAY_NAMES[d]).join(', ');
}
