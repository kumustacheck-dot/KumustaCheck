import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { notify } from './notify.js';
import { sendSms } from './sms.js';
import {
  alertDueMinutes,
  formatTime12,
  isValidTime,
  isValidTimeZone,
  localDate,
  localMinutes,
} from './time.js';

/** Singapore: closest region to the Philippines. Must match FUNCTIONS_REGION in the app. */
const REGION = 'asia-southeast1';

initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 10 });
const db = getFirestore();

// Plan limits (Table 1.1). Keep in step with src/lib/plans.ts in the app.
const PLAN_MAX_MEMBERS = { free: 2, basic: 4, plus: 6, premium: 10 } as const;
type PlanId = keyof typeof PLAN_MAX_MEMBERS;
const isPlanId = (p: unknown): p is PlanId => typeof p === 'string' && p in PLAN_MAX_MEMBERS;
const PLAN_NAMES: Record<PlanId, string> = { free: 'Free', basic: 'Family Basic', plus: 'Family Plus', premium: 'Family Premium' };
/** Plans that include Family Basic features (calendar, on-demand location, Moments). */
const BASIC_OR_ABOVE: PlanId[] = ['basic', 'plus', 'premium'];
const PLUS_OR_ABOVE: PlanId[] = ['plus', 'premium'];
const DAY_MS = 86_400_000;

/** Turns off Family Plus features that keep running on their own (live location) when a circle drops below Plus. */
async function stopPlusFeatures(circleId: string) {
  const live = await db.collection('circles').doc(circleId).collection('members').where('liveUntil', '!=', null).get();
  const batch = db.batch();
  live.docs.forEach((d) => batch.update(d.ref, { liveUntil: null, liveLocation: null }));
  if (!live.empty) await batch.commit();
}

/** Cached plan lookups for scheduled jobs. */
function planCache() {
  const cache = new Map<string, { plan: PlanId; memberIds: string[] }>();
  return async (circleRef: DocumentReference) => {
    let c = cache.get(circleRef.id);
    if (!c) {
      const snap = await circleRef.get();
      const plan = snap.get('plan');
      c = { plan: isPlanId(plan) ? plan : 'free', memberIds: snap.get('memberIds') ?? [] };
      cache.set(circleRef.id, c);
    }
    return c;
  };
}
const TRIAL_DAYS = 30;

// Invite codes avoid look-alike characters (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function requireUid(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please sign in first.');
  return req.auth.uid;
}

interface MemberInput {
  displayName: string;
  phoneNumber: string | null;
  checkInTime: string;
  timezone: string;
}

function parseMemberInput(data: Record<string, unknown>): MemberInput {
  const displayName = typeof data.displayName === 'string' ? data.displayName.trim() : '';
  if (!displayName || displayName.length > 60) {
    throw new HttpsError('invalid-argument', 'Please enter your name (up to 60 characters).');
  }
  if (!isValidTime(data.checkInTime)) throw new HttpsError('invalid-argument', 'Please choose a check-in time.');
  const timezone = isValidTimeZone(data.timezone) ? data.timezone : 'Asia/Manila';
  const phoneNumber = typeof data.phoneNumber === 'string' && /^\+\d{8,15}$/.test(data.phoneNumber) ? data.phoneNumber : null;
  return { displayName, phoneNumber, checkInTime: data.checkInTime, timezone };
}

function newMember(uid: string, input: MemberInput, role: 'owner' | 'member') {
  return {
    uid,
    displayName: input.displayName,
    phoneNumber: input.phoneNumber,
    allowLocationRequests: false,
    lastLocation: null,
    lastFollowUp: null,
    role,
    checkInTime: input.checkInTime,
    timezone: input.timezone,
    lastCheckInDate: null,
    lastCheckInAt: null,
    lastMissedAlertDate: null,
    joinedAt: FieldValue.serverTimestamp(),
  };
}

function randomCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return code;
}

async function uniqueInviteCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode();
    if (!(await db.collection('inviteCodes').doc(code).get()).exists) return code;
  }
  throw new HttpsError('internal', 'Could not create an invite code. Please try again.');
}

async function otherMemberIds(circleId: string, excludeUid: string | null): Promise<string[]> {
  const circle = await db.collection('circles').doc(circleId).get();
  const ids: string[] = circle.get('memberIds') ?? [];
  return ids.filter((id) => id !== excludeUid);
}

// ---------------------------------------------------------------------------
// Family circle membership (callable from the app)
// ---------------------------------------------------------------------------

