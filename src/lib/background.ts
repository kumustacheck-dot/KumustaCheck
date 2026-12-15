// Background location for Family Plus: Live location and Safe Arrival.
//
// Privacy-first: background location runs ONLY while a member has turned on
// Live location (until a time they choose), has an active Safe Arrival trip,
// or has set location schedules (Family Premium). With schedules, updates keep
// running but are uploaded only inside the scheduled times. Android shows a
// persistent notification whenever updates are running.
//
// Task definitions must run at app start-up (imported from src/app/_layout.tsx),
// so the OS can wake the app in the background to deliver updates.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {
  Timestamp,
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
} from '@react-native-firebase/firestore';
import { auth, db } from './firebase';
import { type PlanId, hasFeature } from './plans';
import { notify, othersIn } from './notify';
import { activeScheduleEnd } from './schedules';
import type { Member, Place } from './types';

const LIVE_TASK = 'kumustacheck-live-location';
const GEOFENCE_TASK = 'kumustacheck-safe-arrival';

async function currentMemberRef() {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const user = await getDoc(doc(db, 'users', uid));
  const circleId: string | undefined = user.data()?.circleId;
  return circleId ? doc(db, 'circles', circleId, 'members', uid) : null;
}

// ---------------------------------------------------------------------------
// Live location
// ---------------------------------------------------------------------------

/** Background updates are only allowed for schedules on Family Premium. */
function schedulesAllowed(plan: PlanId | undefined) {
  return hasFeature(plan, 'customSharingSchedules');
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LIVE_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const ref = await currentMemberRef();
  if (!ref) return Location.stopLocationUpdatesAsync(LIVE_TASK).catch(() => {});
  const circleRef = ref.parent.parent;
  const [memberSnap, circleSnap] = await Promise.all([getDoc(ref), circleRef ? getDoc(circleRef) : Promise.resolve(null)]);
  const member = memberSnap.data() as Member | undefined;
  if (!member) return Location.stopLocationUpdatesAsync(LIVE_TASK).catch(() => {});
  const plan = circleSnap?.data()?.plan as PlanId | undefined;
  const now = Date.now();
  const schedules = schedulesAllowed(plan) ? member.locationSchedules ?? [] : [];
  const scheduleEnd = activeScheduleEnd(schedules, member.timezone, now);
  // Live sharing is Family Plus: if the plan changed (e.g. the trial ended), stop it.
  let until = hasFeature(plan, 'liveLocation') ? member.liveUntil?.toMillis() ?? 0 : 0;

  if (until <= now && scheduleEnd === null) {
    // Nothing to share right now.
    if (member.liveUntil || member.liveLocation) await updateDoc(ref, { liveUntil: null, liveLocation: null }).catch(() => {});
    if (schedules.length === 0) await Location.stopLocationUpdatesAsync(LIVE_TASK).catch(() => {});
    return;
  }

  const update: Record<string, unknown> = {};
  if (scheduleEnd !== null && scheduleEnd > until) {
    // A scheduled window is open: share until it closes.
    until = scheduleEnd;
    update.liveUntil = Timestamp.fromMillis(scheduleEnd);
  }
  const latest = data.locations[data.locations.length - 1];
  update.liveLocation = {
    latitude: latest.coords.latitude,
    longitude: latest.coords.longitude,
    accuracy: latest.coords.accuracy ?? null,
    at: serverTimestamp(),
  };
  await updateDoc(ref, update).catch(() => {});
});

const UPDATE_OPTIONS: Location.LocationTaskOptions = {
  accuracy: Location.Accuracy.Balanced,
  timeInterval: 60_000,
  distanceInterval: 50,
  pausesUpdatesAutomatically: false,
  showsBackgroundLocationIndicator: true,
  foregroundService: {
    notificationTitle: 'KumustaCheck location sharing is on',
    notificationBody: 'Shared with your family only during live sharing or your location schedules. Open Location to change.',
    notificationColor: '#2E7D32',
  },
};

async function ensureUpdatesRunning() {
  const running = await Location.hasStartedLocationUpdatesAsync(LIVE_TASK).catch(() => false);
  if (!running) await Location.startLocationUpdatesAsync(LIVE_TASK, UPDATE_OPTIONS);
}

export async function requestBackgroundLocation(): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.granted;
}

