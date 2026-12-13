import { useEffect } from 'react';
import { Tabs, router } from 'expo-router';
import { Pressable, View, type AccessibilityState, type ColorValue, type GestureResponderEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HeaderBell } from '../../components/HeaderBell';
import type { IconName } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { syncLiveSharing } from '../../lib/background';
import { colors, font } from '../../lib/theme';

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
        accessibilityLabel="Daily check-in"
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
  // Keep background location in step with live sharing and location schedules
  // (e.g. stop it if sharing expired while the app was closed, restart it for schedules).
  useEffect(() => {
    syncLiveSharing(me, circle.plan).catch(() => {});
  }, [me, circle.plan]);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
        tabBarStyle: { height: 72, paddingTop: 6, backgroundColor: colors.surface },
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTitleAlign: 'center',
        headerTitleStyle: { fontSize: font.large, fontWeight: '700', color: colors.text },
        headerRight: () => <HeaderBell />,
        headerRightContainerStyle: { paddingRight: 12 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen
        name="feed"
        options={{ title: 'Updates', headerTitle: 'Family Updates', headerTitleAlign: 'left', tabBarIcon: icon('newspaper-outline', 'newspaper') }}
      />
      <Tabs.Screen
        name="check-in"
        options={{
          title: 'Daily Check-In',
          tabBarLabel: () => null,
          tabBarButton: (props) => <CheckInTabButton {...props} />,
          headerRight: () => (
            <Pressable onPress={() => router.push('/history')} accessibilityRole="button" accessibilityLabel="Check-in history" hitSlop={12} style={{ padding: 6 }}>
              <Ionicons name="time-outline" size={26} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen name="location" options={{ title: 'Location', tabBarIcon: icon('location-outline', 'location') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('ellipsis-horizontal', 'ellipsis-horizontal') }} />
    </Tabs>
  );
}
