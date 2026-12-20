import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { File } from 'expo-file-system';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { auth, db } from './firebase';
import { formatTime, localDate, localMinutes, parseTime } from './dates';
import { notify, othersIn } from './notify';
import { PLANS, TRIAL_DAYS, hasFeature, type PlanId } from './plans';
import { MISSED_GRACE_MINUTES } from './status';
import { nameOf } from './names';
import type { Notice } from './notify';
import type { CalendarEvent, Circle, GeoPoint, Member, Mention, Post } from './types';

// Everything here runs on the phone: the free Firebase (Spark) plan has no
// Cloud Functions. The Firestore security rules enforce who may do what,
// including each plan's member limit.

/** Logs and swallows notification errors, so a failed alert never undoes the action itself. */
function quietly(p: Promise<unknown>) {
  return p.catch((e) => console.warn('Notification failed', e));
}

function myUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in first.');
  return uid;
}

// ---------------------------------------------------------------------------
// Circle membership
// ---------------------------------------------------------------------------

// Invite codes avoid look-alike characters (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

interface MemberSetup {
  displayName: string;
  phoneNumber: string;
  checkInTime: string;
  timezone: string;
}

function newMember(uid: string, input: MemberSetup, role: 'owner' | 'member', joinCode: string) {
  return {
    uid,
    displayName: input.displayName.trim(),
    phoneNumber: input.phoneNumber || null,
    allowLocationRequests: false,
    lastLocation: null,
    lastFollowUp: null,
    role,
    joinCode,
    checkInTime: input.checkInTime,
    timezone: input.timezone,
    lastCheckInDate: null,
    lastCheckInAt: null,
    lastMissedAlertDate: null,
    joinedAt: serverTimestamp(),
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
    if (!(await getDoc(doc(db, 'inviteCodes', code))).exists()) return code;
  }
  throw new Error('Could not create an invite code. Please try again.');
}

export async function createCircle(input: MemberSetup & { name: string }): Promise<string> {
  const uid = myUid();
  const name = input.name.trim();
  if (!name) throw new Error('Please name your family circle.');
  const code = await uniqueInviteCode();
  const circleRef = doc(collection(db, 'circles'));
  const batch = writeBatch(db);
  batch.set(circleRef, {
    name,
    ownerId: uid,
    plan: 'free',
    inviteCode: code,
    memberIds: [uid],
    trialEndsAt: null,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'circles', circleRef.id, 'members', uid), newMember(uid, input, 'owner', code));
  batch.set(doc(db, 'inviteCodes', code), { circleId: circleRef.id });
  batch.set(
    doc(db, 'users', uid),
    { circleId: circleRef.id, displayName: input.displayName.trim(), phoneNumber: input.phoneNumber || null },
    { merge: true },
  );
  await batch.commit();
  return circleRef.id;
}

export async function joinCircle(input: MemberSetup & { code: string }): Promise<string> {
  const uid = myUid();
  const code = input.code.trim().toUpperCase();
  if (code.length !== CODE_LENGTH) throw new Error('Invite codes have 6 characters.');
  const invite = await getDoc(doc(db, 'inviteCodes', code));
  const circleId: string | undefined = invite.data()?.circleId;
  if (!circleId) throw new Error("That invite code wasn't found. Please check it and try again.");

  const batch = writeBatch(db);
  batch.update(doc(db, 'circles', circleId), { memberIds: arrayUnion(uid) });
  batch.set(doc(db, 'circles', circleId, 'members', uid), newMember(uid, input, 'member', code));
  batch.set(
    doc(db, 'users', uid),
    { circleId, displayName: input.displayName.trim(), phoneNumber: input.phoneNumber || null },
    { merge: true },
  );
  try {
    await batch.commit();
  } catch (e) {
    if ((e as { code?: string }).code !== 'firestore/permission-denied') throw e;
    // On a patchy connection the first attempt can reach the server while the
    // automatic retry is refused (you're already a member by then). Check
    // before reporting a failure.
    if (!(await alreadyJoined(uid, circleId))) {
      throw new Error(
        "Couldn't join this family circle. It may be full on its current plan: ask a family member to switch plans in Choose a Plan.",
      );
    }
  }
  await quietly(
    notify(circleId, await othersIn(circleId, uid), {
      type: 'circle',
      title: 'New family member',
      body: `${input.displayName.trim()} joined your family circle.`,
      url: '/settings/members',
    }),
  );
  return circleId;
}

