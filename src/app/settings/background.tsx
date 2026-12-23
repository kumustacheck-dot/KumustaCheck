import { useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { Body, Button, Card, Row, Screen, styles, type IconName } from '../../components/ui';
import { relativeTime } from '../../lib/dates';
import { readLocal, writeLocal } from '../../lib/localStore';
import { colors, font, radius, space } from '../../lib/theme';

type Check = 'ok' | 'problem' | 'unknown';

/**
 * Battery guide: Android (especially Tecno, Infinix, itel, Xiaomi, Oppo, Vivo)
 * stops apps in the background to save battery, which can delay missed
 * check-in and SOS alerts. This walks the member through allowing it.
 */
export default function BackgroundGuide() {
  const [notif, setNotif] = useState<Check>('unknown');
  const [background, setBackground] = useState<Check>('unknown');
  const [local, setLocal] = useState(() => readLocal());

  const refresh = useCallback(() => {
    setLocal(readLocal());
    Notifications.getPermissionsAsync()
      .then((p) => setNotif(p.granted ? 'ok' : 'problem'))
      .catch(() => setNotif('unknown'));
    BackgroundTask.getStatusAsync()
      .then((s) => setBackground(s === BackgroundTask.BackgroundTaskStatus.Available ? 'ok' : 'problem'))
      .catch(() => setBackground('unknown'));
  }, []);
  // Re-check when coming back from the phone's settings.
  useFocusEffect(refresh);

  async function allowNotifications() {
    const p = await Notifications.requestPermissionsAsync().catch(() => null);
    if (!p?.granted) await Linking.openSettings();
    refresh();
  }

  function done() {
    writeLocal({ batteryGuideDone: true });
    router.back();
  }

  return (
    <Screen>
      <Body>
        To save battery, some phones stop apps when the screen is off. Then KumustaCheck can't check on your family or
        warn you in time. These steps take about a minute.
      </Body>

      <Card>
        <Text style={styles.heading}>On this phone</Text>
        <StatusLine
          state={notif}
          okText="Notifications are allowed"
          problemText="Notifications are turned off"
          action={notif === 'problem' ? { label: 'Allow notifications', onPress: allowNotifications } : undefined}
        />
        <StatusLine state={background} okText="Background checks are allowed" problemText="Background checks are blocked" />
        <Text style={styles.hint}>
          {local.lastBackgroundCheckAt
            ? `Last background check: ${relativeTime(new Date(local.lastBackgroundCheckAt))}`
            : 'No background check yet. It runs about every 15 minutes while the app is closed.'}
        </Text>
      </Card>

      <Card>
        <Text style={styles.heading}>1. Battery: let it run</Text>
        <Step icon="settings-outline" text='Tap "Open KumustaCheck settings" below.' />
        <Step icon="battery-charging-outline" text={'Tap Battery, then choose "Unrestricted" or "Don\'t optimize". On some phones it is "Allow background activity": turn it on.'} />
        <Button title="Open KumustaCheck settings" icon="open-outline" variant="secondary" onPress={() => Linking.openSettings()} />
      </Card>

      <Card>
        <Text style={styles.heading}>2. Tecno, Infinix and itel phones</Text>
        <Step icon="rocket-outline" text='Open the "Phone Master" app (or Settings → Battery). Find "App launch" or "Auto-start".' />
        <Step icon="toggle-outline" text="Find KumustaCheck and turn on Auto-launch, Secondary launch and Run in background." />
        <Text style={styles.hint}>Other brands (Xiaomi, Oppo, Vivo, Realme) have a similar "Auto-start" setting.</Text>
      </Card>

      <Card>
        <Text style={styles.heading}>3. Keep it in recent apps</Text>
        <Step icon="lock-closed-outline" text="Open your recent apps. On the KumustaCheck card, tap the lock (or swipe it down) so it stays open." />
        <Step icon="hand-left-outline" text={"Don't swipe KumustaCheck away. Closing it that way can stop alerts."} />
      </Card>

      <Button title="I've done this" icon="checkmark-circle-outline" onPress={done} />
      {local.batteryGuideDone && <Body muted>You did this before. Come back here any time alerts seem late.</Body>}
    </Screen>
  );
}

function Step({ icon, text }: { icon: IconName; text: string }) {
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={colors.primaryDark} />
      </View>
      <Text style={[styles.body, { flex: 1 }]}>{text}</Text>
    </Row>
  );
}

function StatusLine({
  state,
  okText,
  problemText,
  action,
}: {
  state: Check;
  okText: string;
  problemText: string;
  action?: { label: string; onPress: () => void };
}) {
  const ok = state === 'ok';
  const color = state === 'unknown' ? colors.textMuted : ok ? colors.primary : colors.danger;
  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ gap: space.sm }}>
        <Ionicons name={state === 'unknown' ? 'help-circle-outline' : ok ? 'checkmark-circle' : 'alert-circle'} size={24} color={color} />
        <Text style={{ flex: 1, fontSize: font.body, fontWeight: '700', color }}>
          {state === 'unknown' ? 'Checking…' : ok ? okText : problemText}
        </Text>
      </Row>
      {action && (
        <Text
          onPress={action.onPress}
          accessibilityRole="button"
          style={{ alignSelf: 'flex-start', marginLeft: 32, paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.round, backgroundColor: colors.primary, color: colors.white, fontWeight: '800', fontSize: font.small, overflow: 'hidden' }}
        >
          {action.label}
        </Text>
      )}
    </View>
  );
}
