import { doc, serverTimestamp, updateDoc, writeBatch } from '@react-native-firebase/firestore';
import { localDate } from './dates';
import { isTagalog } from './i18n';
import { db } from './firebase';
import { nameOf, shortName } from './names';
import { notify, othersIn } from './notify';
import type { FeelingId, Member, MemberFeeling } from './types';

export interface Feeling {
  id: FeelingId;
  emoji: string;
  label: string;
  /** Filipino word, shown under the label. */
  tagalog: string;
  /** The family gets a notice, so someone can call or visit. */
  concern: boolean;
  /** Soft background colour of the button. */
  bg: string;
}

/** The choices on the Emotion Tracker, in the order they are shown. */
const FEELINGS_EN: Feeling[] = [
  { id: 'happy', emoji: '😄', label: 'Happy', tagalog: 'Masaya', concern: false, bg: '#FFF4CC' },
  { id: 'okay', emoji: '😐', label: 'Okay', tagalog: 'Okay lang', concern: false, bg: '#FFF4CC' },
  { id: 'grateful', emoji: '🥰', label: 'Grateful', tagalog: 'Nagpapasalamat', concern: false, bg: '#FDE7EF' },
  { id: 'tired', emoji: '😴', label: 'Tired', tagalog: 'Pagod', concern: false, bg: '#E8EEF8' },
  { id: 'sad', emoji: '😢', label: 'Sad', tagalog: 'Malungkot', concern: true, bg: '#E3EEFB' },
  { id: 'worried', emoji: '😟', label: 'Worried', tagalog: 'Nag-aalala', concern: true, bg: '#FFF0DD' },
  { id: 'angry', emoji: '😠', label: 'Angry', tagalog: 'Galit', concern: true, bg: '#FDE3E1' },
  { id: 'sick', emoji: '🤒', label: 'Sick', tagalog: 'May sakit', concern: true, bg: '#E2F4EC' },
];

/**
 * In Tagalog mode the Tagalog word is the main label and English is the
 * second line, so every screen that shows "label · tagalog" stays right.
 */
export const FEELINGS: Feeling[] = isTagalog
  ? FEELINGS_EN.map((f) => ({ ...f, label: f.tagalog, tagalog: f.label }))
  : FEELINGS_EN;

export const FEELING_IDS = FEELINGS.map((f) => f.id);

export function feelingById(id: FeelingId | null | undefined): Feeling | null {
  return FEELINGS.find((f) => f.id === id) ?? null;
}

/** The member's feeling, if they shared one today (in their own time zone). */
export function todaysFeeling(member: Pick<Member, 'feeling' | 'timezone'>, now = new Date()): MemberFeeling | null {
  const f = member.feeling;
  return f && f.date === localDate(now, member.timezone) ? f : null;
}

export const MAX_FEELING_NOTE = 200;

/** Saves (or clears) the journal note for today's feeling. Needs a feeling for today first. */
export async function saveFeelingNote(circleId: string, me: Member, note: string) {
  const today = todaysFeeling(me);
  if (!today) throw new Error('Please tap how you feel first.');
  const text = note.trim().slice(0, MAX_FEELING_NOTE);
  await updateDoc(doc(db, 'circles', circleId, 'feelings', `${today.date}_${me.uid}`), { note: text || null });
}

/** The date `days` after `ymd` (before it, if negative), as YYYY-MM-DD. */
export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Feelings counted, most common first. */
export function countFeelings(ids: FeelingId[]): { feeling: Feeling; count: number }[] {
  const counts = new Map<FeelingId, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return FEELINGS.filter((f) => counts.has(f.id))
    .map((feeling) => ({ feeling, count: counts.get(feeling.id)! }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Saves how I feel today (tapping again later in the day replaces it) and,
 * for feelings like "Sick" or "Sad", lets the rest of the family know.
 */
export async function setMyFeeling(circleId: string, me: Member, id: FeelingId) {
  const feeling = feelingById(id);
  if (!feeling) throw new Error('Please choose how you feel.');
  const date = localDate(new Date(), me.timezone);
  const before = todaysFeeling(me)?.id;
  const batch = writeBatch(db);
  batch.update(doc(db, 'circles', circleId, 'members', me.uid), {
    feeling: { id, date, at: serverTimestamp() },
  });
  // Merge, so a note written earlier today stays when the feeling changes.
  batch.set(
    doc(db, 'circles', circleId, 'feelings', `${date}_${me.uid}`),
    { uid: me.uid, displayName: nameOf(me), date, feeling: id, at: serverTimestamp() },
    { merge: true },
  );
  await batch.commit();
  if (!feeling.concern || before === id) return;
  const name = shortName(me);
  // Notifications are shared, so they always use the English word.
  const word = (FEELINGS_EN.find((f) => f.id === id) ?? feeling).label.toLowerCase();
  try {
    await notify(circleId, await othersIn(circleId, me.uid), {
      type: 'feeling',
      title: `${feeling.emoji} ${name} is feeling ${word} today`,
      body: 'Maybe call to see how they are.',
      url: '/feelings',
      subjectUid: me.uid,
    });
  } catch (e) {
    console.warn('Notification failed', e);
  }
}
