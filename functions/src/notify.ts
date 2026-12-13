import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { sendSms, type SmsKind } from './sms.js';

/** Android notification channels created by the app (src/lib/notifications.ts). */
export type Channel = 'default' | 'sos' | 'reminders';

export type NotificationType =
  | 'checkin'
  | 'missed_checkin'
  | 'followup'
  | 'sos'
  | 'sos_resolved'
  | 'routine'
  | 'post'
  | 'comment'
  | 'calendar'
  | 'location_request'
  | 'location_response'
  | 'plan'
  | 'trip'
  | 'pulse'
  | 'smart_alert'
  | 'support'
  | 'circle';

export interface Notice {
  type: NotificationType;
  title: string;
  body: string;
  circleId: string;
  /** App route opened when the notification is tapped, e.g. "/sos?id=abc". */
  url?: string;
  channel?: Channel;
  /** The family member this is about, so the app can show a Call button. */
  subjectUid?: string;
  /** Family Premium: also text this message to recipients (SMS fallback, simulated in the pilot). */
  sms?: string;
}

const SMS_KINDS: Partial<Record<NotificationType, SmsKind>> = {
  missed_checkin: 'missed_checkin',
  sos: 'sos',
  smart_alert: 'smart_alert',
  trip: 'trip',
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: 'default';
  priority: 'default' | 'high';
  channelId: Channel;
  interruptionLevel?: 'active' | 'time-sensitive' | 'critical';
}

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/**
 * Saves the notice in each recipient's in-app inbox and sends a push
 * notification (through Expo's push service) to each of their devices.
 */
export async function notify(recipientUids: string[], notice: Notice): Promise<void> {
  const uids = [...new Set(recipientUids)];
  if (uids.length === 0) return;
  const db = getFirestore();

  // 1. In-app inbox (Alerts tab).
  const batch = db.batch();
  for (const uid of uids) {
    batch.set(db.collection('users').doc(uid).collection('notifications').doc(), {
      type: notice.type,
      title: notice.title,
      body: notice.body,
      circleId: notice.circleId,
      url: notice.url ?? null,
      subjectUid: notice.subjectUid ?? null,
      read: false,
      handled: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();

  // 2. Push notifications.
  const users = await db.getAll(...uids.map((uid) => db.collection('users').doc(uid)));
  const urgent = notice.type === 'sos' || notice.type === 'missed_checkin';
  const messages: { uid: string; message: ExpoMessage }[] = [];
  for (const user of users) {
    const tokens: string[] = user.get('pushTokens') ?? [];
    for (const token of tokens) {
      messages.push({
        uid: user.id,
        message: {
          to: token,
          title: notice.title,
          body: notice.body,
          data: { url: notice.url ?? '/alerts', type: notice.type },
          sound: 'default',
          priority: urgent ? 'high' : 'default',
          channelId: notice.channel ?? (urgent ? 'sos' : 'default'),
          interruptionLevel: urgent ? 'time-sensitive' : 'active',
        },
      });
    }
  }

  for (let i = 0; i < messages.length; i += EXPO_BATCH_SIZE) {
    const chunk = messages.slice(i, i + EXPO_BATCH_SIZE);
    try {
      const tickets = await sendToExpo(chunk.map((c) => c.message));
      await removeDeadTokens(chunk, tickets);
    } catch (e) {
      logger.error('Push send failed', e);
    }
  }

  // 3. SMS fallback (Family Premium only; checked inside sendSms).
  const kind = SMS_KINDS[notice.type];
  if (notice.sms && kind) {
    try {
      await sendSms(notice.circleId, uids, notice.sms, kind);
    } catch (e) {
      logger.error('SMS fallback failed', e);
    }
  }
}

async function sendToExpo(messages: ExpoMessage[]): Promise<ExpoTicket[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  // Optional: set when "Enhanced push security" is turned on for the Expo project.
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { data?: ExpoTicket[] };
  return json.data ?? [];
}

async function removeDeadTokens(sent: { uid: string; message: ExpoMessage }[], tickets: ExpoTicket[]) {
  const db = getFirestore();
  const writes: Promise<unknown>[] = [];
  tickets.forEach((ticket, i) => {
    if (ticket.status === 'error') {
      logger.warn('Push ticket error', ticket);
      if (ticket.details?.error === 'DeviceNotRegistered' && sent[i]) {
        writes.push(
          db
            .collection('users')
            .doc(sent[i].uid)
            .update({ pushTokens: FieldValue.arrayRemove(sent[i].message.to) }),
        );
      }
    }
  });
  await Promise.all(writes);
}
