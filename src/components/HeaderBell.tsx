import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where } from '@react-native-firebase/firestore';
import { useSession } from '../context/SessionContext';
import { db } from '../lib/firebase';
import { colors } from '../lib/theme';
import { useLiveQuery } from '../lib/useLiveQuery';
import { t } from '../lib/i18n';

export function useUnreadCount(): number {
  const { user } = useSession();
  const unread = useLiveQuery<{ id: string }>(
    user ? query(collection(db, 'users', user.uid, 'notifications'), where('read', '==', false)) : null,
    `unread:${user?.uid}`,
  );
  return unread.data.length;
}

/** Top-right ☰ button that opens the More menu (profile, family circle, plan, settings). */
export function HeaderMenu() {
  return (
    <Pressable
      onPress={() => router.push('/more')}
      accessibilityRole="button"
      accessibilityLabel={t("More: profile, family and settings")}
      hitSlop={12}
      style={{ padding: 6 }}
    >
      <Ionicons name="menu" size={30} color={colors.text} />
    </Pressable>
  );
}

/** The bell and, to its right, the ☰ menu: top right of the main screens. */
export function HeaderActions() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <HeaderBell />
      <HeaderMenu />
    </View>
  );
}

/** Top-right bell that opens Notifications, with a dot for unread ones. */
export function HeaderBell() {
  const unread = useUnreadCount();
  return (
    <Pressable
      onPress={() => router.push('/notifications')}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? t("Notifications, {0} unread", [unread]) : t("Notifications")}
      hitSlop={12}
      style={{ padding: 6 }}
    >
      <Ionicons name="notifications-outline" size={26} color={colors.text} />
      {unread > 0 && (
        <View
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: colors.call,
            borderWidth: 1.5,
            borderColor: colors.background,
          }}
        />
      )}
    </Pressable>
  );
}