export const createCircle = onCall(async (req) => {
  const uid = requireUid(req);
  const data = (req.data ?? {}) as Record<string, unknown>;
  const input = parseMemberInput(data);
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 60) throw new HttpsError('invalid-argument', 'Please name your family circle.');

  const code = await uniqueInviteCode();
  const circleRef = db.collection('circles').doc();
  const userRef = db.collection('users').doc(uid);

  await db.runTransaction(async (tx) => {
    const user = await tx.get(userRef);
    if (user.get('circleId')) throw new HttpsError('failed-precondition', 'You are already in a family circle.');
    tx.set(circleRef, {
      name,
      ownerId: uid,
      plan: 'free',
      inviteCode: code,
      memberIds: [uid],
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(circleRef.collection('members').doc(uid), newMember(uid, input, 'owner'));
    tx.set(db.collection('inviteCodes').doc(code), { circleId: circleRef.id });
    tx.set(userRef, { circleId: circleRef.id, displayName: input.displayName, phoneNumber: input.phoneNumber }, { merge: true });
  });

  logger.info('Circle created', { circleId: circleRef.id, uid });
  return { circleId: circleRef.id };
});

export const joinCircle = onCall(async (req) => {
  const uid = requireUid(req);
  const data = (req.data ?? {}) as Record<string, unknown>;
  const input = parseMemberInput(data);
  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
  if (code.length !== CODE_LENGTH) throw new HttpsError('invalid-argument', 'Invite codes have 6 characters.');

  const invite = await db.collection('inviteCodes').doc(code).get();
  if (!invite.exists) throw new HttpsError('not-found', 'That invite code wasn\'t found.');
  const circleId: string = invite.get('circleId');
  const circleRef = db.collection('circles').doc(circleId);
  const userRef = db.collection('users').doc(uid);

  await db.runTransaction(async (tx) => {
    const [circle, user] = await Promise.all([tx.get(circleRef), tx.get(userRef)]);
    if (!circle.exists) throw new HttpsError('not-found', 'That family circle no longer exists.');
    if (user.get('circleId')) throw new HttpsError('failed-precondition', 'You are already in a family circle.');
    const memberIds: string[] = circle.get('memberIds') ?? [];
    if (memberIds.includes(uid)) return;
    const plan: PlanId = isPlanId(circle.get('plan')) ? circle.get('plan') : 'free';
    if (memberIds.length >= PLAN_MAX_MEMBERS[plan]) {
      throw new HttpsError(
        'resource-exhausted',
        `This family circle is full (${PLAN_MAX_MEMBERS[plan]} members on its current plan). Ask the circle owner to switch plans.`,
      );
    }
    tx.update(circleRef, { memberIds: FieldValue.arrayUnion(uid) });
    tx.set(circleRef.collection('members').doc(uid), newMember(uid, input, 'member'));
    tx.set(userRef, { circleId, displayName: input.displayName, phoneNumber: input.phoneNumber }, { merge: true });
  });

  await notify(await otherMemberIds(circleId, uid), {
    type: 'circle',
    circleId,
    title: 'New family member',
    body: `${input.displayName} joined your family circle.`,
    url: '/settings/members',
  });
  return { circleId };
});

export const leaveCircle = onCall(async (req) => {
  const uid = requireUid(req);
  const userRef = db.collection('users').doc(uid);
  let circleRef: DocumentReference | null = null;
  let deleted = false;
  let name = '';

  await db.runTransaction(async (tx) => {
    const user = await tx.get(userRef);
    const circleId: string | undefined = user.get('circleId');
    if (!circleId) return;
    circleRef = db.collection('circles').doc(circleId);
    const circle = await tx.get(circleRef);
    const memberRef = circleRef.collection('members').doc(uid);
    const member = await tx.get(memberRef);
    name = member.get('displayName') ?? user.get('displayName') ?? 'A member';

    tx.update(userRef, { circleId: null });
    if (!circle.exists) return;
    const remaining = ((circle.get('memberIds') ?? []) as string[]).filter((id) => id !== uid);
    tx.delete(memberRef);

    if (remaining.length === 0) {
      tx.delete(circleRef);
      tx.delete(db.collection('inviteCodes').doc(circle.get('inviteCode')));
      deleted = true;
      return;
    }
    const update: Record<string, unknown> = { memberIds: FieldValue.arrayRemove(uid) };
    if (circle.get('ownerId') === uid) {
      // Hand ownership to the longest-standing remaining member.
      update.ownerId = remaining[0];
      tx.update(circleRef.collection('members').doc(remaining[0]), { role: 'owner' });
    }
    tx.update(circleRef, update);
  });

  const ref = circleRef as DocumentReference | null;
  if (ref && deleted) {
    // Remove the circle's check-ins, posts, routines and SOS history too, and its photos and voice messages.
    await db.recursiveDelete(ref);
    await getStorage().bucket().deleteFiles({ prefix: `circles/${ref.id}/` }).catch((e) => logger.warn('Media cleanup failed', e));
  } else if (ref) {
    await notify(await otherMemberIds(ref.id, null), {
      type: 'circle',
      circleId: ref.id,
      title: 'Family circle update',
      body: `${name} left your family circle.`,
      url: '/settings/members',
    });
  }
  return { ok: true };
});

/**
 * PILOT MODE plan switcher. There is no payment gateway: any member of the
 * circle can switch its plan, and the change applies immediately so pilot
 * testers and panelists can try locked and unlocked features.
 * `trial: true` starts the simulated 30-day Family Plus trial.
 */
export const setPlan = onCall(async (req) => {
  const uid = requireUid(req);
  const data = (req.data ?? {}) as { plan?: unknown; trial?: unknown };
  const plan = data.plan;
  if (!isPlanId(plan)) throw new HttpsError('invalid-argument', 'Unknown plan.');
  const trial = data.trial === true && plan === 'plus';
  const user = await db.collection('users').doc(uid).get();
  const circleId: string | undefined = user.get('circleId');
  if (!circleId) throw new HttpsError('failed-precondition', 'You are not in a family circle.');
  const circleRef = db.collection('circles').doc(circleId);

  await db.runTransaction(async (tx) => {
    const circle = await tx.get(circleRef);
    const memberIds: string[] = circle.get('memberIds') ?? [];
    if (!memberIds.includes(uid)) throw new HttpsError('permission-denied', 'You are not in this family circle.');
    if (memberIds.length > PLAN_MAX_MEMBERS[plan]) {
      throw new HttpsError(
        'failed-precondition',
        `Your circle has ${memberIds.length} members, more than ${PLAN_NAMES[plan]} allows (${PLAN_MAX_MEMBERS[plan]}).`,
      );
    }
    tx.update(circleRef, {
      plan,
      planChangedBy: uid,
      planChangedAt: FieldValue.serverTimestamp(),
      trialEndsAt: trial ? Timestamp.fromMillis(Date.now() + TRIAL_DAYS * 86_400_000) : null,
    });
  });

  if (!PLUS_OR_ABOVE.includes(plan)) await stopPlusFeatures(circleId);

  const name: string = user.get('displayName') ?? 'A family member';
  await notify(await otherMemberIds(circleId, uid), {
    type: 'plan',
    circleId,
    title: trial ? 'Family Plus trial started' : `Now on ${PLAN_NAMES[plan]}`,
    body: trial
      ? `${name} started a ${TRIAL_DAYS}-day free trial of Family Plus (pilot mode).`
      : `${name} switched your family to ${PLAN_NAMES[plan]} (pilot mode, no payment).`,
    url: '/settings/plan',
  });
  return { plan, trial };
});

/** Family Premium: sends a test SMS to the caller (simulated in the pilot: it appears in the SMS outbox). */
export const sendTestSms = onCall(async (req) => {
  const uid = requireUid(req);
  const user = await db.collection('users').doc(uid).get();
  const circleId: string | undefined = user.get('circleId');
  if (!circleId) throw new HttpsError('failed-precondition', 'You are not in a family circle.');
  const circle = await db.collection('circles').doc(circleId).get();
  if (!(circle.get('memberIds') ?? []).includes(uid)) throw new HttpsError('permission-denied', 'You are not in this family circle.');
  if (circle.get('plan') !== 'premium') throw new HttpsError('failed-precondition', 'SMS notifications are part of Family Premium.');
  const member = await circle.ref.collection('members').doc(uid).get();
  if (!member.get('phoneNumber')) throw new HttpsError('failed-precondition', 'Add your mobile number in your profile first.');
  if (member.get('smsAlerts') === false) throw new HttpsError('failed-precondition', 'Turn on SMS alerts first.');
  const last = member.get('lastTestSmsAt');
  if (last instanceof Timestamp && Date.now() - last.toMillis() < 60_000) {
    throw new HttpsError('resource-exhausted', 'Please wait a minute before sending another test.');
  }
  await member.ref.update({ lastTestSmsAt: FieldValue.serverTimestamp() });
  const sent = await sendSms(circleId, [uid], 'This is a test. SMS alerts are working for your family.', 'test');
  return { sent };
});

/** "I checked on them": records who followed up on today's missed check-in and tells the family. */
export const checkedOn = onCall(async (req) => {
  const uid = requireUid(req);
  const subjectUid = (req.data as { subjectUid?: unknown } | undefined)?.subjectUid;
  if (typeof subjectUid !== 'string' || !subjectUid) throw new HttpsError('invalid-argument', 'Missing family member.');
  const user = await db.collection('users').doc(uid).get();
  const circleId: string | undefined = user.get('circleId');
  if (!circleId) throw new HttpsError('failed-precondition', 'You are not in a family circle.');
  const members = db.collection('circles').doc(circleId).collection('members');
  const [me, subject] = await Promise.all([members.doc(uid).get(), members.doc(subjectUid).get()]);
  if (!me.exists || !subject.exists) throw new HttpsError('permission-denied', 'You are not in the same family circle.');

  const byName: string = me.get('displayName');
  const subjectName: string = subject.get('displayName');
  const tz = isValidTimeZone(subject.get('timezone')) ? subject.get('timezone') : 'Asia/Manila';
  await subject.ref.update({ lastFollowUp: { date: localDate(new Date(), tz), byUid: uid, byName } });

  const others = (await otherMemberIds(circleId, uid)).filter((id) => id !== subjectUid);
  await notify(others, {
    type: 'followup',
    circleId,
    title: `${byName} checked on ${subjectName}`,
    body: `${byName} followed up on ${subjectName}'s missed check-in.`,
    url: '/',
    subjectUid,
  });
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Notifications triggered by family activity
// ---------------------------------------------------------------------------

export const onCheckIn = onDocumentCreated('circles/{circleId}/checkins/{checkInId}', async (event) => {
  const data = event.data?.data();
  if (!data) return;
  const { circleId } = event.params;
  await notify(await otherMemberIds(circleId, data.uid), {
    type: 'checkin',
    circleId,
    title: `${data.displayName} is okay ✅`,
    body: `${data.displayName} checked in today.`,
    url: '/',
  });
  await lateStreakAlert(circleId, data.uid);
});

/**
 * Smart Family Alert (Family Plus): when a member checks in late three days
 * in a row, gently let the family know once, so someone can ask how they are.
 */
async function lateStreakAlert(circleId: string, uid: string) {
  const circleRef = db.collection('circles').doc(circleId);
  const [circle, member] = await Promise.all([circleRef.get(), circleRef.collection('members').doc(uid).get()]);
  if (!PLUS_OR_ABOVE.includes(circle.get('plan')) || !member.exists) return;
  const checkInTime = member.get('checkInTime');
  if (!isValidTime(checkInTime)) return;
  const tz = isValidTimeZone(member.get('timezone')) ? member.get('timezone') : 'Asia/Manila';
  const due = alertDueMinutes(checkInTime);

  const recent = await circleRef.collection('checkins').where('uid', '==', uid).orderBy('date', 'desc').limit(4).get();
  const days = recent.docs.map((d) => {
    const at = d.get('at') instanceof Timestamp ? (d.get('at') as Timestamp).toDate() : null;
    return { date: d.get('date') as string, late: !!at && localMinutes(at, tz) >= due };
  });
  if (days.length < 3) return;
  const [d0, d1, d2, d3] = days;
  const consecutive = addDays(d1.date, 1) === d0.date && addDays(d2.date, 1) === d1.date;
  // Alert only when the streak reaches exactly three days, not every day after.
  const streakStartsAtThree = !d3 || !d3.late || addDays(d3.date, 1) !== d2.date;
  if (!consecutive || !d0.late || !d1.late || !d2.late || !streakStartsAtThree) return;

  const name: string = member.get('displayName');
  await notify(await otherMemberIds(circleId, uid), {
    type: 'smart_alert',
    circleId,
    title: `${name} has checked in late 3 days in a row`,
    body: `Maybe give ${name} a call to see how they're doing.`,
    url: '/pulse',
    subjectUid: uid,
  });
}

export const onSosCreated = onDocumentCreated('circles/{circleId}/sos/{sosId}', async (event) => {
  const data = event.data?.data();
  if (!data) return;
  const { circleId, sosId } = event.params;
  await notify(await otherMemberIds(circleId, data.uid), {
    type: 'sos',
    circleId,
    title: `🚨 SOS from ${data.displayName}`,
    body: data.location
      ? `${data.displayName} needs help. Tap to see their location.`
      : `${data.displayName} needs help. Please call them now.`,
    url: `/sos?id=${sosId}`,
    channel: 'sos',
    subjectUid: data.uid,
    sms: data.location
      ? `SOS! ${data.displayName} needs help. Call them now. Location: https://maps.google.com/?q=${data.location.latitude},${data.location.longitude}`
      : `SOS! ${data.displayName} needs help. Please call them now.`,
  });
});

export const onSosUpdated = onDocumentUpdated('circles/{circleId}/sos/{sosId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.resolvedAt || !after.resolvedAt) return;
  const { circleId, sosId } = event.params;
  await notify(await otherMemberIds(circleId, after.resolvedBy), {
    type: 'sos_resolved',
    circleId,
    title: 'SOS resolved',
    body:
      after.resolvedBy === after.uid
        ? `${after.displayName} says they're safe now.`
        : `${after.resolvedByName} marked ${after.displayName} as safe.`,
    url: `/sos?id=${sosId}`,
  });
});

export const onRoutineUpdated = onDocumentUpdated('circles/{circleId}/routines/{routineId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || !after.doneDate || after.doneDate === before.doneDate) return;
  const { circleId, routineId } = event.params;
  // Kept for Family Pulse highlights.
  await db
    .collection('circles')
    .doc(circleId)
    .collection('routineLogs')
    .doc(`${routineId}_${after.doneDate}`)
    .set({
      routineId,
      title: after.title,
      doneBy: after.doneBy,
      doneByName: after.doneByName,
      date: after.doneDate,
      at: FieldValue.serverTimestamp(),
    });
  await notify(await otherMemberIds(circleId, after.doneBy), {
    type: 'routine',
    circleId,
    title: 'Routine done ✔️',
    body: `${after.doneByName} completed "${after.title}".`,
    url: '/routines',
  });
});

export const onPostCreated = onDocumentCreated('circles/{circleId}/posts/{postId}', async (event) => {
  const data = event.data?.data();
  if (!data) return;
  const { circleId, postId } = event.params;
  const text: string = data.text ?? '';
  const short = text.length > 140 ? `${text.slice(0, 137)}…` : text;
  const type: string = data.type;

  // Count Kumusta Moments per month (Manila time) for the monthly limit below Premium.
  if (type === 'photo' || type === 'voice') {
    const month = localDate(new Date(), 'Asia/Manila').slice(0, 7);
    await db.collection('circles').doc(circleId).update({ [`momentCounts.${month}`]: FieldValue.increment(1) });
  }

  const title =
    type === 'location'
      ? `📍 ${data.authorName} shared their location`
      : type === 'photo'
        ? `📷 ${data.authorName} shared a Kumusta Moment`
        : type === 'voice'
          ? `🎙️ ${data.authorName} sent a voice message`
          : data.authorName;
  const body =
    type === 'location' ? short || 'Tap to see where they are.' : type === 'photo' || type === 'voice' ? short || 'Tap to see it.' : short;
  await notify(await otherMemberIds(circleId, data.authorId), {
    type: 'post',
    circleId,
    title,
    body,
    url: type === 'update' ? '/feed' : `/post/${postId}`,
  });
});

/** Removes a deleted post's photo or voice file and its comments. */
export const onPostDeleted = onDocumentDeleted('circles/{circleId}/posts/{postId}', async (event) => {
  const data = event.data?.data();
  if (data?.mediaPath) {
    await getStorage().bucket().file(data.mediaPath).delete({ ignoreNotFound: true }).catch((e) => logger.warn('Media delete failed', e));
  }
  if (event.data) await db.recursiveDelete(event.data.ref.collection('comments'));
});

export const onCommentCreated = onDocumentCreated('circles/{circleId}/posts/{postId}/comments/{commentId}', async (event) => {
  const data = event.data?.data();
  if (!data) return;
  const { circleId, postId } = event.params;
  const postRef = db.collection('circles').doc(circleId).collection('posts').doc(postId);
  const post = await postRef.get();
  if (!post.exists) return;
  await postRef.update({ commentCount: FieldValue.increment(1) });
  const authorId: string = post.get('authorId');
  if (authorId === data.authorId) return;
  const text: string = data.text ?? '';
  await notify([authorId], {
    type: 'comment',
    circleId,
    title: `${data.authorName} commented on your post`,
    body: text.length > 140 ? `${text.slice(0, 137)}…` : text,
    url: `/post/${postId}`,
  });
});

export const onCommentDeleted = onDocumentDeleted('circles/{circleId}/posts/{postId}/comments/{commentId}', async (event) => {
  const { circleId, postId } = event.params;
  const postRef = db.collection('circles').doc(circleId).collection('posts').doc(postId);
  if ((await postRef.get()).exists) await postRef.update({ commentCount: FieldValue.increment(-1) });
});

// ---------------------------------------------------------------------------
// On-demand location (Family Basic)
// ---------------------------------------------------------------------------

export const onLocationRequestCreated = onDocumentCreated('circles/{circleId}/locationRequests/{requestId}', async (event) => {
  const data = event.data?.data();
  if (!data) return;
  const { circleId } = event.params;
  await notify([data.toUid], {
    type: 'location_request',
    circleId,
    title: `${data.fromName} asked for your location`,
    body: 'Open KumustaCheck to share it once, or decline.',
    url: '/location',
    subjectUid: data.fromUid,
  });
});

export const onLocationRequestUpdated = onDocumentUpdated('circles/{circleId}/locationRequests/{requestId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status !== 'pending' || after.status === 'pending') return;
  const { circleId } = event.params;
  const shared = after.status === 'shared';
  await notify([after.fromUid], {
    type: 'location_response',
    circleId,
    title: shared ? `📍 ${after.toName} shared their location` : `${after.toName} declined your location request`,
    body: shared ? 'Tap to see where they are.' : 'You can call them instead.',
    url: '/location',
    subjectUid: after.toUid,
  });
});

