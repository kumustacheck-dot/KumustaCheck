// SMS notifications (Family Premium): a text-message fallback for relatives
// who may not see an app notification.
//
// PILOT MODE: no SMS provider is connected and no real text messages are sent.
// Each message that WOULD be sent is saved in circles/{circleId}/smsOutbox so
// pilot testers can see exactly what each relative would receive. To go live,
// implement `deliver()` with an SMS provider (e.g. Semaphore) and set
// SMS_MODE=live; nothing else needs to change.
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

/** One SMS segment. Longer texts are trimmed so each alert costs one message. */
export const SMS_MAX_LENGTH = 160;
const SENDER = 'KumustaChk';

export type SmsKind = 'missed_checkin' | 'sos' | 'smart_alert' | 'trip' | 'test';

export function smsText(body: string): string {
  const text = `${SENDER}: ${body}`.replace(/\s+/g, ' ').trim();
  return text.length <= SMS_MAX_LENGTH ? text : `${text.slice(0, SMS_MAX_LENGTH - 1)}…`;
}

function monthKey(d: Date): string {
  return d.toISOString().slice(0, 7);
}

async function deliver(to: string, text: string): Promise<'simulated' | 'sent'> {
  if (process.env.SMS_MODE === 'live') {
    // Connect a real SMS provider here (not part of the pilot).
    throw new Error(`SMS_MODE=live but no SMS provider is configured (to ${to}, ${text.length} chars).`);
  }
  return 'simulated';
}

/**
 * Texts the given members, if the circle is on Family Premium and the member
 * has a mobile number and hasn't turned SMS alerts off.
 */
export async function sendSms(
  circleId: string,
  recipientUids: string[],
  body: string,
  kind: SmsKind,
  opts: { force?: boolean } = {},
): Promise<number> {
  const uids = [...new Set(recipientUids)];
  if (uids.length === 0) return 0;
  const db = getFirestore();
  const circleRef = db.collection('circles').doc(circleId);
  const circle = await circleRef.get();
  if (!opts.force && circle.get('plan') !== 'premium') return 0;

  const members = await db.getAll(...uids.map((uid) => circleRef.collection('members').doc(uid)));
  const text = smsText(body);
  const batch = db.batch();
  let count = 0;
  for (const m of members) {
    const phone: unknown = m.get('phoneNumber');
    if (!m.exists || typeof phone !== 'string' || !phone || m.get('smsAlerts') === false) continue;
    let status: 'simulated' | 'sent' | 'failed';
    try {
      status = await deliver(phone, text);
    } catch (e) {
      logger.error('SMS delivery failed', e);
      status = 'failed';
    }
    batch.set(circleRef.collection('smsOutbox').doc(), {
      toUid: m.id,
      toName: m.get('displayName') ?? '',
      to: phone,
      text,
      kind,
      status,
      createdAt: FieldValue.serverTimestamp(),
    });
    count++;
  }
  if (count > 0) {
    batch.update(circleRef, { [`smsCounts.${monthKey(new Date())}`]: FieldValue.increment(count) });
    await batch.commit();
  }
  return count;
}
