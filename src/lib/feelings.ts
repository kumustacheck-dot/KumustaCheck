import { doc, serverTimestamp, writeBatch } from '@react-native-firebase/firestore';
import { localDate } from './dates';
import { db } from './firebase';
import { nameOf } from './names';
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
export const FEELINGS: Feeling[] = [
  { id: 'happy', emoji: '😄', label: 'Happy', tagalog: 'Masaya', concern: false, bg: '#FFF4CC' },
  { id: 'okay', emoji: '😐', label: 'Okay', tagalog: 'Okay lang', concern: false, bg: '#FFF4CC' },
  { id: 'grateful', emoji: '🥰', label: 'Grateful', tagalog: 'Nagpapasalamat', concern: false, bg: '#FDE7EF' },
  { id: 'tired', emoji: '😴', label: 'Tired', tagalog: 'Pagod', concern: false, bg: '#E8EEF8' },
  { id: 'sad', emoji: '😢', label: 'Sad', tagalog: 'Malungkot', concern: true, bg: '#E3EEFB' },
  { id: 'worried', emoji: '😟', label: 'Worried', tagalog: 'Nag-aalala', concern: true, bg: '#FFF0DD' },
  { id: 'angry', emoji: '😠', label: 'Angry', tagalog: 'Galit', concern: true, bg: '#FDE3E1' },
  { id: 'sick', emoji: '🤒', label: 'Sick', tagalog: 'May sakit', concern: true, bg: '#E2F4EC' },
];

export const FEELING_IDS = FEELINGS.map((f) => f.id);

export function feelingById(id: FeelingId | null | undefined): Feeling | null {
  return FEELINGS.find((f) => f.id === id) ?? null;
}

/** The member's feeling, if they shared one today (in their own time zone). */
export function todaysFeeling(member: Pick<Member, 'feeling' | 'timezone'>, now = new Date()): MemberFeeling | null {
  const f = member.feeling;
  return f && f.date === localDate(now, member.timezone) ? f : null;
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
  batch.set(doc(db, 'circles', circleId, 'feelings', `${date}_${me.uid}`), {
    uid: me.uid,
    displayName: nameOf(me),
    date,
    feeling: id,
    at: serverTimestamp(),
  });
  await batch.commit();
  if (!feeling.concern || before === id) return;
  const name = nameOf(me);
  try {
    await notify(circleId, await othersIn(circleId, me.uid), {
      type: 'feeling',
      title: `${name} is feeling ${feeling.label.toLowerCase()} today ${feeling.emoji}`,
      body: `Maybe give ${name} a call to see how they're doing.`,
      url: '/feelings',
      subjectUid: me.uid,
    });
  } catch (e) {
    console.warn('Notification failed', e);
  }
}