/** True when the server already has this user in the circle (users/{uid}.circleId is set only in the join batch). */
async function alreadyJoined(uid: string, circleId: string): Promise<boolean> {
  try {
    const me = await getDocFromServer(doc(db, 'users', uid));
    return me.data()?.circleId === circleId;
  } catch {
    return false;
  }
}

export async function leaveCircle(circle: Circle, me: Member): Promise<void> {
  const uid = me.uid;
  const remaining = circle.memberIds.filter((id) => id !== uid);
  await quietly(
    notify(circle.id, remaining, {
      type: 'circle',
      title: `${me.displayName} left the family circle`,
      body: `${me.displayName} is no longer in your family circle.`,
      url: '/settings/members',
    }),
  );
  const batch = writeBatch(db);
  batch.delete(doc(db, 'circles', circle.id, 'members', uid));
  if (remaining.length === 0) {
    batch.delete(doc(db, 'circles', circle.id));
    batch.delete(doc(db, 'inviteCodes', circle.inviteCode));
  } else {
    batch.update(doc(db, 'circles', circle.id), {
      memberIds: arrayRemove(uid),
      // Hand ownership to the longest-standing remaining member.
      ...(circle.ownerId === uid ? { ownerId: remaining[0] } : {}),
    });
  }
  batch.update(doc(db, 'users', uid), { circleId: null });
  await batch.commit();
}

/**
 * Pilot mode plan switcher: changes the circle's plan immediately, with no
 * payment. `trial` starts the simulated 30-day Family Plus trial.
 */
export async function setPlan(circle: Circle, me: Member, plan: PlanId, trial = false): Promise<void> {
  const target = PLANS[plan];
  if (circle.memberIds.length > target.maxMembers) {
    throw new Error(
      `Your circle has ${circle.memberIds.length} members, more than ${target.name} allows (${target.maxMembers}).`,
    );
  }
  const isTrial = trial && plan === 'plus';
  await updateDoc(doc(db, 'circles', circle.id), {
    plan,
    planChangedBy: me.uid,
    planChangedAt: serverTimestamp(),
    trialEndsAt: isTrial ? Timestamp.fromMillis(Date.now() + TRIAL_DAYS * 86_400_000) : null,
  });
  await quietly(
    notify(circle.id, circle.memberIds.filter((id) => id !== me.uid), {
      type: 'plan',
      title: isTrial ? 'Family Plus trial started' : `Now on ${target.name}`,
      body: isTrial
        ? `${me.displayName} started a ${TRIAL_DAYS}-day free trial of Family Plus (pilot mode).`
        : `${me.displayName} switched your family to ${target.name} (pilot mode, no payment).`,
      url: '/settings/plan',
    }),
  );
}

/** Sends a message to the KumustaCheck team. Family Premium requests are marked priority. */
export async function sendSupportRequest(
  circleId: string,
  me: Member,
  priority: boolean,
  topic: string,
  message: string,
): Promise<void> {
  await addDoc(collection(db, 'supportRequests'), {
    uid: me.uid,
    circleId,
    name: me.displayName,
    topic,
    message: message.trim(),
    priority,
    status: 'open',
    createdAt: serverTimestamp(),
  });
}

