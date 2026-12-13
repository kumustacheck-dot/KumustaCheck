// Family Pulse (Family Plus): a weekly picture of how the family is doing,
// built from check-ins, Moments, routines and Safe Arrival trips.

import { localDate, localMinutes, parseTime } from './dates';
import { MISSED_GRACE_MINUTES } from './status';
import type { CheckIn, Member, Post, RoutineLog, Trip } from './types';
import { MOMENT_TYPES } from './types';

export type DayResult = 'ontime' | 'late' | 'missed' | 'pending' | 'none';

export interface MemberPulse {
  member: Member;
  days: DayResult[];
  onTime: number;
  late: number;
  missed: number;
}

export interface Pulse {
  /** The 7 local dates (YYYY-MM-DD), oldest first; the last one is today. */
  dates: string[];
  members: MemberPulse[];
  onTime: number;
  late: number;
  missed: number;
  moments: number;
  routinesDone: number;
  arrivals: number;
  highlights: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function lastSevenDates(now: number, timeZone?: string): string[] {
  return Array.from({ length: 7 }, (_, i) => localDate(new Date(now - (6 - i) * DAY_MS), timeZone));
}

export function computePulse(
  members: Member[],
  checkins: CheckIn[],
  posts: Post[],
  routineLogs: RoutineLog[],
  trips: Trip[],
  now: number,
): Pulse {
  const dates = lastSevenDates(now);
  const today = dates[6];
  const memberPulses = members.map((m) => {
    const tz = m.timezone;
    const { hour, minute } = parseTime(m.checkInTime);
    const due = hour * 60 + minute + MISSED_GRACE_MINUTES;
    const joined = m.joinedAt?.toDate ? localDate(m.joinedAt.toDate(), tz) : null;
    const mine = checkins.filter((c) => c.uid === m.uid);
    const days: DayResult[] = dates.map((date) => {
      const c = mine.find((x) => x.date === date);
      if (c) {
        const at = c.at?.toDate();
        return at && localMinutes(at, tz) > due ? 'late' : 'ontime';
      }
      if (joined && date < joined) return 'none';
      if (date === today || date === localDate(new Date(now), tz)) {
        return localMinutes(new Date(now), tz) > due ? 'missed' : 'pending';
      }
      return 'missed';
    });
    return {
      member: m,
      days,
      onTime: days.filter((d) => d === 'ontime').length,
      late: days.filter((d) => d === 'late').length,
      missed: days.filter((d) => d === 'missed').length,
    };
  });

  const inWeek = (d: Date | undefined) => !!d && d.getTime() >= now - 7 * DAY_MS;
  const moments = posts.filter((p) => MOMENT_TYPES.includes(p.type) && inWeek(p.createdAt?.toDate())).length;
  const logs = routineLogs.filter((l) => dates.includes(l.date));
  const arrived = trips.filter((t) => t.status === 'arrived' && inWeek(t.arrivedAt?.toDate() ?? undefined));

  const highlights: string[] = [];
  const perfect = memberPulses.filter((p) => p.days.every((d) => d === 'ontime' || d === 'none' || d === 'pending') && p.onTime > 0);
  if (perfect.length === memberPulses.length && perfect.length > 1) highlights.push('Everyone checked in on time all week. 💚');
  else for (const p of perfect) highlights.push(`${p.member.displayName} checked in on time every day.`);
  const doneBy = new Map<string, { name: string; n: number }>();
  for (const l of logs) {
    const e = doneBy.get(l.doneBy) ?? { name: l.doneByName, n: 0 };
    e.n += 1;
    doneBy.set(l.doneBy, e);
  }
  const helper = [...doneBy.values()].sort((a, b) => b.n - a.n)[0];
  if (helper && helper.n >= 2) highlights.push(`${helper.name} finished ${helper.n} routine tasks.`);
  if (arrived.length > 0) highlights.push(`${arrived.length} safe arrival${arrived.length === 1 ? '' : 's'} this week.`);
  if (moments > 0) highlights.push(`${moments} Kumusta Moment${moments === 1 ? '' : 's'} shared.`);
  for (const p of memberPulses) if (p.missed >= 3) highlights.push(`${p.member.displayName} missed ${p.missed} check-ins — maybe give them a call.`);

  return {
    dates,
    members: memberPulses,
    onTime: memberPulses.reduce((s, p) => s + p.onTime, 0),
    late: memberPulses.reduce((s, p) => s + p.late, 0),
    missed: memberPulses.reduce((s, p) => s + p.missed, 0),
    moments,
    routinesDone: logs.length,
    arrivals: arrived.length,
    highlights,
  };
}