/**
 * liveUntil value meaning "until I turn it off": 9999-01-01 UTC. Keeping it a
 * timestamp means every "liveUntil > now" check treats it as live, with no
 * extra field. firestore.rules allows exactly this value (see isLiveUntil).
 */
export const LIVE_UNTIL_TURNED_OFF_MS = Date.UTC(9999, 0, 1);

/** True when live sharing was started with "Until I turn it off". */
export function isOpenEndedLive(liveUntilMs: number): boolean {
  return liveUntilMs >= LIVE_UNTIL_TURNED_OFF_MS;
}

/** Starts live sharing for `hours` hours, or until the member turns it off if `hours` is null. */
export async function startLiveSharing(circleId: string, uid: string, hours: number | null): Promise<boolean> {
  if (!(await requestBackgroundLocation())) return false;
  const until = Timestamp.fromMillis(hours == null ? LIVE_UNTIL_TURNED_OFF_MS : Date.now() + hours * 3600 * 1000);
  const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
  await updateDoc(doc(db, 'circles', circleId, 'members', uid), {
    liveUntil: until,
    liveLocation: first
      ? { latitude: first.coords.latitude, longitude: first.coords.longitude, accuracy: first.coords.accuracy ?? null, at: serverTimestamp() }
      : null,
  });
  await ensureUpdatesRunning();
  return true;
}

/** Stops sharing now. Background updates keep running (without sharing) if location schedules are set. */
export async function stopLiveSharing(circleId: string, member: Member, plan: PlanId) {
  const keepForSchedules = schedulesAllowed(plan) && (member.locationSchedules?.length ?? 0) > 0;
  if (!keepForSchedules && (await Location.hasStartedLocationUpdatesAsync(LIVE_TASK).catch(() => false))) {
    await Location.stopLocationUpdatesAsync(LIVE_TASK).catch(() => {});
  }
  await updateDoc(doc(db, 'circles', circleId, 'members', member.uid), { liveUntil: null, liveLocation: null });
  await tellFamilySharingStopped(circleId, member, 'live');
}

/** True when the family can currently see where this member is (last shared spot or live). */
export function isSharingLocation(member: Member, now = Date.now()): boolean {
  const live = (member.liveUntil?.toMillis() ?? 0) > now && !!member.liveLocation;
  return live || !!member.lastLocation || (member.locationSchedules?.length ?? 0) > 0;
}

/**
 * "Stop sharing my location": stops live sharing and location schedules, removes
 * the last shared location from the family's list, and tells the family.
 * (Location posts in Updates stay; the author can delete them there.)
 */
export async function stopAllLocationSharing(circleId: string, member: Member) {
  await Location.stopLocationUpdatesAsync(LIVE_TASK).catch(() => {});
  await updateDoc(doc(db, 'circles', circleId, 'members', member.uid), {
    liveUntil: null,
    liveLocation: null,
    lastLocation: null,
    locationSchedules: [],
  });
  await tellFamilySharingStopped(circleId, member, 'all');
}

async function tellFamilySharingStopped(circleId: string, member: Member, what: 'all' | 'live') {
  try {
    await notify(circleId, await othersIn(circleId, member.uid), {
      type: 'location_stopped',
      title:
        what === 'all'
          ? `${member.displayName} stopped sharing their location`
          : `${member.displayName} stopped sharing their live location`,
      body: what === 'all' ? 'Their location is no longer shown. You can ask for it or call them.' : 'Their live location is no longer shown.',
      url: '/location',
      subjectUid: member.uid,
    });
  } catch (e) {
    // A failed notice never undoes stopping.
    console.warn('Notification failed', e);
  }
}

/**
 * Makes background updates match the member record (call when the app opens):
 * running while live sharing is on or location schedules exist, stopped otherwise.
 */
export async function syncLiveSharing(member: Member, plan: PlanId) {
  const running = await Location.hasStartedLocationUpdatesAsync(LIVE_TASK).catch(() => false);
  const live = (member.liveUntil?.toMillis() ?? 0) > Date.now();
  const scheduled = schedulesAllowed(plan) && (member.locationSchedules?.length ?? 0) > 0;
  if (running && !live && !scheduled) {
    await Location.stopLocationUpdatesAsync(LIVE_TASK).catch(() => {});
  } else if (!running && (live || scheduled)) {
    const perm = await Location.getBackgroundPermissionsAsync().catch(() => null);
    if (perm?.granted) await Location.startLocationUpdatesAsync(LIVE_TASK, UPDATE_OPTIONS).catch(() => {});
  }
}

