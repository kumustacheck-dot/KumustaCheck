import type { PlanId } from './plans';

/** Firestore timestamps as returned by React Native Firebase. */
export interface Timestamp {
  toDate(): Date;
  toMillis(): number;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  /** Readable place ("Malate, Manila"), saved by the sharing phone when it could look it up. */
  placeName?: string | null;
}

/** "I'm at / Heading to" status that a member shows the family. */
export interface MemberStatus {
  kind: 'at' | 'heading';
  text: string;
  at: Timestamp | null;
}

/** A family member named with "@" in an update or comment. */
export interface Mention {
  uid: string;
  /** The name as it was written after the "@". */
  name: string;
}

/** How a member feels today (Emotion Tracker). */
export type FeelingId = 'happy' | 'okay' | 'sad' | 'angry' | 'sick' | 'tired' | 'worried' | 'grateful';

/** The member's feeling for one day, on their own record. */
export interface MemberFeeling {
  id: FeelingId;
  /** Local date (YYYY-MM-DD) it is for. */
  date: string;
  at: Timestamp | null;
}

/** users/{uid} */
export interface UserProfile {
  displayName: string;
  circleId: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  createdAt?: Timestamp;
}

/** circles/{circleId}: membership, plan and counters change only as the security rules allow. */
export interface Circle {
  id: string;
  name: string;
  ownerId: string;
  plan: PlanId;
  inviteCode: string;
  memberIds: string[];
  /** Pilot mode: end of the simulated 30-day Family Plus trial, if one was started. */
  trialEndsAt?: Timestamp | null;
  /** Kumusta Moments posted per month, e.g. { "2026-12": 4 }. */
  momentCounts?: Record<string, number>;
  /** Local date (Manila) the weekly Family Pulse summary was last sent. */
  lastPulseDate?: string | null;
  /** SMS alerts sent (simulated in the pilot) per month (Family Premium). */
  smsCounts?: Record<string, number>;
  createdAt?: Timestamp;
}

/** A weekly window when a member's location is shared automatically (Family Premium). */
export interface LocationSchedule {
  id: string;
  label: string;
  /** Days of the week, 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** "HH:mm", in the member's own time zone; end is later than start on the same day. */
  start: string;
  end: string;
}

/** circles/{circleId}/members/{uid} */
export interface Member {
  uid: string;
  displayName: string;
  /** What the family calls them ("Lola", "Kuya Ben"): shown in the app and used for @mentions. */
  nickname?: string | null;
  role: 'owner' | 'member';
  /** E.164 mobile number, used by the Call buttons. */
  phoneNumber?: string | null;
  /** Daily check-in time, 24-hour "HH:mm", in the member's own time zone. */
  checkInTime: string;
  timezone: string;
  /** Local date (YYYY-MM-DD) of the member's last check-in. */
  lastCheckInDate?: string | null;
  lastCheckInAt?: Timestamp | null;
  /** Local date of the last missed-check-in alert (claimed by whichever family phone sends it). */
  lastMissedAlertDate?: string | null;
  /** Local date of the last Smart Family Alert escalation for a missed check-in. */
  lastEscalationDate?: string | null;
  /** Expo push tokens of this member's phones. */
  pushTokens?: string[];
  /** Invite code used to join (checked by the security rules). */
  joinCode?: string;
  /** Who followed up on today's missed check-in. */
  lastFollowUp?: { date: string; byUid: string; byName: string } | null;
  /** On-demand location (Family Basic): family may ask for this member's location. */
  allowLocationRequests?: boolean;
  /** Most recent location this member chose to share. */
  lastLocation?: (GeoPoint & { at: Timestamp | null }) | null;
  /** Live location (Family Plus): latest position while live sharing is on. */
  liveLocation?: (GeoPoint & { at: Timestamp | null }) | null;
  /** Live sharing stays on until this time (null = off; 9999-01-01 = until they turn it off). */
  liveUntil?: Timestamp | null;
  /** Family Premium: share location automatically during these times. */
  locationSchedules?: LocationSchedule[];
  /** "I'm at school" / "Heading to Lola's house" (hidden after STATUS_MAX_AGE_HOURS). */
  status?: MemberStatus | null;
  /** Family Premium: receive SMS alerts (default on when a mobile number is set). */
  smsAlerts?: boolean;
  /** Emotion Tracker: today's feeling (ignored when its date is not today). */
  feeling?: MemberFeeling | null;
  joinedAt?: Timestamp;
}

/** circles/{circleId}/checkins/{id} */
export interface CheckIn {
  id: string;
  uid: string;
  displayName: string;
  date: string;
  method: 'button' | 'voice';
  at: Timestamp | null;
}

export type PostType = 'update' | 'location' | 'photo' | 'voice';

/** Photo and voice posts are Kumusta Moments (Family Basic). */
export const MOMENT_TYPES: PostType[] = ['photo', 'voice'];

/** circles/{circleId}/posts/{id} */
export interface Post {
  id: string;
  type: PostType;
  authorId: string;
  authorName: string;
  text: string;
  location?: GeoPoint | null;
  /** Photo and voice posts: the media is in circles/{circleId}/media/{postId}. */
  hasMedia?: boolean;
  /** Voice message length. */
  durationMs?: number | null;
  /** Photo aspect ratio (width / height). */
  aspectRatio?: number | null;
  /** Hearts: uid -> true. */
  reactions?: Record<string, boolean>;
  /** Kept up to date by the app when comments are added or deleted. */
  commentCount?: number;
  /** Family members named with "@" in the text. */
  mentions?: Mention[];
  createdAt: Timestamp | null;
}

