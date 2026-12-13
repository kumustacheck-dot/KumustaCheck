import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { deleteObject, getDownloadURL, putFile, ref } from '@react-native-firebase/storage';
import { db, functions, storage } from './firebase';
import { localDate } from './dates';
import type { PlanId } from './plans';
import type { CalendarEvent, GeoPoint, Member, Post } from './types';

// ---------------------------------------------------------------------------
// Circle membership: done by Cloud Functions so the server enforces the
// member limit for each plan and keeps invite codes private.
// ---------------------------------------------------------------------------

interface MemberSetup {
  displayName: string;
  phoneNumber: string;
  checkInTime: string;
  timezone: string;
}

export async function createCircle(input: MemberSetup & { name: string }): Promise<string> {
  const fn = httpsCallable<typeof input, { circleId: string }>(functions, 'createCircle');
  const res = await fn(input);
  return res.data.circleId;
}

export async function joinCircle(input: MemberSetup & { code: string }): Promise<string> {
  const fn = httpsCallable<typeof input, { circleId: string }>(functions, 'joinCircle');
  const res = await fn({ ...input, code: input.code.trim().toUpperCase() });
  return res.data.circleId;
}

export async function leaveCircle(): Promise<void> {
  await httpsCallable(functions, 'leaveCircle')({});
}

/**
 * Pilot mode plan switcher: changes the circle's plan immediately, with no
 * payment. `trial` starts the simulated 30-day Family Plus trial.
 */
export async function setPlan(plan: PlanId, trial = false): Promise<void> {
  await httpsCallable<{ plan: PlanId; trial: boolean }, unknown>(functions, 'setPlan')({ plan, trial });
}

/** Family Premium: sends a test SMS to me (simulated in the pilot; it appears in the SMS outbox). */
export async function sendTestSms(): Promise<number> {
  const res = await httpsCallable<Record<string, never>, { sent: number }>(functions, 'sendTestSms')({});
  return res.data.sent;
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

/** "I checked on them": tells the rest of the family someone followed up on a missed check-in. */
export async function markCheckedOn(subjectUid: string): Promise<void> {
  await httpsCallable<{ subjectUid: string }, unknown>(functions, 'checkedOn')({ subjectUid });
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
    Pick<Member, 'displayName' | 'phoneNumber' | 'checkInTime' | 'timezone' | 'allowLocationRequests' | 'locationSchedules' | 'smsAlerts'>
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
}

// ---------------------------------------------------------------------------
// Family updates feed and manual location sharing
// ---------------------------------------------------------------------------

export async function postUpdate(circleId: string, author: { uid: string; displayName: string }, text: string) {
  await addDoc(collection(db, 'circles', circleId, 'posts'), {
    type: 'update',
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    location: null,
    createdAt: serverTimestamp(),
  });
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
) {
  await addDoc(collection(db, 'circles', circleId, 'routines'), {
    title: title.trim(),
    assigneeId: assignee?.uid ?? null,
    assigneeName: assignee?.displayName ?? null,
    createdBy,
    createdAt: serverTimestamp(),
    doneDate: null,
    doneBy: null,
    doneByName: null,
    doneAt: null,
  });
}

export async function setRoutineDone(
  circleId: string,
  routineId: string,
  by: Member,
  done: boolean,
) {
  await updateDoc(doc(db, 'circles', circleId, 'routines', routineId), done
    ? {
        doneDate: localDate(new Date(), by.timezone),
        doneBy: by.uid,
        doneByName: by.displayName,
        doneAt: serverTimestamp(),
      }
    : { doneDate: null, doneBy: null, doneByName: null, doneAt: null });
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
  });
  return ref.id;
}

export async function resolveSos(circleId: string, sosId: string, by: { uid: string; displayName: string }) {
  await updateDoc(doc(db, 'circles', circleId, 'sos', sosId), {
    resolvedAt: serverTimestamp(),
    resolvedBy: by.uid,
    resolvedByName: by.displayName,
  });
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

export async function postMoment(
  circleId: string,
  author: { uid: string; displayName: string },
  media: MomentMedia,
  text: string,
) {
  const postRef = doc(collection(db, 'circles', circleId, 'posts'));
  const ext = media.type === 'photo' ? 'jpg' : 'm4a';
  // Path must match storage.rules: circles/{circleId}/moments/{uid}/{file}
  const path = `circles/${circleId}/moments/${author.uid}/${postRef.id}.${ext}`;
  const fileRef = ref(storage, path);
  await putFile(fileRef, media.uri, { contentType: media.contentType });
  const url = await getDownloadURL(fileRef);
  await setDoc(postRef, {
    type: media.type,
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    location: null,
    mediaPath: path,
    mediaUrl: url,
    durationMs: media.durationMs ?? null,
    aspectRatio: media.aspectRatio ?? null,
    reactions: {},
    createdAt: serverTimestamp(),
  });
}

/** Deletes a post, and its photo or voice file. */
export async function deletePostWithMedia(circleId: string, post: Post) {
  await deleteDoc(doc(db, 'circles', circleId, 'posts', post.id));
  if (post.mediaPath) await deleteObject(ref(storage, post.mediaPath)).catch(() => {});
}

// ---------------------------------------------------------------------------
// Comments and reactions (Family Basic)
// ---------------------------------------------------------------------------

export async function setHeart(circleId: string, postId: string, uid: string, hearted: boolean) {
  await updateDoc(doc(db, 'circles', circleId, 'posts', postId), {
    [`reactions.${uid}`]: hearted ? true : deleteField(),
  });
}

export async function addComment(circleId: string, postId: string, author: { uid: string; displayName: string }, text: string) {
  await addDoc(collection(db, 'circles', circleId, 'posts', postId, 'comments'), {
    authorId: author.uid,
    authorName: author.displayName,
    text: text.trim(),
    createdAt: serverTimestamp(),
  });
}

export async function deleteComment(circleId: string, postId: string, commentId: string) {
  await deleteDoc(doc(db, 'circles', circleId, 'posts', postId, 'comments', commentId));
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
}

export async function answerLocationRequest(
  circleId: string,
  requestId: string,
  me: Member,
  location: GeoPoint | null,
) {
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
