// Daily routine reminders ("Drink medicine at 9:00 AM"), scheduled as local
// notifications on the phone of the person the routine is for (no server on the
// free Spark plan). Routines for "Anyone" remind every member. Reminders are set
// for the next two weeks and refreshed whenever the app opens or a routine
// changes; today's is skipped once the routine is ticked.
import * as Notifications from 'expo-notifications';
import { formatTime, localDate, parseTime } from './dates';
import { CHANNELS } from './notifications';
import type { Routine } from './types';

const PREFIX = 'routine-';
const DAYS_AHEAD = 14;
const MAX_REMINDERS = 60;

/** Replaces this phone's routine reminders. */
export async function syncRoutineReminders(routines: Routine[], myUid: string) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
  );

  const mine = routines.filter((r) => r.time && (r.assigneeId === myUid || r.assigneeId == null));
  if (mine.length === 0) return;

  const now = new Date();
  const today = localDate(now);
  const reminders: { id: string; when: Date; routine: Routine }[] = [];
  for (const r of mine) {
    const { hour, minute } = parseTime(r.time!);
    for (let day = 0; day < DAYS_AHEAD; day++) {
      const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute, 0, 0);
      if (when <= now) continue;
      if (day === 0 && r.doneDate === today) continue;
      reminders.push({ id: `${PREFIX}${r.id}-${localDate(when)}`, when, routine: r });
    }
  }
  reminders.sort((a, b) => a.when.getTime() - b.when.getTime());
  for (const { id, when, routine } of reminders.slice(0, MAX_REMINDERS)) {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        title: `⏰ Time to: ${routine.title}`,
        body: `It's ${formatTime(routine.time!)}. Tap to check it off so your family knows.`,
        data: { url: '/routines' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNELS.reminders },
    }).catch(() => {});
  }
}
