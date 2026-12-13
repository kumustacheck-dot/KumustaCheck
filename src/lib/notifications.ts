import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { arrayRemove, arrayUnion, doc, updateDoc } from '@react-native-firebase/firestore';
import { db } from './firebase';
import { parseTime } from './dates';

const REMINDER_ID = 'daily-check-in-reminder';

/** Android channels. Pushes sent by family members' phones use these channel ids. */
export const CHANNELS = {
  default: 'default',
  sos: 'sos',
  reminders: 'reminders',
} as const;

// Show notifications while the app is open, too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setUpNotificationChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNELS.default, {
    name: 'Family updates',
    importance: AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.reminders, {
    name: 'Check-in reminders',
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.sos, {
    name: 'SOS and missed check-ins',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 500, 250, 500, 250, 500],
    lightColor: '#D93025',
    bypassDnd: true,
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** Schedules (or moves) the local daily "I'm Okay" reminder. */
export async function scheduleDailyReminder(checkInTime: string) {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
  const { hour, minute } = parseTime(checkInTime);
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: {
      title: 'Kumusta ka? 💚',
      body: 'Tap "I\'m Okay" to let your family know you\'re safe today.',
      data: { url: '/check-in' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: CHANNELS.reminders,
    },
  });
}

export async function cancelDailyReminder() {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
}

function easProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Registers this device for push notifications (through Expo's push service)
 * and saves the token on my member record, so family members' phones can send
 * me alerts directly. Returns the token, or null if push is unavailable here.
 */
export async function registerPushToken(circleId: string, uid: string): Promise<string | null> {
  if (!Device.isDevice) return null; // Emulators/simulators can't receive push.
  const projectId = easProjectId();
  if (!projectId) {
    console.warn('Push notifications are off: run `npx eas-cli@latest init` to add an EAS projectId.');
    return null;
  }
  if (!(await requestNotificationPermission())) return null;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await updateDoc(doc(db, 'circles', circleId, 'members', uid), { pushTokens: arrayUnion(token) });
  return token;
}

export async function unregisterPushToken(circleId: string, uid: string, token: string | null) {
  if (!token) return;
  await updateDoc(doc(db, 'circles', circleId, 'members', uid), { pushTokens: arrayRemove(token) }).catch(() => {});
}