/** Turns location schedules on (asks for "all the time" location access). Returns false if refused. */
export async function enableScheduledSharing(): Promise<boolean> {
  if (!(await requestBackgroundLocation())) return false;
  await ensureUpdatesRunning();
  return true;
}

// ---------------------------------------------------------------------------
// Safe Arrival
// ---------------------------------------------------------------------------

TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(
  GEOFENCE_TASK,
  async ({ data, error }) => {
    if (error || !data || data.eventType !== Location.GeofencingEventType.Enter) return;
    const tripId = data.region.identifier;
    const uid = auth.currentUser?.uid;
    if (!tripId || !uid) return;
    const user = await getDoc(doc(db, 'users', uid));
    const circleId: string | undefined = user.data()?.circleId;
    await Location.stopGeofencingAsync(GEOFENCE_TASK).catch(() => {});
    if (circleId) await finishTrip(circleId, tripId, 'arrived').catch(() => {});
  },
);

export const DEFAULT_ARRIVAL_RADIUS = 150;

/** Thrown by startTrip when the phone is already inside the destination area. */
export class AlreadyThereError extends Error {}

/** Distance in metres between two points (haversine). */
export function distanceMetres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Starts a Safe Arrival trip: the family is told when this phone reaches the place. */
export async function startTrip(
  circleId: string,
  me: Member,
  place: Place,
  notifyUids: string[],
  expectedInMinutes: number | null = null,
): Promise<string | null> {
  if (!(await requestBackgroundLocation())) return null;
  // Geofences report "enter" straight away if the trip starts inside the area.
  const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
  if (here && distanceMetres(here.coords, place) <= place.radius) {
    throw new AlreadyThereError(`You're already at ${place.name}.`);
  }
  const ref = await addDoc(collection(db, 'circles', circleId, 'trips'), {
    uid: me.uid,
    displayName: me.displayName,
    placeId: place.id,
    destinationName: place.name,
    latitude: place.latitude,
    longitude: place.longitude,
    radius: place.radius,
    notifyUids,
    status: 'active',
    startedAt: serverTimestamp(),
    arrivedAt: null,
    expectedBy: expectedInMinutes ? Timestamp.fromMillis(Date.now() + expectedInMinutes * 60_000) : null,
  });
  await notify(circleId, notifyUids, {
    type: 'trip',
    title: `${me.displayName} is on the way 🚗`,
    body: `${me.displayName} is heading to ${place.name}. You'll be told when they arrive.`,
    url: '/safe-arrival',
    subjectUid: me.uid,
  }).catch(() => {});
  await Location.startGeofencingAsync(GEOFENCE_TASK, [
    {
      identifier: ref.id,
      latitude: place.latitude,
      longitude: place.longitude,
      radius: place.radius,
      notifyOnEnter: true,
      notifyOnExit: false,
    },
  ]);
  return ref.id;
}

export async function finishTrip(circleId: string, tripId: string, status: 'arrived' | 'cancelled') {
  await Location.stopGeofencingAsync(GEOFENCE_TASK).catch(() => {});
  const ref = doc(db, 'circles', circleId, 'trips', tripId);
  const trip = (await getDoc(ref)).data();
  if (!trip || trip.status !== 'active') return;
  await updateDoc(ref, {
    status,
    arrivedAt: status === 'arrived' ? serverTimestamp() : null,
  });
  const arrived = status === 'arrived';
  await notify(circleId, trip.notifyUids ?? [], {
    type: 'trip',
    title: arrived ? `${trip.displayName} arrived safely ✅` : `${trip.displayName} cancelled their trip`,
    body: arrived
      ? `${trip.displayName} has arrived at ${trip.destinationName}.`
      : `${trip.displayName} is no longer heading to ${trip.destinationName}.`,
    url: '/safe-arrival',
    subjectUid: trip.uid,
    sms: arrived ? `${trip.displayName} arrived safely at ${trip.destinationName}.` : undefined,
  }).catch(() => {});
}