// ---------------------------------------------------------------------------
// Safe Arrival (Family Plus)
// ---------------------------------------------------------------------------

async function tripRecipients(circleId: string, trip: FirebaseFirestore.DocumentData): Promise<string[]> {
  const memberIds = await otherMemberIds(circleId, trip.uid);
  const wanted: unknown[] = Array.isArray(trip.notifyUids) ? trip.notifyUids : [];
  return memberIds.filter((id) => wanted.includes(id));
}

export const onTripCreated = onDocumentCreated('circles/{circleId}/trips/{tripId}', async (event) => {
  const trip = event.data?.data();
  if (!trip || trip.status !== 'active') return;
  const { circleId } = event.params;
  await notify(await tripRecipients(circleId, trip), {
    type: 'trip',
    circleId,
    title: `${trip.displayName} is on the way 🚗`,
    body: `${trip.displayName} is heading to ${trip.destinationName}. You'll be told when they arrive.`,
    url: '/safe-arrival',
    subjectUid: trip.uid,
  });
});

export const onTripUpdated = onDocumentUpdated('circles/{circleId}/trips/{tripId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status !== 'active' || after.status === 'active') return;
  const { circleId } = event.params;
  const arrived = after.status === 'arrived';
  await notify(await tripRecipients(circleId, after), {
    type: 'trip',
    circleId,
    title: arrived ? `${after.displayName} arrived safely ✅` : `${after.displayName} cancelled their trip`,
    body: arrived
      ? `${after.displayName} has arrived at ${after.destinationName}.`
      : `${after.displayName} is no longer heading to ${after.destinationName}.`,
    url: '/safe-arrival',
    subjectUid: after.uid,
    sms: arrived ? `${after.displayName} arrived safely at ${after.destinationName}.` : undefined,
  });
});