/** "I checked on them": records the follow-up on a missed check-in and tells the family. */
export async function markCheckedOn(circleId: string, me: Member, subject: Member): Promise<void> {
  await updateDoc(doc(db, 'circles', circleId, 'members', subject.uid), {
    lastFollowUp: { date: localDate(new Date(), subject.timezone), byUid: me.uid, byName: me.displayName },
  });
  const others = (await othersIn(circleId, me.uid)).filter((id) => id !== subject.uid);
  await quietly(
    notify(circleId, others, {
      type: 'followup',
      title: `${me.displayName} checked on ${subject.displayName}`,
      body: `${me.displayName} followed up on ${subject.displayName}'s missed check-in.`,
      url: '/',
      subjectUid: subject.uid,
    }),
  );
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function saveProfile(uid: string, data: { displayName: string; email?: string | null; phoneNumber: string | null }) {
  await setDoc(
    doc(db, 'users', uid),
    { ...data, createdAt: serverTimestamp() },
    { merge: true },
  );
}

export async function updateMyMember(
  circleId: string,
  uid: string,
  data: Partial<
    Pick<
      Member,
      | 'displayName'
      | 'nickname'
      | 'phoneNumber'
      | 'checkInTime'
      | 'timezone'
      | 'allowLocationRequests'
      | 'locationSchedules'
      | 'smsAlerts'
    >
  >,
) {
  await updateDoc(doc(db, 'circles', circleId, 'members', uid), data);
  const profile: Record<string, string | null> = {};
  if (data.displayName) profile.displayName = data.displayName;
  if (data.phoneNumber !== undefined) profile.phoneNumber = data.phoneNumber;
  if (Object.keys(profile).length) await updateDoc(doc(db, 'users', uid), profile);
}

// ---------------------------------------------------------------------------
// Daily check-in
// ---------------------------------------------------------------------------

export async function checkIn(circleId: string, member: Member, method: 'button' | 'voice' = 'button') {
  const date = localDate(new Date(), member.timezone);
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'circles', circleId, 'checkins')), {
    uid: member.uid,
    displayName: member.displayName,
    date,
    method,
    at: serverTimestamp(),
  });
  batch.update(doc(db, 'circles', circleId, 'members', member.uid), {
    lastCheckInDate: date,
    lastCheckInAt: serverTimestamp(),
  });
  await batch.commit();
  await quietly(
    (async () => {
      await notify(circleId, await othersIn(circleId, member.uid), {
        type: 'checkin',
        title: `${member.displayName} is okay ✅`,
        body: `${member.displayName} checked in today.`,
        url: '/',
      });
      await lateStreakAlert(circleId, member);
    })(),
  );
}

function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Smart Family Alert (Family Plus): when a member checks in late three days in
 * a row, gently let the family know once, so someone can ask how they are.
 */
async function lateStreakAlert(circleId: string, member: Member) {
  const circle = await getDoc(doc(db, 'circles', circleId));
  if (!hasFeature(circle.data()?.plan, 'smartAlerts')) return;
  const { hour, minute } = parseTime(member.checkInTime);
  const due = hour * 60 + minute + MISSED_GRACE_MINUTES;
  const recent = await getDocs(
    query(
      collection(db, 'circles', circleId, 'checkins'),
      where('uid', '==', member.uid),
      orderBy('date', 'desc'),
      limit(4),
    ),
  );
  const days = recent.docs.map((d) => {
    const at = d.data().at?.toDate?.() as Date | undefined;
    // My own check-in may not have its server time yet: it's "now".
    const when = at ?? new Date();
    return { date: d.data().date as string, late: localMinutes(when, member.timezone) >= due };
  });
  if (days.length < 3) return;
  const [d0, d1, d2, d3] = days;
  const consecutive = addDays(d1.date, 1) === d0.date && addDays(d2.date, 1) === d1.date;
  // Alert only when the streak reaches exactly three days, not every day after.
  const streakStartsAtThree = !d3 || !d3.late || addDays(d3.date, 1) !== d2.date;
  if (!consecutive || !d0.late || !d1.late || !d2.late || !streakStartsAtThree) return;
  await notify(circleId, await othersIn(circleId, member.uid), {
    type: 'smart_alert',
    title: `${member.displayName} has checked in late 3 days in a row`,
    body: `Maybe give ${member.displayName} a call to see how they're doing.`,
    url: '/pulse',
    subjectUid: member.uid,
  });
}

