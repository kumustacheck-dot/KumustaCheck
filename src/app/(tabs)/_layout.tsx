import { useEffect } from 'react';
import { Tabs, router } from 'expo-router';
import { AppState, Pressable, Text, View, type AccessibilityState, type ColorValue, type GestureResponderEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderActions, HeaderMenu } from '../../components/HeaderBell';
import type { IconName } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { collection } from '@react-native-firebase/firestore';
import { syncLiveSharing } from '../../lib/background';
import { syncCalendarReminders } from '../../lib/calendarReminders';
import { db } from '../../lib/firebase';
import { hasFeature } from '../../lib/plans';
import { syncRoutineReminders } from '../../lib/routineReminders';
import { registerBackgroundSweep, runSweep } from '../../lib/sweep';
import type { CalendarEvent, Routine } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { colors, font } from '../../lib/theme';
import { t } from '../../lib/i18n';

function icon(name: IconName, activeName: IconName) {
  return function TabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
    return <Ionicons name={focused ? activeName : name} color={color as string} size={size} />;
  };
}

/** The raised green heart in the middle of the tab bar: opens Daily Check-In. */
interface TabButtonProps {
  onPress?: ((e: GestureResponderEvent) => void) | null;
  accessibilityState?: AccessibilityState;
  'aria-selected'?: boolean;
}

function CheckInTabButton({ onPress, accessibilityState, 'aria-selected': ariaSelected }: TabButtonProps) {
  const focused = !!(accessibilityState?.selected ?? ariaSelected);
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable
        onPress={(e) => onPress?.(e)}
        accessibilityRole="button"
        accessibilityLabel={t("Daily check-in")}
        accessibilityState={{ selected: focused }}
        style={({ pressed }) => ({
          top: -18,
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: focused ? colors.primaryDark : colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 4,
          borderColor: colors.background,
          shadowColor: colors.primaryDark,
          shadowOpacity: 0.3,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 4 },
          elevation: 6,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        })}
      >
        <Ionicons name="heart-outline" size={30} color={colors.white} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { circle, me } = useCircle();
  // Keep the tab bar above the system navigation area (gesture bar or buttons),
  // so taps on the tabs are not taken as the swipe-home gesture.
  const { bottom: bottomInset } = useSafeAreaInsets();
  // Keep background location in step with live sharing and location schedules
  // (e.g. stop it if sharing expired while the app was closed, restart it for schedules).
  useEffect(() => {
    syncLiveSharing(me, circle.plan).catch(() => {});
  }, [me, circle.plan]);

  // No server on the free plan: this phone helps check for missed check-ins
  // and other family alerts while the app is open, and in the background.
  const circleId = circle.id;
  useEffect(() => {
    registerBackgroundSweep().catch(() => {});
    runSweep(circleId).catch(() => {});
    const timer = setInterval(() => runSweep(circleId).catch(() => {}), 5 * 60 * 1000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') runSweep(circleId).catch(() => {});
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [circleId]);

  // Family calendar reminders (Family Basic) as local notifications on this phone.
  const calendarOn = hasFeature(circle.plan, 'milestoneReminders');
  const events = useLiveQuery<CalendarEvent>(
    calendarOn ? collection(db, 'circles', circleId, 'events') : null,
    `tab-events:${circleId}:${calendarOn}`,
  );
  const eventsKey = events.data.map((e) => `${e.id}:${e.date}:${e.time ?? ''}:${e.title}`).join('|');
  useEffect(() => {
    if (events.loading) return;
    syncCalendarReminders(events.data, calendarOn).catch(() => {});
    // eventsKey captures the parts of events.data that matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventsKey, calendarOn, events.loading]);

  // Daily routine reminders ("Drink medicine at 9:00 AM") for routines that are for me or anyone.
  const routines = useLiveQuery<Routine>(collection(db, 'circles', circleId, 'routines'), `tab-routines:${circleId}`);
  const routinesKey = routines.data
    .map((r) => `${r.id}:${r.time ?? ''}:${r.assigneeId ?? ''}:${r.doneDate ?? ''}:${r.title}`)
    .join('|');
  useEffect(() => {
    if (routines.loading) return;
    syncRoutineReminders(routines.data, me.uid).catch(() => {});
    // routinesKey captures the parts of routines.data that matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routinesKey, me.uid, routines.loading]);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        // Tab labels stay at one size: five labels have to fit across the phone.
        // A longer name (Tagalog "Mga update") shrinks a little instead of being cut off.
        tabBarLabel: ({ color, children }) => (
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color, fontSize: 13, fontWeight: '600', paddingHorizontal: 2 }}>
            {children}
          </Text>
        ),
        tabBarStyle: { height: 72 + bottomInset, paddingTop: 6, paddingBottom: bottomInset, backgroundColor: colors.surface },
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        // Left, so long titles ("Emotion Tracker") don't run into the bell and menu.
        headerTitleAlign: 'left',
        headerTitleStyle: { fontSize: font.large, fontWeight: '700', color: colors.text },
        headerRight: () => <HeaderActions />,
        headerRightContainerStyle: { paddingRight: 12 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("Home"), headerShown: false, tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen
        name="feed"
        options={{ title: t("Updates"), headerTitle: t("Family Updates"), tabBarIcon: icon('newspaper-outline', 'newspaper') }}
      />
      <Tabs.Screen
        name="check-in"
        options={{
          title: t("Daily Check-In"),
          tabBarLabel: () => null,
          tabBarButton: (props) => <CheckInTabButton {...props} />,
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pressable onPress={() => router.push('/history')} accessibilityRole="button" accessibilityLabel={t("Check-in history")} hitSlop={12} style={{ padding: 6 }}>
                <Ionicons name="time-outline" size={26} color={colors.text} />
              </Pressable>
              <HeaderMenu />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="feelings"
        options={{ title: t("Feelings"), headerTitle: t("Emotion Tracker"), tabBarIcon: icon('happy-outline', 'happy') }}
      />
      <Tabs.Screen name="location" options={{ title: t("Location"), tabBarIcon: icon('location-outline', 'location') }} />
    </Tabs>
  );
}