/** circles/{circleId}/media/{postId}: a Moment's photo (JPEG) or voice message (M4A), base64. */
export interface MomentMediaDoc {
  authorId: string;
  contentType: 'image/jpeg' | 'audio/mp4';
  data: string;
}

/** circles/{circleId}/posts/{postId}/comments/{id} */
export interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  mentions?: Mention[];
  createdAt: Timestamp | null;
}

/** circles/{circleId}/feelings/{date}_{uid}: one member's feeling for one day (Emotion Tracker). */
export interface FeelingLog {
  id: string;
  uid: string;
  displayName: string;
  date: string;
  feeling: FeelingId;
  /** Optional journal note for the day ("Masakit ang ulo ko"). */
  note?: string | null;
  at: Timestamp | null;
}

/** circles/{circleId}/routines/{id} */
export interface Routine {
  id: string;
  title: string;
  /** Member responsible, or null if anyone can tick it. */
  assigneeId: string | null;
  assigneeName: string | null;
  createdBy: string;
  createdAt?: Timestamp;
  /** "HH:mm" to remind the person it is for every day, or null for a plain checklist item. */
  time?: string | null;
  /** Local date (YYYY-MM-DD) it was last done, by whom. */
  doneDate?: string | null;
  doneBy?: string | null;
  doneByName?: string | null;
  doneAt?: Timestamp | null;
}

/** circles/{circleId}/sos/{id} */
export interface SosAlert {
  id: string;
  uid: string;
  displayName: string;
  location?: GeoPoint | null;
  createdAt: Timestamp | null;
  resolvedAt?: Timestamp | null;
  resolvedBy?: string | null;
  resolvedByName?: string | null;
  /** Set when the Smart Family Alert re-sent this SOS. */
  remindedAt?: Timestamp | null;
}

/** circles/{circleId}/events/{id}: Family calendar (Family Basic). */
export interface CalendarEvent {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** "MM-DD", for yearly milestones. */
  monthDay: string;
  /** "HH:mm", or null for all-day. */
  time: string | null;
  kind: 'event' | 'milestone';
  /** Milestones such as birthdays repeat every year. */
  repeatsYearly: boolean;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp | null;
}

/** circles/{circleId}/locationRequests/{id}: On-demand location (Family Basic). */
export interface LocationRequest {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  status: 'pending' | 'shared' | 'declined';
  location?: GeoPoint | null;
  createdAt: Timestamp | null;
  respondedAt?: Timestamp | null;
}

/** circles/{circleId}/places/{id}: a member's saved place for Safe Arrival. */
export interface Place {
  id: string;
  ownerUid: string;
  name: string;
  latitude: number;
  longitude: number;
  /** Arrival radius in metres. */
  radius: number;
  createdAt?: Timestamp | null;
}

/** circles/{circleId}/trips/{id}: Safe Arrival (Family Plus). */
export interface Trip {
  id: string;
  uid: string;
  displayName: string;
  placeId: string | null;
  destinationName: string;
  latitude: number;
  longitude: number;
  radius: number;
  notifyUids: string[];
  status: 'active' | 'arrived' | 'cancelled';
  startedAt: Timestamp | null;
  arrivedAt?: Timestamp | null;
  /** Family Premium: the family is alerted if the trip isn't finished by this time. */
  expectedBy?: Timestamp | null;
  overdueAlertedAt?: Timestamp | null;
}

/** circles/{circleId}/smsOutbox/{id}: SMS alerts (simulated in the pilot). */
export interface SmsMessage {
  id: string;
  toUid: string;
  toName: string;
  to: string;
  text: string;
  kind: 'missed_checkin' | 'sos' | 'smart_alert' | 'trip' | 'test';
  status: 'simulated' | 'sent' | 'failed';
  fromUid?: string;
  createdAt: Timestamp | null;
}

/** supportRequests/{id}: help requests; Family Premium requests are marked priority. */
export interface SupportRequest {
  id: string;
  uid: string;
  circleId: string;
  name: string;
  topic: string;
  message: string;
  priority: boolean;
  status: 'open' | 'answered' | 'closed';
  /** Written by the KumustaCheck team (Firebase console). */
  reply?: string | null;
  createdAt: Timestamp | null;
}

/** circles/{circleId}/routineLogs/{id}: finished routine tasks, for Family Pulse. */
export interface RoutineLog {
  id: string;
  routineId: string;
  title: string;
  doneBy: string;
  doneByName: string;
  date: string;
}

export type NotificationType =
  | 'checkin'
  | 'missed_checkin'
  | 'followup'
  | 'sos'
  | 'sos_resolved'
  | 'routine'
  | 'post'
  | 'comment'
  | 'mention'
  | 'feeling'
  | 'calendar'
  | 'location_request'
  | 'location_response'
  | 'location_stopped'
  | 'status'
  | 'plan'
  | 'trip'
  | 'pulse'
  | 'smart_alert'
  | 'support'
  | 'circle';

/** users/{uid}/notifications/{id}: added by family members' phones (src/lib/notify.ts). */
export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  circleId?: string;
  url?: string | null;
  /** The family member the notification is about (for Call buttons). */
  subjectUid?: string | null;
  read: boolean;
  /** Set when the reader followed up ("I checked on them"). */
  handled?: boolean;
  createdAt: Timestamp | null;
}
