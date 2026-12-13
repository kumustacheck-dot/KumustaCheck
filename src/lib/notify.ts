// Family notifications, sent directly from the phone (no server: Firebase
// Spark plan). For each recipient this:
//   1. adds the notice to their in-app inbox (users/{uid}/notifications),
//   2. sends a push notification to their devices through Expo's push service,
//   3. on Family Premium, adds a simulated SMS to the circle's SMS outbox.
//
// Works from the app and from background tasks (it loads what it needs).
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  writeBatch,
} from '@react-native-firebase/firestore';
import { auth, db } from './firebase';
import type { Member, NotificationType } from './types';

export type Channel = 'default' | 'sos' | 'reminders';

export interface Notice {
  type: NotificationType;
  title: string;
  body: string;
  /** App route opened when the notification is tapped, e.g. "/sos?id=abc". */
  url?: string;
  channel?: Channel;
  /** The family member this is about, so the app can show a Call button. */
  subjectUid?: string;
  /** Family Premium: also "text" this (SMS fallback, simulated in the pilot). */
  sms?: string;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const SMS_MAX_LENGTH = 160;
const SMS_SENDER = 'KumustaChk';
const SMS_TYPES: NotificationType[] = ['missed_checkin', 'sos', 'smart_alert', 'trip'];
const URGENT: NotificationType[] = ['sos', 'missed_checkin', 'smart_alert'];

export function smsText(body: string): string {
  const text = `${SMS_SENDER}: ${body}`.replace(/\s+/g, ' ').trim();
  return text.length <= SMS_MAX_LENGTH ? text : `${text.slice(0, SMS_MAX_LENGTH - 1)}…`;
}

export async function loadMembers(circleId: string): Promise<Member[]> {
  const snap = await getDocs(collection(db, 'circles', circleId, 'members'));
  return snap.docs.map((d) => ({ ...(d.data() as Member), uid: d.id }));
}

/** Everyone in the circle except `excludeUid`. */
export async function othersIn(circleId: string, excludeUid: string | null): Promise<string[]> {
  return (await loadMembers(circleId)).map((m) => m.uid).filter((u) => u !== excludeUid);
}

export async function notify(circleId: string, recipientUids: string[], notice: Notice): Promise<void> {
  const fromUid = auth.currentUser?.uid;
  const uids = [...new Set(recipientUids)];
  if (!fromUid || uids.length === 0) return;
  const members = await loadMembers(circleId);
  const recipients = members.filter((m) => uids.includes(m.uid));
  if (recipients.length === 0) return;

  // 1. In-app inboxes (+ simulated SMS on Premium), in one batch.
  const batch = writeBatch(db);
  for (const m of recipients) {
    batch.set(doc(collection(db, 'users', m.uid, 'notifications')), {
      type: notice.type,
      title: notice.title.slice(0, 120),
      body: notice.body.slice(0, 500),
      circleId,
      fromUid,
      url: notice.url ?? null,
      subjectUid: notice.subjectUid ?? null,
      read: false,
      handled: false,
      createdAt: serverTimestamp(),
    });
  }
  let smsCount = 0;
  if (notice.sms && SMS_TYPES.includes(notice.type)) {
    const circle = await getDoc(doc(db, 'circles', circleId));
    if (circle.data()?.plan === 'premium') {
      const text = smsText(notice.sms);
      for (const m of recipients) {
        if (!m.phoneNumber || m.smsAlerts === false) continue;
        batch.set(doc(collection(db, 'circles', circleId, 'smsOutbox')), {
          toUid: m.uid,
          toName: m.displayName,
          to: m.phoneNumber,
          text,
          kind: notice.type,
          status: 'simulated',
          fromUid,
          createdAt: serverTimestamp(),
        });
        smsCount++;
      }
    }
  }
  if (smsCount > 0) {
    batch.update(doc(db, 'circles', circleId), {
      [`smsCounts.${new Date().toISOString().slice(0, 7)}`]: increment(smsCount),
    });
  }
  await batch.commit();

  // 2. Push notifications.
  const urgent = URGENT.includes(notice.type);
  const messages = recipients.flatMap((m) =>
    (m.pushTokens ?? []).map((to) => ({
      to,
      title: notice.title,
      body: notice.body,
      data: { url: notice.url ?? '/notifications', type: notice.type },
      sound: 'default',
      priority: urgent ? 'high' : 'default',
      channelId: notice.channel ?? (urgent ? 'sos' : 'default'),
      interruptionLevel: urgent ? 'time-sensitive' : 'active',
    })),
  );
  if (messages.length === 0) return;
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(0, 100)),
    });
    if (!res.ok) console.warn('Push send failed', res.status);
  } catch (e) {
    // The inbox copy is already saved; push is best-effort.
    console.warn('Push send failed', e);
  }
}

/** Sends a test SMS to myself (Family Premium; simulated, appears in the SMS outbox). */
export async function sendTestSms(circleId: string, me: Member): Promise<number> {
  if (!me.phoneNumber) throw new Error('Add your mobile number in My profile first.');
  if (me.smsAlerts === false) throw new Error('Turn on SMS alerts first.');
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'circles', circleId, 'smsOutbox')), {
    toUid: me.uid,
    toName: me.displayName,
    to: me.phoneNumber,
    text: smsText('This is a test. SMS alerts are working for your family.'),
    kind: 'test',
    status: 'simulated',
    fromUid: me.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'circles', circleId), { [`smsCounts.${new Date().toISOString().slice(0, 7)}`]: increment(1) });
  await batch.commit();
  return 1;
}
