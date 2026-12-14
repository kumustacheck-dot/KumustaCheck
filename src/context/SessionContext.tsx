import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut as fbSignOut, type User } from '@react-native-firebase/auth';
import { collection, doc, onSnapshot } from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { auth, db } from '../lib/firebase';
import {
  cancelDailyReminder,
  registerPushToken,
  scheduleDailyReminder,
  unregisterPushToken,
} from '../lib/notifications';
import { unregisterBackgroundSweep } from '../lib/sweep';
import type { Circle, Member, UserProfile } from '../lib/types';

interface Session {
  /** True until the first auth state (and profile, if signed in) has loaded. */
  initializing: boolean;
  /** True while the circle and its members are loading for the first time. */
  circleLoading: boolean;
  user: User | null;
  profile: UserProfile | null;
  circle: Circle | null;
  members: Member[];
  /** The signed-in user's own member record in the circle. */
  me: Member | null;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** A snapshot value tagged with the id it was loaded for, so stale data is never shown. */
interface Keyed<T> {
  key: string;
  value: T;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<{ ready: boolean; user: User | null }>({ ready: false, user: null });
  const [profileSnap, setProfileSnap] = useState<Keyed<UserProfile | null> | null>(null);
  const [circleSnap, setCircleSnap] = useState<Keyed<Circle | null> | null>(null);
  const [membersSnap, setMembersSnap] = useState<Keyed<Member[]> | null>(null);
  const pushToken = useRef<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (user) => setAuthState({ ready: true, user })), []);

  const user = authState.user;
  const uid = user?.uid ?? null;

  // users/{uid}
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => setProfileSnap({ key: uid, value: snap.exists() ? (snap.data() as UserProfile) : null }),
      () => setProfileSnap({ key: uid, value: null }),
    );
  }, [uid]);

  const profileReady = uid != null && profileSnap?.key === uid;
  const profile = profileReady ? profileSnap!.value : null;
  const circleId = profile?.circleId ?? null;

  // circles/{circleId} and its members.
  // Right after creating or joining, users/{uid}.circleId shows up locally before
  // the server has added us to the circle, so the first listen can be refused.
  // A refused listener stops for good, so try again a few times.
  const [listenTick, setListenTick] = useState(0);
  const listenRetries = useRef<{ circleId: string | null; count: number }>({ circleId: null, count: 0 });
  useEffect(() => {
    if (!circleId) return;
    if (listenRetries.current.circleId !== circleId) listenRetries.current = { circleId, count: 0 };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const retryLater = () => {
      const r = listenRetries.current;
      if (timer || r.count >= 5) return;
      r.count += 1;
      timer = setTimeout(() => setListenTick((t) => t + 1), 1500 * r.count);
    };
    const unsubCircle = onSnapshot(
      doc(db, 'circles', circleId),
      (snap) =>
        setCircleSnap({ key: circleId, value: snap.exists() ? ({ ...snap.data(), id: snap.id } as Circle) : null }),
      // permission-denied: just joined (retry), or left the circle
      () => {
        setCircleSnap({ key: circleId, value: null });
        retryLater();
      },
    );
    const unsubMembers = onSnapshot(
      collection(db, 'circles', circleId, 'members'),
      (snap) =>
        setMembersSnap({ key: circleId, value: snap.docs.map((d) => ({ ...(d.data() as Member), uid: d.id })) }),
      () => {
        setMembersSnap({ key: circleId, value: [] });
        retryLater();
      },
    );
    return () => {
      if (timer) clearTimeout(timer);
      unsubCircle();
      unsubMembers();
    };
  }, [circleId, listenTick]);

  const circleReady = circleId != null && circleSnap?.key === circleId;
  const membersReady = circleId != null && membersSnap?.key === circleId;
  const circle = circleReady ? circleSnap!.value : null;
  const members = useMemo(
    () => (membersReady ? membersSnap!.value : []),
    [membersReady, membersSnap],
  );
  const me = useMemo(() => members.find((m) => m.uid === uid) ?? null, [members, uid]);

  // Push token, saved on my member record once I'm in a circle.
  const hasMe = me != null;
  useEffect(() => {
    if (!uid || !circleId || !hasMe) return;
    registerPushToken(circleId, uid)
      .then((t) => {
        pushToken.current = t;
      })
      .catch((e) => console.warn('Push registration failed', e));
  }, [uid, circleId, hasMe]);

  // Keep the local daily reminder in step with my check-in time.
  const myCheckInTime = me?.checkInTime;
  useEffect(() => {
    if (myCheckInTime) scheduleDailyReminder(myCheckInTime).catch(() => {});
  }, [myCheckInTime]);

  const value = useMemo<Session>(
    () => ({
      initializing: !authState.ready || (uid != null && !profileReady),
      circleLoading: circleId != null && (!circleReady || !membersReady),
      user,
      profile,
      circle,
      members,
      me,
      signOut: async () => {
        if (uid && circleId) await unregisterPushToken(circleId, uid, pushToken.current);
        pushToken.current = null;
        await cancelDailyReminder();
        await unregisterBackgroundSweep().catch(() => {});
        await GoogleSignin.signOut().catch(() => {});
        await fbSignOut(auth);
      },
    }),
    [authState.ready, uid, user, profileReady, profile, circleId, circleReady, membersReady, circle, members, me],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession must be used inside <SessionProvider>');
  return s;
}

type CircleSession = Session & { user: User; circle: Circle; me: Member };

function toCircleSession(s: Session): CircleSession | null {
  return s.user && s.circle && s.me ? { ...s, user: s.user, circle: s.circle, me: s.me } : null;
}

/**
 * For screens inside the signed-in, in-a-circle part of the app. While a
 * screen is closing after the user leaves the circle or signs out, it keeps
 * returning the last known values instead of failing.
 */
export function useCircle(): CircleSession {
  const s = useSession();
  const [last, setLast] = useState<{ from: Session; value: CircleSession } | null>(null);
  const current = toCircleSession(s);
  if (current && last?.from !== s) {
    // Remember the latest complete session (React's "store info from previous renders" pattern).
    setLast({ from: s, value: current });
  }
  const result = current ?? last?.value;
  if (!result) throw new Error('useCircle used before the user has joined a circle');
  return result;
}