// ---------------------------------------------------------------------------
// Family Pulse weekly summary (Family Plus)
// ---------------------------------------------------------------------------

/** Every Sunday at 6 PM (Manila): send each Family Plus circle a summary of its week. */
export const weeklyPulse = onSchedule(
  { schedule: 'every sunday 18:00', timeZone: 'Asia/Manila', retryCount: 1 },
  async () => {
    const now = Date.now();
    const since = localDate(new Date(now - 6 * DAY_MS), 'Asia/Manila');
    const sinceTs = Timestamp.fromMillis(now - 7 * DAY_MS);
    const circles = await db.collection('circles').where('plan', 'in', PLUS_OR_ABOVE).get();
    let sent = 0;
    for (const circle of circles.docs) {
      const memberIds: string[] = circle.get('memberIds') ?? [];
      if (memberIds.length === 0) continue;
      const [checkins, posts, logs, trips] = await Promise.all([
        circle.ref.collection('checkins').where('date', '>=', since).get(),
        circle.ref.collection('posts').where('createdAt', '>=', sinceTs).get(),
        circle.ref.collection('routineLogs').where('date', '>=', since).get(),
        circle.ref.collection('trips').where('startedAt', '>=', sinceTs).get(),
      ]);
      const expected = memberIds.length * 7;
      const moments = posts.docs.filter((d) => ['photo', 'voice'].includes(d.get('type'))).length;
      const arrivals = trips.docs.filter((d) => d.get('status') === 'arrived').length;
      const parts = [`${Math.min(checkins.size, expected)} of ${expected} check-ins`];
      if (moments) parts.push(`${moments} Moment${moments === 1 ? '' : 's'}`);
      if (logs.size) parts.push(`${logs.size} routine${logs.size === 1 ? '' : 's'} done`);
      if (arrivals) parts.push(`${arrivals} safe arrival${arrivals === 1 ? '' : 's'}`);
      await notify(memberIds, {
        type: 'pulse',
        circleId: circle.id,
        title: '💚 Your Family Pulse this week',
        body: `${parts.join(' · ')}. Tap to see how everyone is doing.`,
        url: '/pulse',
      });
      sent++;
    }
    logger.info('Weekly pulse sent', { circles: sent });
  },
);

