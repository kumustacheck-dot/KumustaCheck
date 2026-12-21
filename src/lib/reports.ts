// Advanced family activity reports (Family Premium): a month of check-ins,
// safety events and family activity, per member and for the whole family.

import { localDate, localMinutes, parseTime } from './dates';
import { MISSED_GRACE_MINUTES } from './status';
import { countFeelings, type Feeling } from './feelings';
import type { CheckIn, FeelingLog, Member, Post, RoutineLog, SosAlert, Trip } from './types';
import { MOMENT_TYPES } from './types';

export interface MemberReport {
  member: Member;
  /** Days this member was expected to check in (joined, and not in the future). */
  expected: number;
  onTime: number;
  late: number;
  missed: number;
  voice: number;
  /** Share of expected days with a check-in, 0–1 (null when nothing was expected). */
  rate: number | null;
  /** Average local check-in time in minutes after midnight, or null. */
  averageMinutes: number | null;
  longestStreak: number;
  sos: number;
  moments: number;
  routines: number;
  arrivals: number;
  /** Feelings shared this month, most common first. */
  feelings: { feeling: Feeling; count: number }[];
  /** Journal entries this month, oldest first. */
  journal: FeelingLog[];
}

export interface WeekReport {
  label: string;
  expected: number;
  checkedIn: number;
  rate: number | null;
}

export interface FamilyReport {
  month: string;
  members: MemberReport[];
  weeks: WeekReport[];
  rate: number | null;
  checkIns: number;
  missed: number;
  sos: number;
  moments: number;
  updates: number;
  routines: number;
  arrivals: number;
  /** Feelings shared by everyone this month, most common first. */
  feelings: { feeling: Feeling; count: number }[];
}