function short(text: string, max = 140) {
  return text.length > max ? `${text.slice(0, max - 3)}…` : text;
}

// ---------------------------------------------------------------------------
// Family updates feed and manual location sharing
// ---------------------------------------------------------------------------

type Author = { uid: string; displayName: string; nickname?: string | null };

/**
 * Tells the family about a new post: people mentioned with "@" get a
 * "mentioned you" notice instead of the usual one.
 */
async function notifyFamilyOfPost(circleId: string, author: Author, mentions: Mention[], notice: Omit<Notice, 'type'>) {
  const tagged = new Set(mentions.map((m) => m.uid));
  const others = await othersIn(circleId, author.uid);
  await notify(
    circleId,
    others.filter((u) => !tagged.has(u)),
    { ...notice, type: 'post' },
  );
  await notify(
    circleId,
    others.filter((u) => tagged.has(u)),
    { ...notice, type: 'mention', title: `${nameOf(author)} mentioned you` },
  );
}

export async function postUpdate(circleId: string, author: Author, text: string, mentions: Mention[] = []) {
  const ref = await addDoc(collection(db, 'circles', circleId, 'posts'), {
    type: 'update',
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    location: null,
    mentions,
    createdAt: serverTimestamp(),
  });
  await quietly(
    notifyFamilyOfPost(circleId, author, mentions, {
      title: author.displayName,
      body: short(text.trim()),
      url: mentions.length ? `/post/${ref.id}` : '/feed',
    }),
  );
}

export async function shareLocation(
  circleId: string,
  author: { uid: string; displayName: string },
  location: GeoPoint,
  text = '',
) {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'circles', circleId, 'posts')), {
    type: 'location',
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    location,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'circles', circleId, 'members', author.uid), {
    lastLocation: { ...location, at: serverTimestamp() },
  });
  await batch.commit();
  await quietly(
    othersIn(circleId, author.uid).then((to) =>
      notify(circleId, to, {
        type: 'post',
        title: `📍 ${author.displayName} shared their location`,
        body:
          [short(text.trim()), location.placeName ? `Near ${location.placeName}` : ''].filter(Boolean).join(' · ') ||
          'Tap to see where they are.',
        url: '/feed',
      }),
    ),
  );
}

export async function deletePost(circleId: string, postId: string) {
  await deleteDoc(doc(db, 'circles', circleId, 'posts', postId));
}

// ---------------------------------------------------------------------------
// Routine Checklist
// ---------------------------------------------------------------------------

export async function addRoutine(
  circleId: string,
  createdBy: string,
  title: string,
  assignee: { uid: string; displayName: string } | null,
  time: string | null = null,
  createdByName = '',
) {
  await addDoc(collection(db, 'circles', circleId, 'routines'), {
    title: title.trim(),
    assigneeId: assignee?.uid ?? null,
    assigneeName: assignee?.displayName ?? null,
    time,
    createdBy,
    createdAt: serverTimestamp(),
    doneDate: null,
    doneBy: null,
    doneByName: null,
    doneAt: null,
  });
  // A timed routine for someone else: tell them, so their phone sets up the daily reminder.
  if (time && assignee && assignee.uid !== createdBy) {
    await quietly(
      notify(circleId, [assignee.uid], {
        type: 'routine',
        title: `⏰ New daily reminder: ${title.trim()}`,
        body: `${createdByName || 'Your family'} set it for ${formatTime(time)} every day. Tap to see your routines.`,
        url: '/routines',
      }),
    );
  }
}