// ---------------------------------------------------------------------------
// Smart Family Alerts (Family Plus)
// ---------------------------------------------------------------------------

/** Minutes after the missed-check-in alert before escalating if nobody has followed up. */
const ESCALATE_AFTER_MINUTES = 120;
/** Minutes before an unresolved SOS is sent again. */
const SOS_REMIND_AFTER_MINUTES = 10;

/**
 * Every 5 minutes:
 * - a missed check-in that nobody has followed up on 2 hours later is sent again, urgently;
 * - an SOS still unresolved after 10 minutes is sent again.
 */
export const smartAlertsSweep = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'Asia/Manila', retryCount: 0 },
  async () => {
    const now = new Date();
    const planOf = planCache();
    let escalated = 0;
    let sosReminded = 0;

    const missed = await db.collectionGroup('members').where('lastMissedAlertDate', '!=', null).get();
    for (const doc of missed.docs) {
      const m = doc.data();
      const circleRef = doc.ref.parent.parent;
      if (!circleRef || !isValidTime(m.checkInTime)) continue;
      const tz = isValidTimeZone(m.timezone) ? m.timezone : 'Asia/Manila';
      const today = localDate(now, tz);
      if (m.lastMissedAlertDate !== today || m.lastCheckInDate === today) continue;
      if (m.lastFollowUp?.date === today || m.lastEscalationDate === today) continue;
      if (localMinutes(now, tz) < alertDueMinutes(m.checkInTime) + ESCALATE_AFTER_MINUTES) continue;
      const circle = await planOf(circleRef);
      if (!PLUS_OR_ABOVE.includes(circle.plan)) continue;

      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        if (!fresh.exists || fresh.get('lastEscalationDate') === today || fresh.get('lastCheckInDate') === today) return false;
        if (fresh.get('lastFollowUp')?.date === today) return false;
        tx.update(doc.ref, { lastEscalationDate: today });
        return true;
      });
      if (!claimed) continue;

      const name: string = m.displayName;
      await notify(circle.memberIds.filter((id) => id !== doc.id), {
        type: 'smart_alert',
        circleId: circleRef.id,
        title: `⚠️ Still no word from ${name}`,
        body: `${name} hasn't checked in and no one has followed up yet. Please call ${name} now, then tap "I checked on ${name}".`,
        url: '/notifications',
        channel: 'sos',
        subjectUid: doc.id,
        sms: `Still no word from ${name} today and no one has followed up. Please call ${name} now.`,
      });
      escalated++;
    }

    const cutoff = now.getTime() - SOS_REMIND_AFTER_MINUTES * 60_000;
    const open = await db.collectionGroup('sos').where('resolvedAt', '==', null).get();
    for (const doc of open.docs) {
      const s = doc.data();
      const circleRef = doc.ref.parent.parent;
      const createdAt = s.createdAt instanceof Timestamp ? s.createdAt.toMillis() : null;
      if (!circleRef || s.remindedAt || createdAt === null || createdAt > cutoff) continue;
      const circle = await planOf(circleRef);
      if (!PLUS_OR_ABOVE.includes(circle.plan)) continue;

      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        if (!fresh.exists || fresh.get('resolvedAt') || fresh.get('remindedAt')) return false;
        tx.update(doc.ref, { remindedAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (!claimed) continue;

      await notify(circle.memberIds.filter((id) => id !== s.uid), {
        type: 'smart_alert',
        circleId: circleRef.id,
        title: `🚨 ${s.displayName}'s SOS is still open`,
        body: `No one has marked ${s.displayName} as safe yet. Please call them now.`,
        url: `/sos?id=${doc.id}`,
        channel: 'sos',
        subjectUid: s.uid,
        sms: `${s.displayName}'s SOS is still open. No one has marked them safe yet. Please call them now.`,
      });
      sosReminded++;
    }
    // Advanced location notifications (Family Premium): a trip not finished by its expected time.
    let overdue = 0;
    const active = await db.collectionGroup('trips').where('status', '==', 'active').get();
    for (const doc of active.docs) {
      const t = doc.data();
      const circleRef = doc.ref.parent.parent;
      const expectedBy = t.expectedBy instanceof Timestamp ? t.expectedBy.toMillis() : null;
      if (!circleRef || expectedBy === null || t.overdueAlertedAt || expectedBy > now.getTime()) continue;
      const circle = await planOf(circleRef);
      if (circle.plan !== 'premium') continue;

      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        if (!fresh.exists || fresh.get('status') !== 'active' || fresh.get('overdueAlertedAt')) return false;
        tx.update(doc.ref, { overdueAlertedAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (!claimed) continue;

      const recipients = (await tripRecipients(circleRef.id, t)).filter((id) => circle.memberIds.includes(id));
      await notify(recipients, {
        type: 'smart_alert',
        circleId: circleRef.id,
        title: `⏰ ${t.displayName} hasn't arrived at ${t.destinationName} yet`,
        body: `${t.displayName} expected to be there by now. Please call to check they're okay.`,
        url: '/safe-arrival',
        channel: 'sos',
        subjectUid: t.uid,
        sms: `${t.displayName} hasn't arrived at ${t.destinationName} yet and expected to be there by now. Please call them.`,
      });
      await notify([t.uid], {
        type: 'trip',
        circleId: circleRef.id,
        title: `Have you reached ${t.destinationName}?`,
        body: "Your family was told you haven't arrived yet. Tap \"I've arrived\" when you get there.",
        url: '/safe-arrival',
      });
      overdue++;
    }
    logger.info('Smart alerts sweep done', { escalated, sosReminded, overdue });
  },
);

// ---------------------------------------------------------------------------
// Help & support
// ---------------------------------------------------------------------------

/** The KumustaCheck team replies by setting `reply` on the request (e.g. in the Firebase console). */
export const onSupportRequestUpdated = onDocumentUpdated('supportRequests/{requestId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || !after.reply || after.reply === before.reply) return;
  if (after.status === 'open') await event.data?.after.ref.update({ status: 'answered' });
  await notify([after.uid], {
    type: 'support',
    circleId: after.circleId,
    title: 'KumustaCheck support replied',
    body: String(after.reply).slice(0, 180),
    url: '/support',
  });
});

// ---------------------------------------------------------------------------
// Pilot trial expiry
// ---------------------------------------------------------------------------

/** Every day just after midnight (Manila): end simulated Family Plus trials that are over. */
export const endExpiredTrials = onSchedule(
  { schedule: 'every day 00:05', timeZone: 'Asia/Manila', retryCount: 1 },
  async () => {
    const expired = await db.collection('circles').where('trialEndsAt', '<=', Timestamp.now()).get();
    for (const circle of expired.docs) {
      if (circle.get('plan') !== 'plus') {
        await circle.ref.update({ trialEndsAt: null });
        continue;
      }
      await circle.ref.update({ plan: 'free', trialEndsAt: null, planChangedAt: FieldValue.serverTimestamp() });
      await stopPlusFeatures(circle.id);
      await notify(circle.get('memberIds') ?? [], {
        type: 'plan',
        circleId: circle.id,
        title: 'Your Family Plus trial has ended',
        body: 'Your family is back on the Free plan. You can start Family Plus again anytime from Choose a Plan (pilot mode).',
        url: '/settings/plan',
      });
    }
    logger.info('Expired trials ended', { circles: expired.size });
  },
);

// ---------------------------------------------------------------------------
// Family calendar and milestone reminders (Family Basic)
// ---------------------------------------------------------------------------

function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Every morning at 7:00 (Manila): remind families of today's activities, and
 * of milestones (birthdays, anniversaries) today and tomorrow.
 */
export const calendarReminders = onSchedule(
  { schedule: 'every day 07:00', timeZone: 'Asia/Manila', retryCount: 1 },
  async () => {
    const today = localDate(new Date(), 'Asia/Manila');
    const tomorrow = addDays(today, 1);
    const snap = await db.collectionGroup('events').where('monthDay', 'in', [today.slice(5), tomorrow.slice(5)]).get();
    const planCache = new Map<string, { plan: string; memberIds: string[] }>();
    let sent = 0;

    for (const doc of snap.docs) {
      const e = doc.data();
      const circleRef = doc.ref.parent.parent;
      if (!circleRef) continue;
      // Which day does this occurrence fall on?
      const isToday = e.repeatsYearly ? e.monthDay === today.slice(5) && e.date <= today : e.date === today;
      const isTomorrowMilestone = e.kind === 'milestone' && e.repeatsYearly && e.monthDay === tomorrow.slice(5) && e.date <= tomorrow;
      if (!isToday && !isTomorrowMilestone) continue;

      if (!planCache.has(circleRef.id)) {
        const c = await circleRef.get();
        planCache.set(circleRef.id, { plan: c.get('plan') ?? 'free', memberIds: c.get('memberIds') ?? [] });
      }
      const circle = planCache.get(circleRef.id)!;
      if (!BASIC_OR_ABOVE.includes(circle.plan as PlanId)) continue;

      const when = e.time ? ` at ${formatTime12(e.time)}` : '';
      await notify(circle.memberIds, {
        type: 'calendar',
        circleId: circleRef.id,
        title: isToday ? (e.kind === 'milestone' ? `🎉 Today: ${e.title}` : `📅 Today${when}: ${e.title}`) : `🎉 Tomorrow: ${e.title}`,
        body: e.note || (e.kind === 'milestone' ? 'Send your love to the family!' : 'From your Family Calendar.'),
        url: '/calendar',
      });
      sent++;
    }
    logger.info('Calendar reminders sent', { events: snap.size, sent });
  },
);

// ---------------------------------------------------------------------------
// Missed-check-in detection
// ---------------------------------------------------------------------------

/**
 * Every 15 minutes: find members whose check-in is overdue by the grace
 * period (in their own time zone) and alert the rest of their circle once.
 */
export const missedCheckInSweep = onSchedule(
  { schedule: 'every 15 minutes', timeZone: 'Asia/Manila', retryCount: 1 },
  async () => {
    const now = new Date();
    const members = await db.collectionGroup('members').get();
    let alerted = 0;

    for (const doc of members.docs) {
      const m = doc.data();
      const circleRef = doc.ref.parent.parent;
      if (!circleRef || !isValidTime(m.checkInTime)) continue;
      const tz = isValidTimeZone(m.timezone) ? m.timezone : 'Asia/Manila';
      const today = localDate(now, tz);
      if (m.lastCheckInDate === today || m.lastMissedAlertDate === today) continue;

      const due = alertDueMinutes(m.checkInTime);
      if (localMinutes(now, tz) < due) continue;

      // Don't alert on the day someone joins if they joined after the alert time.
      const joinedAt = m.joinedAt instanceof Timestamp ? m.joinedAt.toDate() : null;
      if (joinedAt && localDate(joinedAt, tz) === today && localMinutes(joinedAt, tz) >= due) continue;

      // Claim the alert so overlapping runs don't send it twice.
      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        if (!fresh.exists) return false;
        if (fresh.get('lastCheckInDate') === today || fresh.get('lastMissedAlertDate') === today) return false;
        tx.update(doc.ref, { lastMissedAlertDate: today });
        return true;
      });
      if (!claimed) continue;

      const name: string = m.displayName;
      await notify(await otherMemberIds(circleRef.id, doc.id), {
        type: 'missed_checkin',
        circleId: circleRef.id,
        title: `${name} hasn't checked in today`,
        body: `${name}'s check-in time was ${formatTime12(m.checkInTime)}. Please call or visit to make sure ${name} is okay.`,
        url: '/',
        channel: 'sos',
        subjectUid: doc.id,
        sms: `${name} hasn't checked in today (due ${formatTime12(m.checkInTime)}). Please call ${name} to make sure they're okay.`,
      });
      await notify([doc.id], {
        type: 'missed_checkin',
        circleId: circleRef.id,
        title: 'Your family has been notified',
        body: 'You haven\'t checked in today. Tap "I\'m Okay" to let them know you\'re safe.',
        url: '/check-in',
        channel: 'reminders',
        sms: "You haven't checked in today, so your family was told. Open KumustaCheck and tap I'm Okay.",
      });
      alerted++;
    }
    logger.info('Missed check-in sweep done', { checked: members.size, alerted });
  },
);
