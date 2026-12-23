import { useCallback, useState } from 'react';
import { Linking, Text, View, Platform, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { Body, Button, Card, Row, Screen, styles, type IconName } from '../../components/ui';
import { relativeTime } from '../../lib/dates';
import { readLocal, writeLocal } from '../../lib/localStore';
import { colors, font, radius, space } from '../../lib/theme';
import { t } from '../../lib/i18n';

type Check = 'ok' | 'problem' | 'unknown';

/**
 * Battery guide: many Android phones (Tecno, Infinix, itel, Samsung, Xiaomi, OPPO, vivo, Huawei, ...)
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
        {t("To save battery, some phones stop apps when the screen is off. Then KumustaCheck can't check on your family or warn you in time. These steps take about a minute.")}
      </Body>

      <Card>
        <Text style={styles.heading}>{t("On this phone")}</Text>
        <StatusLine
          state={notif}
          okText={t("Notifications are allowed")}
          problemText={t("Notifications are turned off")}
          action={notif === 'problem' ? { label: t("Allow notifications"), onPress: allowNotifications } : undefined}
        />
        <StatusLine state={background} okText={t("Background checks are allowed")} problemText={t("Background checks are blocked")} />
        <Text style={styles.hint}>
          {local.lastBackgroundCheckAt
            ? t("Last background check: {0}", [relativeTime(new Date(local.lastBackgroundCheckAt))])
            : t("No background check yet. It runs about every 15 minutes while the app is closed.")}
        </Text>
      </Card>

      <Card>
        <Text style={styles.heading}>{t("1. Battery: let it run")}</Text>
        <Step icon="settings-outline" text={t("Tap \"Open KumustaCheck settings\" below.")} />
        <Step icon="battery-charging-outline" text={t("Tap Battery, then choose \"Unrestricted\" or \"Don't optimize\". On some phones it is \"Allow background activity\": turn it on.")} />
        <Button title={t("Open KumustaCheck settings")} icon="open-outline" variant="secondary" onPress={() => Linking.openSettings()} />
      </Card>

      <AutoStartCard />

      <Card>
        <Text style={styles.heading}>{t("3. Keep it in recent apps")}</Text>
        <Step icon="lock-closed-outline" text={t("Open your recent apps. On the KumustaCheck card, tap the lock (or swipe it down) so it stays open.")} />
        <Step icon="hand-left-outline" text={t("Don't swipe KumustaCheck away. Closing it that way can stop alerts.")} />
      </Card>

      <Button title={t("I've done this")} icon="checkmark-circle-outline" onPress={done} />
      {local.batteryGuideDone && <Body muted>{t("You did this before. Come back here any time alerts seem late.")}</Body>}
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
          {state === 'unknown' ? t("Checking…") : ok ? okText : problemText}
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

/** Auto-start steps for each Android brand. The menu names are what the phones show. */
const BRANDS: { match: RegExp; name: string; steps: string[] }[] = [
  {
    match: /tecno|infinix|itel|transsion/i,
    name: 'Tecno, Infinix, itel',
    steps: [
      'Open the "Phone Master" app (or Settings → Battery). Find "App launch" or "Auto-start".',
      'Find KumustaCheck and turn on Auto-launch, Secondary launch and Run in background.',
    ],
  },
  {
    match: /samsung/i,
    name: 'Samsung',
    steps: [
      'Settings → Battery → Background usage limits.',
      'Make sure KumustaCheck is not in "Sleeping apps" or "Deep sleeping apps". Add it to "Never sleeping apps".',
    ],
  },
  {
    match: /xiaomi|redmi|poco/i,
    name: 'Xiaomi, Redmi, POCO',
    steps: [
      'Settings → Apps → Manage apps → KumustaCheck.',
      'Turn on Autostart. Then tap Battery saver and choose "No restrictions".',
    ],
  },
  {
    match: /oppo|realme/i,
    name: 'OPPO, realme',
    steps: [
      'Settings → Apps → App management → KumustaCheck → Battery usage.',
      'Turn on "Allow auto launch" and "Allow background activity".',
    ],
  },
  {
    match: /vivo|iqoo/i,
    name: 'vivo, iQOO',
    steps: [
      'Settings → Battery → Background power consumption management → KumustaCheck → Allow.',
      'Then i Manager → App manager → Autostart manager, and turn on KumustaCheck.',
    ],
  },
  {
    match: /huawei|honor/i,
    name: 'Huawei, Honor',
    steps: [
      'Settings → Battery → App launch → KumustaCheck.',
      'Turn off "Manage automatically", then turn on Auto-launch, Secondary launch and Run in background.',
    ],
  },
  {
    match: /oneplus/i,
    name: 'OnePlus',
    steps: [
      'Settings → Battery → Battery optimization → KumustaCheck → Don\'t optimize.',
      'Then Settings → Apps → KumustaCheck → Battery, and turn on "Allow background activity".',
    ],
  },
  {
    match: /google|pixel|motorola|nokia|hmd|sony|asus|lenovo/i,
    name: 'Google Pixel, Motorola, Nokia and others',
    steps: ['These phones have no separate auto-start setting. Step 1 is enough.'],
  },
];

/** The phone's maker, as Android reports it (e.g. "TECNO MOBILE LIMITED"). */
function phoneMaker(): string {
  const c = Platform.constants as { Manufacturer?: string; Brand?: string };
  return `${c.Manufacturer ?? ''} ${c.Brand ?? ''}`.trim();
}

function AutoStartCard() {
  const maker = phoneMaker();
  const mine = BRANDS.find((b) => b.match.test(maker));
  const [showAll, setShowAll] = useState(!mine);
  const others = BRANDS.filter((b) => b !== mine);
  return (
    <Card>
      <Text style={styles.heading}>{t("2. Auto-start: let it start by itself")}</Text>
      <Body muted>{t("Many phones block apps from starting in the background. Find your phone below.")}</Body>
      {mine && <BrandSteps brand={mine} highlight />}
      {mine && (
        <Pressable onPress={() => setShowAll(!showAll)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.body }}>
            {showAll ? t("Hide other phones") : t("Show other phones")}
          </Text>
        </Pressable>
      )}
      {showAll && others.map((b) => <BrandSteps key={b.name} brand={b} />)}
    </Card>
  );
}

function BrandSteps({ brand, highlight }: { brand: (typeof BRANDS)[number]; highlight?: boolean }) {
  return (
    <View
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.md,
        borderWidth: highlight ? 2 : 1,
        borderColor: highlight ? colors.primary : colors.border,
        backgroundColor: highlight ? colors.primarySoft : colors.surface,
      }}
    >
      <Text style={[styles.body, { fontWeight: '800' }]}>
        {brand.name}
        {highlight ? <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{' · '}{t("your phone")}</Text> : null}
      </Text>
      {brand.steps.map((step, i) => (
        <Step key={i} icon={i === 0 ? 'rocket-outline' : 'toggle-outline'} text={t(step)} />
      ))}
    </View>
  );
}