export async function setRoutineDone(
  circleId: string,
  routineId: string,
  by: Member,
  done: boolean,
) {
  const ref = doc(db, 'circles', circleId, 'routines', routineId);
  if (!done) {
    await updateDoc(ref, { doneDate: null, doneBy: null, doneByName: null, doneAt: null });
    return;
  }
  const routine = await getDoc(ref);
  const title: string = routine.data()?.title ?? 'a routine';
  const date = localDate(new Date(), by.timezone);
  const batch = writeBatch(db);
  batch.update(ref, { doneDate: date, doneBy: by.uid, doneByName: by.displayName, doneAt: serverTimestamp() });
  // Kept for Family Pulse highlights.
  batch.set(doc(db, 'circles', circleId, 'routineLogs', `${routineId}_${date}`), {
    routineId,
    title,
    doneBy: by.uid,
    doneByName: by.displayName,
    date,
    at: serverTimestamp(),
  });
  await batch.commit();
  await quietly(
    othersIn(circleId, by.uid).then((to) =>
      notify(circleId, to, {
        type: 'routine',
        title: 'Routine done ✔️',
        body: `${by.displayName} completed "${title}".`,
        url: '/routines',
      }),
    ),
  );
}

export async function deleteRoutine(circleId: string, routineId: string) {
  await deleteDoc(doc(db, 'circles', circleId, 'routines', routineId));
}

// ---------------------------------------------------------------------------
// One-Tap SOS
// ---------------------------------------------------------------------------

export async function sendSos(
  circleId: string,
  from: { uid: string; displayName: string },
  location: GeoPoint | null,
): Promise<string> {
  const ref = await addDoc(collection(db, 'circles', circleId, 'sos'), {
    uid: from.uid,
    displayName: from.displayName,
    location,
    createdAt: serverTimestamp(),
    resolvedAt: null,
    resolvedBy: null,
    resolvedByName: null,
    remindedAt: null,
  });
  await quietly(
    othersIn(circleId, from.uid).then((to) =>
      notify(circleId, to, {
        type: 'sos',
        title: `🚨 SOS from ${from.displayName}`,
        body: location
          ? `${from.displayName} needs help${location.placeName ? ` near ${location.placeName}` : ''}. Tap to see their location.`
          : `${from.displayName} needs help. Please call them now.`,
        url: `/sos?id=${ref.id}`,
        channel: 'sos',
        subjectUid: from.uid,
        sms: location
          ? `SOS! ${from.displayName} needs help${location.placeName ? ` near ${location.placeName}` : ''}. Call them now. Location: https://maps.google.com/?q=${location.latitude},${location.longitude}`
          : `SOS! ${from.displayName} needs help. Please call them now.`,
      }),
    ),
  );
  return ref.id;
}

