import type { CalendarEvent } from './types';

export interface Occurrence {
  event: CalendarEvent;
  /** YYYY-MM-DD of this occurrence (yearly milestones recur). */
  date: string;
}

function ymd(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Occurrences of events on each day of a month (month is 1-12). */
export function occurrencesInMonth(events: CalendarEvent[], year: number, month: number): Map<string, Occurrence[]> {
  const out = new Map<string, Occurrence[]>();
  const add = (date: string, event: CalendarEvent) => out.set(date, [...(out.get(date) ?? []), { event, date }]);
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  for (const e of events) {
    if (e.repeatsYearly) {
      const [mm, dd] = e.monthDay.split('-').map(Number);
      // Yearly milestones start from their first date.
      if (mm === month && ymd(year, mm, dd) >= e.date) add(ymd(year, mm, dd), e);
    } else if (e.date.startsWith(prefix)) {
      add(e.date, e);
    }
  }
  for (const list of out.values()) list.sort((a, b) => (a.event.time ?? '').localeCompare(b.event.time ?? ''));
  return out;
}

/** Next occurrences from `fromYmd`, soonest first, within `days` days. */
export function upcoming(events: CalendarEvent[], fromYmd: string, days = 60): Occurrence[] {
  const from = new Date(`${fromYmd}T00:00:00`);
  const result: Occurrence[] = [];
  for (const e of events) {
    let date: string | null = null;
    if (e.repeatsYearly) {
      const [mm, dd] = e.monthDay.split('-').map(Number);
      for (const y of [from.getFullYear(), from.getFullYear() + 1]) {
        const candidate = ymd(y, mm, dd);
        if (candidate >= fromYmd && candidate >= e.date) {
          date = candidate;
          break;
        }
      }
    } else if (e.date >= fromYmd) {
      date = e.date;
    }
    if (!date) continue;
    const diff = (new Date(`${date}T00:00:00`).getTime() - from.getTime()) / 86_400_000;
    if (diff <= days) result.push({ event: e, date });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || (a.event.time ?? '').localeCompare(b.event.time ?? ''));
}
