import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Card, ListItem, Screen, styles } from '../components/ui';
import { PlanBadge } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { formatTime } from '../lib/dates';
import { formatPhone } from '../lib/phone';
import { PLANS } from '../lib/plans';
import { currentTextSize, TEXT_SIZES } from '../lib/textSize';
import { colors } from '../lib/theme';
import { currentLanguage, t } from '../lib/i18n';

function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

export default function More() {
  const { circle, me, members, signOut } = useCircle();
  const plan = PLANS[circle.plan];

  return (
    <Screen>
      <Card style={{ paddingVertical: 0 }}>
        <ListItem
          icon="person-circle-outline"
          title={t("My profile")}
          subtitle={[me.displayName, me.nickname && `"${me.nickname}"`, formatPhone(me.phoneNumber)].filter(Boolean).join(' · ')}
          onPress={() => router.push('/settings/profile')}
        />
        <Divider />
        <ListItem
          icon="time-outline"
          title={t("Check-in time")}
          subtitle={t("Every day at {0}", [formatTime(me.checkInTime)])}
          onPress={() => router.push('/settings/check-in-time')}
        />
        <Divider />
        <ListItem icon="calendar-outline" title={t("Check-in history")} onPress={() => router.push('/history')} />
        <Divider />
        <ListItem icon="notifications-outline" title={t("Notifications")} onPress={() => router.push('/notifications')} />
        <Divider />
        <ListItem
          icon="battery-charging-outline"
          title={t("Keep alerts working")}
          subtitle={t("Battery settings for this phone")}
          onPress={() => router.push('/settings/background')}
        />
        <Divider />
        <ListItem
          icon="text-outline"
          title={t("Text size")}
          subtitle={t(TEXT_SIZES.find((s) => s.id === currentTextSize)?.label ?? '')}
          onPress={() => router.push('/settings/text-size')}
        />
        <Divider />
        <ListItem
          icon="language-outline"
          title="Language · Wika"
          subtitle={currentLanguage === 'tl' ? 'Tagalog' : 'English'}
          onPress={() => router.push('/settings/language')}
        />
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        <ListItem
          icon="people-outline"
          title={t("Family circle")}
          subtitle={t("{0} · {1} of {2} members", [circle.name, members.length, plan.maxMembers])}
          onPress={() => router.push('/settings/members')}
        />
        <Divider />
        <ListItem icon="list-outline" title={t("Routine Checklist")} onPress={() => router.push('/routines')} />
        <Divider />
        <ListItem
          icon="calendar-number-outline"
          title={t("Family Calendar")}
          subtitle={t("Activities, birthdays and milestones")}
          onPress={() => router.push('/calendar')}
          right={<PlanBadge plan="basic" />}
        />
        <Divider />
        <ListItem
          icon="pulse-outline"
          title={t("Family Pulse")}
          subtitle={t("Your family's week at a glance")}
          onPress={() => router.push('/pulse')}
          right={<PlanBadge plan="plus" />}
        />
        <Divider />
        <ListItem
          icon="car-outline"
          title={t("Safe Arrival")}
          subtitle={t("Tell family when you get there")}
          onPress={() => router.push('/safe-arrival')}
          right={<PlanBadge plan="plus" />}
        />
        <Divider />
        <ListItem
          icon="bar-chart-outline"
          title={t("Activity reports")}
          subtitle={t("Monthly report for the whole family")}
          onPress={() => router.push('/reports')}
          right={<PlanBadge plan="premium" />}
        />
        <Divider />
        <ListItem
          icon="chatbubble-ellipses-outline"
          title={t("SMS alerts")}
          subtitle={t("Text-message backup for alerts")}
          onPress={() => router.push('/settings/sms')}
          right={<PlanBadge plan="premium" />}
        />
        <Divider />
        <ListItem icon="warning-outline" title={t("One-Tap SOS")} onPress={() => router.push('/sos')} danger />
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        <ListItem
          icon="star-outline"
          title={t("Choose a Plan")}
          subtitle={t("{0} · Pilot mode (no payment)", [plan.name])}
          onPress={() => router.push('/settings/plan')}
          right={<PlanBadge plan={circle.plan} />}
        />
        <Divider />
        <ListItem icon="shield-checkmark-outline" title={t("Privacy")} onPress={() => router.push('/settings/privacy')} />
        <Divider />
        <ListItem
          icon="help-buoy-outline"
          title={t("Help & support")}
          subtitle={circle.plan === 'premium' ? t("Priority support") : undefined}
          onPress={() => router.push('/support')}
        />
        <Divider />
        <ListItem
          icon="log-out-outline"
          title={t("Sign out")}
          danger
          onPress={() =>
            Alert.alert(t("Sign out?"), t("You will stop getting reminders and family alerts on this phone."), [
              { text: t("Cancel"), style: 'cancel' },
              { text: t("Sign out"), style: 'destructive', onPress: () => signOut() },
            ])
          }
        />
      </Card>
      <AppVersion />
    </Screen>
  );
}

/** Which version of the app (and which over-the-air update) this phone is running. */
function AppVersion() {
  const version = Constants.expoConfig?.version ?? '';
  const update = Updates.isEmbeddedLaunch
    ? 'built-in'
    : t("update {0}{1}", [Updates.updateId?.slice(0, 8) ?? '', Updates.createdAt ? ` · ${Updates.createdAt.toLocaleDateString()}` : '']);
  return (
    <Text style={[styles.hint, { textAlign: 'center', marginTop: 8 }]}>
      {t("KumustaCheck")}{' '}{version} ({__DEV__ ? 'development' : update})
    </Text>
  );
}
