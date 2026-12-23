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
          title="My profile"
          subtitle={[me.displayName, me.nickname && `"${me.nickname}"`, formatPhone(me.phoneNumber)].filter(Boolean).join(' · ')}
          onPress={() => router.push('/settings/profile')}
        />
        <Divider />
        <ListItem
          icon="time-outline"
          title="Check-in time"
          subtitle={`Every day at ${formatTime(me.checkInTime)}`}
          onPress={() => router.push('/settings/check-in-time')}
        />
        <Divider />
        <ListItem icon="calendar-outline" title="Check-in history" onPress={() => router.push('/history')} />
        <Divider />
        <ListItem icon="notifications-outline" title="Notifications" onPress={() => router.push('/notifications')} />
        <Divider />
        <ListItem
          icon="battery-charging-outline"
          title="Keep alerts working"
          subtitle="Battery settings for this phone"
          onPress={() => router.push('/settings/background')}
        />
        <Divider />
        <ListItem
          icon="text-outline"
          title="Text size"
          subtitle={TEXT_SIZES.find((s) => s.id === currentTextSize)?.label}
          onPress={() => router.push('/settings/text-size')}
        />
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        <ListItem
          icon="people-outline"
          title="Family circle"
          subtitle={`${circle.name} · ${members.length} of ${plan.maxMembers} members`}
          onPress={() => router.push('/settings/members')}
        />
        <Divider />
        <ListItem icon="list-outline" title="Routine Checklist" onPress={() => router.push('/routines')} />
        <Divider />
        <ListItem
          icon="calendar-number-outline"
          title="Family Calendar"
          subtitle="Activities, birthdays and milestones"
          onPress={() => router.push('/calendar')}
          right={<PlanBadge plan="basic" />}
        />
        <Divider />
        <ListItem
          icon="pulse-outline"
          title="Family Pulse"
          subtitle="Your family's week at a glance"
          onPress={() => router.push('/pulse')}
          right={<PlanBadge plan="plus" />}
        />
        <Divider />
        <ListItem
          icon="car-outline"
          title="Safe Arrival"
          subtitle="Tell family when you get there"
          onPress={() => router.push('/safe-arrival')}
          right={<PlanBadge plan="plus" />}
        />
        <Divider />
        <ListItem
          icon="bar-chart-outline"
          title="Activity reports"
          subtitle="Monthly report for the whole family"
          onPress={() => router.push('/reports')}
          right={<PlanBadge plan="premium" />}
        />
        <Divider />
        <ListItem
          icon="chatbubble-ellipses-outline"
          title="SMS alerts"
          subtitle="Text-message backup for alerts"
          onPress={() => router.push('/settings/sms')}
          right={<PlanBadge plan="premium" />}
        />
        <Divider />
        <ListItem icon="warning-outline" title="One-Tap SOS" onPress={() => router.push('/sos')} danger />
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        <ListItem
          icon="star-outline"
          title="Choose a Plan"
          subtitle={`${plan.name} · Pilot mode (no payment)`}
          onPress={() => router.push('/settings/plan')}
          right={<PlanBadge plan={circle.plan} />}
        />
        <Divider />
        <ListItem icon="shield-checkmark-outline" title="Privacy" onPress={() => router.push('/settings/privacy')} />
        <Divider />
        <ListItem
          icon="help-buoy-outline"
          title="Help & support"
          subtitle={circle.plan === 'premium' ? 'Priority support' : undefined}
          onPress={() => router.push('/support')}
        />
        <Divider />
        <ListItem
          icon="log-out-outline"
          title="Sign out"
          danger
          onPress={() =>
            Alert.alert('Sign out?', 'You will stop getting reminders and family alerts on this phone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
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
    : `update ${Updates.updateId?.slice(0, 8) ?? ''}${Updates.createdAt ? ` · ${Updates.createdAt.toLocaleDateString()}` : ''}`;
  return (
    <Text style={[styles.hint, { textAlign: 'center', marginTop: 8 }]}>
      KumustaCheck {version} ({__DEV__ ? 'development' : update})
    </Text>
  );
}
