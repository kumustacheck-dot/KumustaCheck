import { useCallback, useState } from 'react';
import { Alert, Pressable, SectionList, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { EmptyState, Loading, Row, styles, type IconName } from '../components/ui';
import { CallButton } from '../components/family';
import { PlanBadge } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { markAllNotificationsRead, markCheckedOn, markNotificationHandled } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import type { PlanId } from '../lib/plans';
import { colors, font, radius, space } from '../lib/theme';
import type { AppNotification, Member, NotificationType } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';

const LOOK: Record<NotificationType, { icon: IconName; color: string; bg: string; plan?: PlanId }> = {
  missed_checkin: { icon: 'time-outline', color: colors.call, bg: colors.callSoft },
  sos: { icon: 'warning-outline', color: colors.danger, bg: colors.dangerSoft },
  sos_resolved: { icon: 'shield-checkmark-outline', color: colors.primary, bg: colors.primarySoft },
  followup: { icon: 'people-outline', color: colors.primary, bg: colors.primarySoft },
  checkin: { icon: 'checkmark', color: colors.primary, bg: colors.primarySoft },
  routine: { icon: 'list-outline', color: colors.primary, bg: colors.primarySoft },
  post: { icon: 'chatbubble-outline', color: colors.primary, bg: colors.primarySoft },
  comment: { icon: 'chatbubbles-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  calendar: { icon: 'calendar-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  location_request: { icon: 'location-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  location_response: { icon: 'location-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  plan: { icon: 'star-outline', color: '#7E22CE', bg: '#F1E4FD' },
  trip: { icon: 'flag-outline', color: '#7E22CE', bg: '#F1E4FD', plan: 'plus' },
  pulse: { icon: 'pulse-outline', color: '#7E22CE', bg: '#F1E4FD', plan: 'plus' },
  smart_alert: { icon: 'alert-circle-outline', color: colors.call, bg: colors.callSoft, plan: 'plus' },
  support: { icon: 'help-buoy-outline', color: colors.primary, bg: colors.primarySoft },
  circle: { icon: 'people-outline', color: colors.primary, bg: colors.primarySoft },
};

function dayLabel(d: Date | undefined): string {
  if (!d) return 'TODAY';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'TODAY';
  if (d.toDateString() === yesterday.toDateString()) return 'YESTERDAY';
  return 'EARLIER';
}

export default function Notifications() {
  const { user, members } = useCircle();
  const items = useLiveQuery<AppNotification>(
    query(collection(db, 'users', user.uid, 'notifications'), orderBy('createdAt', 'desc'), limit(100)),
    `notifications:${user.uid}`,
  );

  useFocusEffect(
    useCallback(() => {
      markAllNotificationsRead(user.uid).catch(() => {});
    }, [user.uid]),
  );

  if (items.loading) return <Loading />;

  const sections: { title: string; data: AppNotification[] }[] = [];
  for (const n of items.data) {
    const title = dayLabel(n.createdAt?.toDate());
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(n);
    else sections.push({ title, data: [n] });
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(n) => n.id}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: space.md, flexGrow: 1 }}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => (
        <Text style={[styles.hint, { fontWeight: '800', letterSpacing: 0.5, marginTop: space.md, marginBottom: space.xs }]}>
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => (
        <NotificationRow item={item} uid={user.uid} subject={members.find((m) => m.uid === item.subjectUid)} />
      )}
      ListEmptyComponent={
        <EmptyState
          icon="notifications-outline"
          title="No notifications"
          body="Check-ins, missed check-ins, SOS alerts and family activity will appear here."
        />
      }
    />
  );
}

function NotificationRow({ item, uid, subject }: { item: AppNotification; uid: string; subject: Member | undefined }) {
  const { circle, me } = useCircle();
  const [busy, setBusy] = useState(false);
  const look = LOOK[item.type] ?? LOOK.circle;
  const time = item.createdAt?.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) ?? '';
  const aboutSomeoneElse = subject != null && subject.uid !== uid;
  const needsFollowUp = item.type === 'missed_checkin' && aboutSomeoneElse && !item.handled;
  const isSos = item.type === 'sos' && aboutSomeoneElse;
  const firstName = subject?.displayName.split(' ')[0];

  async function checkedOn() {
    if (!subject) return;
    setBusy(true);
    try {
      await markNotificationHandled(uid, item.id);
      await markCheckedOn(circle.id, me, subject);
    } catch (e) {
      Alert.alert('Could not update', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      onPress={() => item.url && router.push(item.url as never)}
      accessibilityRole={item.url ? 'button' : undefined}
      accessibilityLabel={`${item.read ? '' : 'New. '}${item.title}. ${item.body}. ${time}`}
      style={{
        backgroundColor: item.read ? colors.surface : colors.primarySoft,
        borderRadius: radius.md,
        padding: space.md,
        marginBottom: space.sm,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={look.icon} size={20} color={look.color} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            <Text style={[styles.body, { fontWeight: '700', flexShrink: 1 }]}>{item.title}</Text>
            {look.plan && <PlanBadge plan={look.plan} />}
          </Row>
          {item.body ? <Text style={[styles.body, { fontSize: font.small + 1 }]}>{item.body}</Text> : null}
          <Text style={styles.hint}>{time}</Text>
          {(needsFollowUp || isSos) && subject && (
            <Row style={{ gap: space.sm, marginTop: space.xs, flexWrap: 'wrap' }}>
              <CallButton member={subject} label={`Call ${firstName}`} />
              {needsFollowUp && (
                <Pressable
                  onPress={checkedOn}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`I checked on ${subject.displayName}`}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: space.md,
                    borderRadius: radius.round,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    justifyContent: 'center',
                    opacity: busy ? 0.6 : 1,
                  }}
                >
                  <Text style={{ fontWeight: '700', fontSize: font.small, color: colors.text }}>I checked on {firstName}</Text>
                </Pressable>
              )}
            </Row>
          )}
          {item.type === 'missed_checkin' && item.handled && (
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>
              ✓ You checked on {firstName ?? 'them'}
            </Text>
          )}
        </View>
      </Row>
    </Pressable>
  );
}
