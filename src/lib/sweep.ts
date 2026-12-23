// The family "sweep": the checks a server would normally run on a schedule.
// On the free Firebase (Spark) plan there is no server, so every family
// member's phone runs these checks: when the app opens, every few minutes while
// it is open, and in the background (expo-background-task, at least every 15
// minutes when the phone allows it). Each alert is "claimed" in a Firestore
// transaction first, so it is sent once even if several phones run the sweep.
//
// Checks: missed check-ins (all plans); Smart Family Alerts and the weekly
// Family Pulse (Plus); overdue Safe Arrival trips (Premium); and the end of
// the simulated 30-day trial.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { onAuthStateChanged } from '@react-native-firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from '@react-native-firebase/firestore';
import { auth, db } from './firebase';
import { formatTime, localDate, localMinutes, parseTime } from './dates';
import { loadMembers, notify } from './notify';
import { writeLocal } from './localStore';
import { hasFeature, type PlanId } from './plans';
import { MISSED_GRACE_MINUTES } from './status';
import type { Circle, Member } from './types';

export const SWEEP_TASK = 'kumustacheck-family-sweep';

/** The missed-check-in alert is due by 11:45 PM at the latest. */
const LATEST_DUE_MINUTES = 23 * 60 + 45;
/** Minutes after the missed-check-in alert before escalating if nobody has followed up. */
const ESCALATE_AFTER_MINUTES = 120;
/** Minutes before an unresolved SOS is sent again. */
const SOS_REMIND_AFTER_MINUTES = 10;
const PULSE_TZ = 'Asia/Manila';
/** Don't run more often than this from one phone. */
const MIN_INTERVAL_MS = 2 * 60 * 1000;

export function alertDueMinutes(checkInTime: string): number {
  const { hour, minute } = parseTime(checkInTime);
  return Math.min(hour * 60 + minute + MISSED_GRACE_MINUTES, LATEST_DUE_MINUTES);
}

/** Is this member's check-in overdue enough to alert the family right now? */
export function isMissedCheckIn(m: Member, now: Date): boolean {
  const tz = m.timezone;
  const today = localDate(now, tz);
  if (m.lastCheckInDate === today || m.lastMissedAlertDate === today) return false;
  const due = alertDueMinutes(m.checkInTime);
  if (localMinutes(now, tz) < due) return false;
  // Don't alert on the day someone joins if they joined after the alert time.
  const joined = m.joinedAt?.toDate?.();
  if (joined && localDate(joined, tz) === today && localMinutes(joined, tz) >= due) return false;
  return true;
}

/** Applies `update` to a document only if `stillDue` says the alert hasn't been sent yet. Returns true if this phone won. */
async function claim(
  path: string[],
  update: Record<string, unknown>,
  stillDue: (data: Record<string, unknown>) => boolean,
): Promise<boolean> {
  const ref = doc(db, path[0], ...path.slice(1));
  try {
    return await runTransaction(db, async (tx) => {
      const fresh = await tx.get(ref);
      const data = fresh.data();
      if (!data || !stillDue(data)) return false;
      tx.update(ref, update);
      return true;
    });
  } catch {
    return false;
  }
}

let lastRun = 0;
let running = false;