/** "YYYY-MM" → every date in that month as YYYY-MM-DD. */
export function monthDates(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** The month containing `now` and the `count - 1` months before it, newest first. */
export function recentMonths(now: number, count: number, timeZone?: string): string[] {
  const [y, m] = localDate(new Date(now), timeZone).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' });
}

export function formatMinutes(mins: number): string {
  const d = new Date();
  d.setHours(Math.floor(mins / 60), Math.round(mins % 60), 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export function computeReport(
  month: string,
  members: Member[],
  checkins: CheckIn[],
  posts: Post[],
  sos: SosAlert[],
  logs: RoutineLog[],
  trips: Trip[],
  feelings: FeelingLog[],
  now: number,
): FamilyReport {
  const dates = monthDates(month);
  const inMonth = (d: Date | undefined | null) => !!d && localDate(d).startsWith(month);
  const monthCheckins = checkins.filter((c) => c.date.startsWith(month));
  const monthFeelings = feelings.filter((f) => f.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date));
  /** Per date: [expected, checked in], for the weekly trend. */
  const perDate = new Map<string, [number, number]>(dates.map((d) => [d, [0, 0]]));

  const memberReports = members.map((m): MemberReport => {
    const tz = m.timezone;
    const today = localDate(new Date(now), tz);
    const { hour, minute } = parseTime(m.checkInTime);
    const due = hour * 60 + minute + MISSED_GRACE_MINUTES;
    const joined = m.joinedAt?.toDate ? localDate(m.joinedAt.toDate(), tz) : null;
    const byDate = new Map(monthCheckins.filter((c) => c.uid === m.uid).map((c) => [c.date, c]));
    let expected = 0;
    let onTime = 0;
    let late = 0;
    let missed = 0;
    let voice = 0;
    let streak = 0;
    let longestStreak = 0;
    const times: number[] = [];

    for (const date of dates) {
      if (date > today || (joined && date < joined)) continue;
      const c = byDate.get(date);
      const dueYet = date < today || localMinutes(new Date(now), tz) > due;
      if (!c && !dueYet) continue; // today, not due yet
      expected++;
      const slot = perDate.get(date)!;
      slot[0]++;
      if (c) {
        slot[1]++;
        streak++;
        longestStreak = Math.max(longestStreak, streak);
        if (c.method === 'voice') voice++;
        const at = c.at?.toDate();
        if (at) {
          const mins = localMinutes(at, tz);
          times.push(mins);
          if (mins > due) late++;
          else onTime++;
        } else onTime++;
      } else {
        missed++;
        streak = 0;
      }
    }

    return {
      member: m,
      expected,
      onTime,
      late,
      missed,
      voice,
      rate: ratio(onTime + late, expected),
      averageMinutes: times.length ? times.reduce((s, t) => s + t, 0) / times.length : null,
      longestStreak,
      sos: sos.filter((s) => s.uid === m.uid && inMonth(s.createdAt?.toDate())).length,
      moments: posts.filter((p) => p.authorId === m.uid && MOMENT_TYPES.includes(p.type) && inMonth(p.createdAt?.toDate())).length,
      routines: logs.filter((l) => l.doneBy === m.uid && l.date.startsWith(month)).length,
      arrivals: trips.filter((t) => t.uid === m.uid && t.status === 'arrived' && inMonth(t.arrivedAt?.toDate())).length,
      feelings: countFeelings(monthFeelings.filter((f) => f.uid === m.uid).map((f) => f.feeling)),
      journal: monthFeelings.filter((f) => f.uid === m.uid),
    };
  });

  const weeks: WeekReport[] = [];
  for (let i = 0; i < dates.length; i += 7) {
    const chunk = dates.slice(i, i + 7);
    const expected = chunk.reduce((s, d) => s + perDate.get(d)![0], 0);
    const checkedIn = chunk.reduce((s, d) => s + perDate.get(d)![1], 0);
    const first = Number(chunk[0].slice(8));
    const last = Number(chunk[chunk.length - 1].slice(8));
    weeks.push({ label: `${first}–${last}`, expected, checkedIn, rate: ratio(checkedIn, expected) });
  }

  const sum = (f: (r: MemberReport) => number) => memberReports.reduce((s, r) => s + f(r), 0);
  return {
    month,
    members: memberReports,
    weeks,
    rate: ratio(sum((r) => r.onTime + r.late), sum((r) => r.expected)),
    checkIns: sum((r) => r.onTime + r.late),
    missed: sum((r) => r.missed),
    sos: sos.filter((s) => inMonth(s.createdAt?.toDate())).length,
    moments: posts.filter((p) => MOMENT_TYPES.includes(p.type) && inMonth(p.createdAt?.toDate())).length,
    updates: posts.filter((p) => !MOMENT_TYPES.includes(p.type) && inMonth(p.createdAt?.toDate())).length,
    routines: logs.filter((l) => l.date.startsWith(month)).length,
    arrivals: trips.filter((t) => t.status === 'arrived' && inMonth(t.arrivedAt?.toDate())).length,
    feelings: countFeelings(monthFeelings.map((f) => f.feeling)),
  };
}

const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`);

/** Plain-text version of the report, for sharing by message or email. */
export function reportText(r: FamilyReport, circleName: string, smsCount: number): string {
  const lines = [
    `KumustaCheck activity report — ${circleName}, ${monthLabel(r.month)}`,
    '',
    `Check-ins: ${r.checkIns} (${pct(r.rate)} of expected) · missed: ${r.missed}`,
    `SOS alerts: ${r.sos} · Safe arrivals: ${r.arrivals}`,
    `Moments: ${r.moments} · Updates: ${r.updates} · Routines done: ${r.routines}`,
    `SMS alerts: ${smsCount}`,
    '',
  ];
  for (const m of r.members) {
    lines.push(
      `${m.member.displayName}: ${pct(m.rate)} checked in (${m.onTime} on time, ${m.late} late, ${m.missed} missed)` +
        (m.averageMinutes !== null ? `, usually at ${formatMinutes(m.averageMinutes)}` : '') +
        `, best streak ${m.longestStreak} day${m.longestStreak === 1 ? '' : 's'}`,
    );
  }
  lines.push('', 'KumustaCheck is a family notification tool, not an emergency or medical service.');
  return lines.join('\n');
}
