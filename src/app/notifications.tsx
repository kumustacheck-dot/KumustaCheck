import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { EmptyState, Loading, Row, styles } from '../components/ui';
import { CallButton } from '../components/family';
import { NOTICE_LOOK } from '../components/noticeLook';
import { PlanBadge } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { markAllNotificationsRead, markCheckedOn, markNotificationHandled } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { AppNotification, Member } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { isTagalog, t } from '../lib/i18n';
import { tidyNotice } from '../lib/noticeText';

const LOOK = NOTICE_LOOK;

/**
 * The heading for a day's group: TODAY, YESTERDAY, then the date
 * ("MON, DEC 21"; the year is added for dates in another year).
 */
const TL_DAYS = ['Lin', 'Lun', 'Mar', 'Miy', 'Huw', 'Biy', 'Sab'];
const TL_MONTHS = ['Ene', 'Peb', 'Mar', 'Abr', 'May', 'Hun', 'Hul', 'Ago', 'Set', 'Okt', 'Nob', 'Dis'];

function dayLabel(d: Date | undefined, now: Date): string {
  if (!d) return t('Today').toUpperCase(); // just sent; the server time isn't back yet
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return t('Today').toUpperCase();
  if (d.toDateString() === yesterday.toDateString()) return t('Yesterday').toUpperCase();
  if (isTagalog) {
    // Built by hand: the phone's date formatter may not know Tagalog.
    const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '';
    return `${TL_DAYS[d.getDay()]}, ${TL_MONTHS[d.getMonth()]} ${d.getDate()}${year}`.toUpperCase();
  }
  return d
    .toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    })
    .toUpperCase();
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

  const now = new Date();
  const sections: { title: string; data: AppNotification[] }[] = [];
  for (const n of items.data) {
    const title = dayLabel(n.createdAt?.toDate(), now);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(n);
    else sections.push({ title, data: [n] });
  }

  return (
    <FlatList
      data={sections}
      keyExtractor={(s) => s.title}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: space.md, gap: space.md, flexGrow: 1 }}
      renderItem={({ item: section }) => (
        // One card per day: the day's heading, then its notifications split by thin lines.
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.border,
            overflow: 'hidden',
          }}
        >
          <Text
            accessibilityRole="header"
            style={[styles.hint, { fontWeight: '800', letterSpacing: 0.8, paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.xs }]}
          >
            {section.title}
          </Text>
          {section.data.map((n, i) => (
            <View key={n.id} style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.border }}>
              <NotificationRow item={n} uid={user.uid} subject={members.find((m) => m.uid === n.subjectUid)} />
            </View>
          ))}
        </View>
      )}
      ListEmptyComponent={
        <EmptyState
          icon="notifications-outline"
          title={t("No notifications")}
          body={t("Check-ins, missed check-ins, SOS alerts and family activity will appear here.")}
        />
      }
    />
  );
}

function NotificationRow({ item, uid, subject }: { item: AppNotification; uid: string; subject: Member | undefined }) {
  const { circle, me, members } = useCircle();
  const [busy, setBusy] = useState(false);
  const look = LOOK[item.type] ?? LOOK.circle;
  const words = tidyNotice(item, members);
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
      Alert.alert(t("Could not update"), friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      onPress={() => item.url && router.push(item.url as never)}
      accessibilityRole={item.url ? 'button' : undefined}
      accessibilityLabel={`${item.read ? '' : t("New. ")}${words.title}. ${words.body ? `${words.body} ` : ''}${time}`}
      style={({ pressed }) => ({
        // New ones are tinted until the screen marks them read.
        backgroundColor: item.read ? colors.surface : colors.primarySoft,
        paddingHorizontal: space.md,
        paddingVertical: space.md - 2,
        opacity: pressed && item.url ? 0.7 : 1,
      })}
    >
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={look.icon} size={20} color={look.color} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            <Text style={[styles.body, { fontWeight: '700', flexShrink: 1 }]}>{words.title}</Text>
            {look.plan && <PlanBadge plan={look.plan} />}
          </Row>
          {words.body ? <Text style={[styles.body, { fontSize: font.small + 1 }]}>{words.body}</Text> : null}
          <Text style={styles.hint}>{time}</Text>
          {(needsFollowUp || isSos) && subject && (
            <Row style={{ gap: space.sm, marginTop: space.xs, flexWrap: 'wrap' }}>
              <CallButton member={subject} label={t("Call {0}", [firstName])} />
              {needsFollowUp && (
                <Pressable
                  onPress={checkedOn}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={t("I checked on {0}", [subject.displayName])}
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
                  <Text style={{ fontWeight: '700', fontSize: font.small, color: colors.text }}>{t("I checked on")}{' '}{firstName}</Text>
                </Pressable>
              )}
            </Row>
          )}
          {item.type === 'missed_checkin' && item.handled && (
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>
              {firstName ? t("You checked on {0}", [firstName]) : t("You checked on them")}
            </Text>
          )}
        </View>
      </Row>
    </Pressable>
  );
}