export async function runSweep(circleId: string, force = false): Promise<void> {
  const nowMs = Date.now();
  if (running || (!force && nowMs - lastRun < MIN_INTERVAL_MS)) return;
  running = true;
  lastRun = nowMs;
  try {
    const circleSnap = await getDoc(doc(db, 'circles', circleId));
    const circle = circleSnap.data() as Omit<Circle, 'id'> | undefined;
    if (!circle) return;
    const plan: PlanId = circle.plan ?? 'free';
    const members = await loadMembers(circleId);
    const now = new Date(nowMs);
    const others = (uid: string) => circle.memberIds.filter((id) => id !== uid);

    // 1. Missed check-ins (all plans).
    for (const m of members) {
      if (!isMissedCheckIn(m, now)) continue;
      const today = localDate(now, m.timezone);
      const won = await claim(['circles', circleId, 'members', m.uid], { lastMissedAlertDate: today }, (d) =>
        d.lastCheckInDate !== today && d.lastMissedAlertDate !== today,
      );
      if (!won) continue;
      await notify(circleId, others(m.uid), {
        type: 'missed_checkin',
        title: `${m.displayName} hasn't checked in today`,
        body: `${m.displayName}'s check-in time was ${formatTime(m.checkInTime)}. Please call or visit to make sure ${m.displayName} is okay.`,
        url: '/',
        channel: 'sos',
        subjectUid: m.uid,
        sms: `${m.displayName} hasn't checked in today (due ${formatTime(m.checkInTime)}). Please call ${m.displayName} to make sure they're okay.`,
      }).catch(() => {});
      await notify(circleId, [m.uid], {
        type: 'missed_checkin',
        title: 'Your family has been notified',
        body: 'You haven\'t checked in today. Tap "I\'m Okay" to let them know you\'re safe.',
        url: '/check-in',
        channel: 'reminders',
        sms: "You haven't checked in today, so your family was told. Open KumustaCheck and tap I'm Okay.",
      }).catch(() => {});
    }

    // 2. Smart Family Alerts (Plus): escalate missed check-ins nobody followed up on.
    if (hasFeature(plan, 'smartAlerts')) {
      for (const m of members) {
        const today = localDate(now, m.timezone);
        if (m.lastMissedAlertDate !== today || m.lastCheckInDate === today) continue;
        if (m.lastFollowUp?.date === today || m.lastEscalationDate === today) continue;
        if (localMinutes(now, m.timezone) < alertDueMinutes(m.checkInTime) + ESCALATE_AFTER_MINUTES) continue;
        const won = await claim(['circles', circleId, 'members', m.uid], { lastEscalationDate: today }, (d) =>
          d.lastEscalationDate !== today &&
          d.lastCheckInDate !== today &&
          (d.lastFollowUp as { date?: string } | null)?.date !== today,
        );
        if (!won) continue;
        await notify(circleId, others(m.uid), {
          type: 'smart_alert',
          title: `⚠️ Still no word from ${m.displayName}`,
          body: `${m.displayName} hasn't checked in and no one has followed up yet. Please call ${m.displayName} now, then tap "I checked on ${m.displayName}".`,
          url: '/notifications',
          channel: 'sos',
          subjectUid: m.uid,
          sms: `Still no word from ${m.displayName} today and no one has followed up. Please call ${m.displayName} now.`,
        }).catch(() => {});
      }

      // Re-send an SOS nobody has resolved after 10 minutes.
      const open = await getDocs(query(collection(db, 'circles', circleId, 'sos'), where('resolvedAt', '==', null)));
      for (const d of open.docs) {
        const s = d.data();
        const created = s.createdAt?.toMillis?.() as number | undefined;
        if (s.remindedAt || !created || created > nowMs - SOS_REMIND_AFTER_MINUTES * 60_000) continue;
        const won = await claim(['circles', circleId, 'sos', d.id], { remindedAt: serverTimestamp() }, (x) => !x.resolvedAt && !x.remindedAt);
        if (!won) continue;
        await notify(circleId, others(s.uid), {
          type: 'smart_alert',
          title: `🚨 ${s.displayName}'s SOS is still open`,
          body: `No one has marked ${s.displayName} as safe yet. Please call them now.`,
          url: `/sos?id=${d.id}`,
          channel: 'sos',
          subjectUid: s.uid,
          sms: `${s.displayName}'s SOS is still open. No one has marked them safe yet. Please call them now.`,
        }).catch(() => {});
      }
    }

    // 3. Advanced location notifications (Premium): trips not finished by their expected time.
    if (hasFeature(plan, 'advancedLocationAlerts')) {
      const active = await getDocs(query(collection(db, 'circles', circleId, 'trips'), where('status', '==', 'active')));
      for (const d of active.docs) {
        const t = d.data();
        const expected = t.expectedBy?.toMillis?.() as number | undefined;
        if (!expected || t.overdueAlertedAt || expected > nowMs) continue;
        const won = await claim(['circles', circleId, 'trips', d.id], { overdueAlertedAt: serverTimestamp() }, (x) =>
          x.status === 'active' && !x.overdueAlertedAt,
        );
        if (!won) continue;
        const notifyUids: string[] = (t.notifyUids ?? []).filter((id: string) => circle.memberIds.includes(id));
        await notify(circleId, notifyUids, {
          type: 'smart_alert',
          title: `⏰ ${t.displayName} hasn't arrived at ${t.destinationName} yet`,
          body: `${t.displayName} expected to be there by now. Please call to check they're okay.`,
          url: '/safe-arrival',
          channel: 'sos',
          subjectUid: t.uid,
          sms: `${t.displayName} hasn't arrived at ${t.destinationName} yet and expected to be there by now. Please call them.`,
        }).catch(() => {});
        await notify(circleId, [t.uid], {
          type: 'trip',
          title: `Have you reached ${t.destinationName}?`,
          body: 'Your family was told you haven\'t arrived yet. Tap "I\'ve arrived" when you get there.',
          url: '/safe-arrival',
        }).catch(() => {});
      }
    }

    // 4. The simulated 30-day Family Plus trial has ended: back to Free.
    const trialEnd = circle.trialEndsAt?.toMillis?.();
    if (circle.plan === 'plus' && trialEnd && trialEnd <= nowMs) {
      const won = await claim(
        ['circles', circleId],
        { plan: 'free', trialEndsAt: null, planChangedBy: auth.currentUser?.uid ?? null, planChangedAt: serverTimestamp() },
        (x) => x.plan === 'plus' && !!x.trialEndsAt,
      );
      if (won) {
        await notify(circleId, circle.memberIds, {
          type: 'plan',
          title: 'Your Family Plus trial has ended',
          body: 'Your family is back on the Free plan. You can start Family Plus again anytime from Choose a Plan (pilot mode).',
          url: '/settings/plan',
        }).catch(() => {});
      }
    }

    // 5. Weekly Family Pulse (Plus): Sunday from 6 PM, Manila time.
    if (hasFeature(plan, 'familyPulse')) {
      const weekday = new Intl.DateTimeFormat('en-US', { timeZone: PULSE_TZ, weekday: 'short' }).format(now);
      const todayManila = localDate(now, PULSE_TZ);
      if (weekday === 'Sun' && localMinutes(now, PULSE_TZ) >= 18 * 60 && circle.lastPulseDate !== todayManila) {
        const won = await claim(['circles', circleId], { lastPulseDate: todayManila }, (x) => x.lastPulseDate !== todayManila);
        if (won) await sendWeeklyPulse(circleId, circle.memberIds, nowMs).catch(() => {});
      }
    }
    // Shown on Home as "Alerts checked … ago".
    writeLocal({ lastCheckAt: Date.now() });
  } catch (e) {
    console.warn('Family sweep failed', e);
  } finally {
    running = false;
  }
}