export async function resolveSos(circleId: string, sosId: string, by: { uid: string; displayName: string }) {
  const ref = doc(db, 'circles', circleId, 'sos', sosId);
  const sos = (await getDoc(ref)).data();
  await updateDoc(ref, {
    resolvedAt: serverTimestamp(),
    resolvedBy: by.uid,
    resolvedByName: by.displayName,
  });
  if (!sos) return;
  await quietly(
    othersIn(circleId, by.uid).then((to) =>
      notify(circleId, to, {
        type: 'sos_resolved',
        title: 'SOS resolved',
        body:
          by.uid === sos.uid
            ? `${sos.displayName} says they're safe now.`
            : `${by.displayName} marked ${sos.displayName} as safe.`,
        url: `/sos?id=${sosId}`,
      }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Notifications inbox
// ---------------------------------------------------------------------------

export async function markNotificationHandled(uid: string, notificationId: string) {
  await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { handled: true, read: true });
}

export async function markAllNotificationsRead(uid: string) {
  const snap = await getDocs(
    query(collection(db, 'users', uid, 'notifications'), where('read', '==', false), limit(200)),
  );
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Kumusta Moments (Family Basic): photo and voice posts
// ---------------------------------------------------------------------------

export interface MomentMedia {
  type: 'photo' | 'voice';
  /** Local file URI from the image picker or the voice recorder. */
  uri: string;
  contentType: string;
  durationMs?: number;
  aspectRatio?: number;
}

/** Media is stored in the database (no Storage on the Spark plan); a document holds at most 1 MiB. */
const MAX_MEDIA_CHARS = 900_000;

async function encodeMedia(media: MomentMedia): Promise<{ data: string; contentType: 'image/jpeg' | 'audio/mp4' }> {
  if (media.type === 'photo') {
    // Shrink photos so they fit comfortably: try 1080 px, then smaller and more compressed.
    for (const [width, compress] of [[1080, 0.6], [800, 0.5], [600, 0.4]] as const) {
      const out = await manipulateAsync(media.uri, [{ resize: { width } }], {
        compress,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (out.base64 && out.base64.length <= MAX_MEDIA_CHARS) return { data: out.base64, contentType: 'image/jpeg' };
    }
    throw new Error('This photo is too large to share. Please choose another one.');
  }
  const data = await new File(media.uri).base64();
  if (data.length > MAX_MEDIA_CHARS) throw new Error('This voice message is too long. Please record a shorter one.');
  return { data, contentType: 'audio/mp4' };
}

export async function postMoment(
  circleId: string,
  author: Author,
  media: MomentMedia,
  text: string,
  mentions: Mention[] = [],
) {
  const encoded = await encodeMedia(media);
  const postRef = doc(collection(db, 'circles', circleId, 'posts'));
  const batch = writeBatch(db);
  batch.set(doc(db, 'circles', circleId, 'media', postRef.id), { authorId: author.uid, ...encoded });
  batch.set(postRef, {
    type: media.type,
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    location: null,
    hasMedia: true,
    durationMs: media.durationMs ?? null,
    aspectRatio: media.aspectRatio ?? null,
    reactions: {},
    commentCount: 0,
    mentions,
    createdAt: serverTimestamp(),
  });
  // Count Kumusta Moments per month for the monthly limit below Premium.
  batch.update(doc(db, 'circles', circleId), { [`momentCounts.${localDate().slice(0, 7)}`]: increment(1) });
  await batch.commit();
  await quietly(
    notifyFamilyOfPost(circleId, author, mentions, {
      title:
        media.type === 'photo'
          ? `📷 ${author.displayName} shared a Kumusta Moment`
          : `🎙️ ${author.displayName} sent a voice message`,
      body: short(text.trim()) || 'Tap to see it.',
      url: `/post/${postRef.id}`,
    }),
  );
}

/** Deletes a post with its photo or voice message and its comments. */
export async function deletePostWithMedia(circleId: string, post: Post) {
  const comments = await getDocs(collection(db, 'circles', circleId, 'posts', post.id, 'comments'));
  const batch = writeBatch(db);
  comments.docs.forEach((c) => batch.delete(c.ref));
  if (post.hasMedia) batch.delete(doc(db, 'circles', circleId, 'media', post.id));
  batch.delete(doc(db, 'circles', circleId, 'posts', post.id));
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Comments and reactions (Family Basic)
// ---------------------------------------------------------------------------

export async function setHeart(circleId: string, postId: string, uid: string, hearted: boolean) {
  await updateDoc(doc(db, 'circles', circleId, 'posts', postId), {
    [`reactions.${uid}`]: hearted ? true : deleteField(),
  });
}

export async function addComment(circleId: string, postId: string, author: Author, text: string, mentions: Mention[] = []) {
  const postRef = doc(db, 'circles', circleId, 'posts', postId);
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'circles', circleId, 'posts', postId, 'comments')), {
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    mentions,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, { commentCount: increment(1) });
  await batch.commit();
  const tagged = mentions.map((m) => m.uid).filter((u) => u !== author.uid);
  await quietly(
    notify(circleId, tagged, {
      type: 'mention',
      title: `${nameOf(author)} mentioned you in a comment`,
      body: short(text.trim()),
      url: `/post/${postId}`,
    }),
  );
  const post = (await getDoc(postRef)).data();
  if (!post || post.authorId === author.uid || tagged.includes(post.authorId)) return;
  await quietly(
    notify(circleId, [post.authorId], {
      type: 'comment',
      title: `${author.displayName} commented on your post`,
      body: short(text.trim()),
      url: `/post/${postId}`,
    }),
  );
}

export async function deleteComment(circleId: string, postId: string, commentId: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'circles', circleId, 'posts', postId, 'comments', commentId));
  batch.update(doc(db, 'circles', circleId, 'posts', postId), { commentCount: increment(-1) });
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Family calendar and milestone reminders (Family Basic)
// ---------------------------------------------------------------------------

export type EventInput = Pick<CalendarEvent, 'title' | 'date' | 'time' | 'kind' | 'repeatsYearly' | 'note'>;

export async function saveEvent(
  circleId: string,
  author: { uid: string; displayName: string },
  input: EventInput,
  eventId?: string,
) {
  const data = {
    ...input,
    title: input.title.trim(),
    note: input.note.trim(),
    monthDay: input.date.slice(5),
  };
  if (eventId) {
    await updateDoc(doc(db, 'circles', circleId, 'events', eventId), data);
  } else {
    await addDoc(collection(db, 'circles', circleId, 'events'), {
      ...data,
      createdBy: author.uid,
      createdByName: author.displayName,
      createdAt: serverTimestamp(),
    });
  }
}

export async function deleteEvent(circleId: string, eventId: string) {
  await deleteDoc(doc(db, 'circles', circleId, 'events', eventId));
}

// ---------------------------------------------------------------------------
// On-demand location (Family Basic)
// ---------------------------------------------------------------------------

export async function requestLocation(circleId: string, from: Member, to: Member) {
  await addDoc(collection(db, 'circles', circleId, 'locationRequests'), {
    fromUid: from.uid,
    fromName: from.displayName,
    toUid: to.uid,
    toName: to.displayName,
    status: 'pending',
    location: null,
    createdAt: serverTimestamp(),
    respondedAt: null,
  });
  await quietly(
    notify(circleId, [to.uid], {
      type: 'location_request',
      title: `${from.displayName} asked for your location`,
      body: 'Open KumustaCheck to share it once, or decline.',
      url: '/location',
      subjectUid: from.uid,
    }),
  );
}

export async function answerLocationRequest(
  circleId: string,
  requestId: string,
  me: Member,
  location: GeoPoint | null,
) {
  const request = (await getDoc(doc(db, 'circles', circleId, 'locationRequests', requestId))).data();
  const batch = writeBatch(db);
  batch.update(doc(db, 'circles', circleId, 'locationRequests', requestId), {
    status: location ? 'shared' : 'declined',
    location,
    respondedAt: serverTimestamp(),
  });
  if (location) {
    batch.update(doc(db, 'circles', circleId, 'members', me.uid), {
      lastLocation: { ...location, at: serverTimestamp() },
    });
  }
  await batch.commit();
  if (!request) return;
  await quietly(
    notify(circleId, [request.fromUid], {
      type: 'location_response',
      title: location ? `📍 ${me.displayName} shared their location` : `${me.displayName} declined your location request`,
      body: location
        ? location.placeName
          ? `Near ${location.placeName}. Tap to see where they are.`
          : 'Tap to see where they are.'
        : 'You can call them instead.',
      url: '/location',
      subjectUid: me.uid,
    }),
  );
}

// ---------------------------------------------------------------------------
// Saved places for Safe Arrival (Family Plus)
// ---------------------------------------------------------------------------

export async function savePlace(
  circleId: string,
  ownerUid: string,
  place: { name: string; latitude: number; longitude: number; radius: number },
) {
  await addDoc(collection(db, 'circles', circleId, 'places'), {
    ...place,
    name: place.name.trim(),
    ownerUid,
    createdAt: serverTimestamp(),
  });
}

export async function deletePlace(circleId: string, placeId: string) {
  await deleteDoc(doc(db, 'circles', circleId, 'places', placeId));
}
