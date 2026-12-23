import { localDate, parseTime } from './dates';
import type { Member } from './types';
import { t } from './i18n';

/**
 * Minutes after a member's check-in time before the family is alerted.
 * Used by the missed-check-in check in src/lib/sweep.ts.
 */
export const MISSED_GRACE_MINUTES = 60;

export type CheckInStatus = 'ok' | 'waiting' | 'late' | 'missed';

function minutesNowIn(timeZone: string, now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

/**
 * ok: checked in today. waiting: before today's check-in time.
 * late: past the check-in time, family not alerted yet. missed: alert window passed.
 */
export function checkInStatus(member: Member, now: Date = new Date()): CheckInStatus {
  const today = localDate(now, member.timezone);
  if (member.lastCheckInDate === today) return 'ok';
  const { hour, minute } = parseTime(member.checkInTime);
  const due = hour * 60 + minute;
  const nowMin = minutesNowIn(member.timezone, now);
  if (nowMin < due) return 'waiting';
  if (member.lastMissedAlertDate === today || nowMin >= due + MISSED_GRACE_MINUTES) return 'missed';
  return 'late';
}

export const STATUS_LABEL: Record<CheckInStatus, string> = {
  ok: t("I'm Okay today"),
  waiting: t("Not yet time to check in"),
  late: t("Check-in is due"),
  missed: t("Missed check-in"),
};
