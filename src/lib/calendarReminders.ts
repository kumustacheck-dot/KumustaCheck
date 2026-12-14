// Family calendar reminders (Family Basic), scheduled as local notifications
// on each phone (no server on the free Spark plan): at 7:00 AM on the day of an
// event or milestone, 1 hour before a timed event, and 7:00 AM the day before a milestone.
import * as Notifications from 'expo-notifications';
import { upcoming } from './calendar';
import { formatTime, localDate, parseTime } from './dates';
import { CHANNELS } from './notifications';
import type { CalendarEvent } from './types';

const PREFIX = 'cal-';
/** iOS allows 64 scheduled notifications per app; leave room for the daily reminder. */
const MAX_REMINDERS = 40;
const REMINDER_HOUR = 7;

function at7(ymd: string, daysBefore = 0): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d - daysBefore, REMINDER_HOUR, 0, 0, 0);
}

/** Replaces this phone's calendar reminders with ones for the next 30 days. Pass enabled=false to clear them. */
export async function syncCalendarReminders(events: CalendarEvent[], enabled: boolean) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
  );
  if (!enabled || events.length === 0) return;

  const now = Date.now();
  const reminders: { id: string; when: Date; title: string; body: string }[] = [];
  for (const { event: e, date } of upcoming(events, localDate(), 31)) {
    const when = e.time ? ` at ${formatTime(e.time)}` : '';
    const body = e.note || (e.kind === 'milestone' ? 'Send your love to the family!' : 'From your Family Calendar.');
    reminders.push({
      id: `${PREFIX}${e.id}-${date}`,
      when: at7(date),
      title: e.kind === 'milestone' ? `🎉 Today: ${e.title}` : `📅 Today${when}: ${e.title}`,
      body,
    });
    if (e.time) {
      const [y, m, d] = date.split('-').map(Number);
      const { hour, minute } = parseTime(e.time);
      const before = new Date(y, m - 1, d, hour - 1, minute, 0, 0);
      reminders.push({
        id: `${PREFIX}${e.id}-${date}-1h`,
        when: before,
        title: `📅 In 1 hour (${formatTime(e.time)}): ${e.title}`,
        body,
      });
    }
    if (e.kind === 'milestone') {
      reminders.push({ id: `${PREFIX}${e.id}-${date}-eve`, when: at7(date, 1), title: `🎉 Tomorrow: ${e.title}`, body });
    }
  }
  const due = reminders.filter((r) => r.when.getTime() > now).sort((a, b) => a.when.getTime() - b.when.getTime());
  for (const r of due.slice(0, MAX_REMINDERS)) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { url: '/calendar' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.when, channelId: CHANNELS.default },
    }).catch(() => {});
  }
}