async function sendWeeklyPulse(circleId: string, memberIds: string[], nowMs: number) {
  const DAY = 86_400_000;
  const since = localDate(new Date(nowMs - 6 * DAY), PULSE_TZ);
  const sinceTs = Timestamp.fromMillis(nowMs - 7 * DAY);
  const col = (name: string) => collection(db, 'circles', circleId, name);
  const [checkins, posts, logs, trips] = await Promise.all([
    getDocs(query(col('checkins'), where('date', '>=', since))),
    getDocs(query(col('posts'), where('createdAt', '>=', sinceTs))),
    getDocs(query(col('routineLogs'), where('date', '>=', since))),
    getDocs(query(col('trips'), where('startedAt', '>=', sinceTs))),
  ]);
  const expected = memberIds.length * 7;
  const moments = posts.docs.filter((d) => ['photo', 'voice'].includes(d.data().type)).length;
  const arrivals = trips.docs.filter((d) => d.data().status === 'arrived').length;
  const parts = [`${Math.min(checkins.size, expected)} of ${expected} check-ins`];
  if (moments) parts.push(`${moments} Moment${moments === 1 ? '' : 's'}`);
  if (logs.size) parts.push(`${logs.size} routine${logs.size === 1 ? '' : 's'} done`);
  if (arrivals) parts.push(`${arrivals} safe arrival${arrivals === 1 ? '' : 's'}`);
  await notify(circleId, memberIds, {
    type: 'pulse',
    title: '💚 Your Family Pulse this week',
    body: `${parts.join(' · ')}. Tap to see how everyone is doing.`,
    url: '/pulse',
  });
}

// ---------------------------------------------------------------------------
// Background runs
// ---------------------------------------------------------------------------

function signedInUid(timeoutMs = 5000): Promise<string | null> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser.uid);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsub();
      resolve(null);
    }, timeoutMs);
    const unsub = onAuthStateChanged(auth, (user) => {
      clearTimeout(timer);
      unsub();
      resolve(user?.uid ?? null);
    });
  });
}

TaskManager.defineTask(SWEEP_TASK, async () => {
  try {
    const uid = await signedInUid();
    if (!uid) return BackgroundTask.BackgroundTaskResult.Success;
    const circleId: string | undefined = (await getDoc(doc(db, 'users', uid))).data()?.circleId;
    if (circleId) {
      await runSweep(circleId, true);
      // Proof that Android lets the app run with the screen off (see the battery guide).
      writeLocal({ lastBackgroundCheckAt: Date.now() });
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Asks the phone to run the sweep in the background (about every 15 minutes, when the OS allows). */
export async function registerBackgroundSweep() {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  if (!(await TaskManager.isTaskRegisteredAsync(SWEEP_TASK))) {
    await BackgroundTask.registerTaskAsync(SWEEP_TASK, { minimumInterval: 15 });
  }
}

export async function unregisterBackgroundSweep() {
  if (await TaskManager.isTaskRegisteredAsync(SWEEP_TASK)) await BackgroundTask.unregisterTaskAsync(SWEEP_TASK);
}
