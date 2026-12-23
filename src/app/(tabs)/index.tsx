import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Card, ErrorText, Row, Screen, styles } from '../../components/ui';
import { MemberStatusRow } from '../../components/family';
import { AlertsCard, ComingUpCard, FeatureGrid, LatestUpdatesCard, OnTheWayCard } from '../../components/dashboard';
import { HeaderActions } from '../../components/HeaderBell';
import { AlertsStatus, UpdateBanner } from '../../components/appHealth';
import { useCircle } from '../../context/SessionContext';
import { checkIn, setRoutineDone } from '../../lib/api';
import { db } from '../../lib/firebase';
import { formatTime, localDate, relativeTime } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { checkInStatus } from '../../lib/status';
import { colors, font, radius, space } from '../../lib/theme';
import type { Routine, SosAlert } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { t } from '../../lib/i18n';

const MARK = require('../../../assets/images/kumustacheck-mark.png');
/** kumustacheck-mark.png is 322×388. */
const MARK_ASPECT = 322 / 388;

/** Re-renders every minute so "Pending"/"Missed" stay current. */
function useMinuteTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? t("Good morning") : h < 18 ? t("Good afternoon") : t("Good evening");
}

export default function Home() {
  useMinuteTick();
  const { circle, members, me } = useCircle();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sos = useLiveQuery<SosAlert>(
    query(collection(db, 'circles', circle.id, 'sos'), orderBy('createdAt', 'desc'), limit(5)),
    `sos:${circle.id}`,
  );
  const routines = useLiveQuery<Routine>(
    query(collection(db, 'circles', circle.id, 'routines'), orderBy('createdAt', 'asc')),
    `routines:${circle.id}`,
  );

  const activeSos = sos.data.filter((s) => !s.resolvedAt);
  const checkedIn = checkInStatus(me) === 'ok';
  const today = localDate(new Date(), me.timezone);
  const others = members.filter((m) => m.uid !== me.uid);
  const safeCount = members.filter((m) => checkInStatus(m) === 'ok').length;
  const routinesDone = routines.data.filter((r) => r.doneDate === today).length;

  async function onCheckIn() {
    setError('');
    setBusy(true);
    try {
      await checkIn(circle.id, me, 'button');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessible accessibilityRole="header" accessibilityLabel={t("KumustaCheck")}>
          {/* White heart-with-dots mark, tinted to the brand green on the light header. */}
          <Image source={MARK} style={{ height: 30, width: 30 * MARK_ASPECT, tintColor: colors.primary }} resizeMode="contain" />
          <Text style={{ fontSize: font.large, fontWeight: '800', color: colors.primary }}>{t("KumustaCheck")}</Text>
        </View>
        <HeaderActions />
      </Row>

      <View>
        <Text style={styles.title}>
          {greeting()}, {me.nickname?.trim() || me.displayName.split(' ')[0]}
        </Text>
        <Body muted>{t("Kumusta ka today? Let your family know.")}</Body>
      </View>

      <UpdateBanner />

      {activeSos.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => router.push({ pathname: '/sos', params: { id: s.id } })}
          accessibilityRole="button"
          accessibilityLabel={s.uid === me.uid ? t("Your SOS. Tap to see details.") : t("SOS from {0}. Tap to see details.", [s.displayName])}
          style={{ backgroundColor: colors.danger, borderRadius: radius.lg, padding: space.md, gap: space.xs }}
        >
          <Row>
            <Ionicons name="warning" size={28} color={colors.white} />
            <Text style={{ color: colors.white, fontSize: font.large, fontWeight: '800', flex: 1 }}>
              {s.uid === me.uid ? t("Your SOS") : t("SOS from {0}", [s.displayName])}
            </Text>
          </Row>
          <Text style={{ color: colors.white, fontSize: font.body }}>
            {relativeTime(s.createdAt?.toDate())} {t("· Tap to see details")}
          </Text>
        </Pressable>
      ))}

      {/* Big "I'm Okay" button: one tap checks in from Home. */}
      <Pressable
        onPress={onCheckIn}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={checkedIn ? t("You're checked in today. Tap to check in again") : t("I'm Okay. Tap once to check in for today")}
        style={({ pressed }) => ({
          backgroundColor: checkedIn ? colors.primaryDark : colors.primary,
          borderRadius: radius.lg,
          paddingVertical: space.lg,
          alignItems: 'center',
          gap: 4,
          opacity: busy ? 0.7 : pressed ? 0.9 : 1,
        })}
      >
        <Row style={{ gap: space.sm }}>
          <Ionicons name={checkedIn ? 'checkmark-circle-outline' : 'heart-outline'} size={32} color={colors.white} />
          <Text style={{ color: colors.white, fontSize: font.huge, fontWeight: '800' }}>
            {checkedIn ? t("Okay na!") : t("I'm Okay")}
          </Text>
        </Row>
        <Text style={{ color: colors.white, fontSize: font.small }}>
          {checkedIn && me.lastCheckInAt
            ? t("Checked in {0}. Your family knows.", [relativeTime(me.lastCheckInAt.toDate())])
            : t("Tap once to check in for today")}
        </Text>
      </Pressable>
      <ErrorText>{error}</ErrorText>

      <Card style={{ paddingVertical: space.sm }}>
        <Pressable onPress={() => router.push('/settings/check-in-time')} accessibilityRole="button">
          <Row style={{ gap: space.sm }}>
            <Ionicons name="time-outline" size={24} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>
                {t("Next check-in:")}{' '}{checkedIn ? t("Tomorrow") : t("Today")}, {formatTime(me.checkInTime)}
              </Text>
              <Text style={styles.hint}>{t("We will remind you when it is due")}</Text>
            </View>
          </Row>
        </Pressable>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.heading}>{t("Family today")}</Text>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>
            {t("{0} of {1} safe", [safeCount, members.length])}
          </Text>
        </Row>
        <MemberStatusRow member={me} isMe today={today} />
        {others.map((m) => (
          <MemberStatusRow key={m.uid} member={m} today={today} />
        ))}
        {others.length === 0 && (
          <Pressable onPress={() => router.push('/settings/members')} accessibilityRole="button">
            <Body style={{ color: colors.primaryDark, fontWeight: '600' }}>
              {t("+ Invite a family member so you can look out for each other")}
            </Body>
          </Pressable>
        )}
      </Card>

      <AlertsCard />
      <OnTheWayCard />

      <Card>
        <Pressable onPress={() => router.push('/routines')} accessibilityRole="button" accessibilityLabel={t("Open Routine Checklist")}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row style={{ gap: space.sm }}>
              <Ionicons name="list" size={22} color={colors.primary} />
              <Text style={styles.heading}>{t("Today's routines")}</Text>
            </Row>
            <Text style={styles.hint}>
              {routines.data.length ? t("{0} of {1} done", [routinesDone, routines.data.length]) : t("Add one")}
            </Text>
          </Row>
        </Pressable>
        {routines.data.slice(0, 5).map((r) => {
          const done = r.doneDate === today;
          return (
            <Pressable
              key={r.id}
              onPress={() => setRoutineDone(circle.id, r.id, me, !done).catch(() => {})}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              accessibilityLabel={r.title}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }}
            >
              <Ionicons name={done ? 'checkbox' : 'square-outline'} size={28} color={colors.primary} />
              <Text
                style={[
                  styles.body,
                  { flex: 1 },
                  done && { textDecorationLine: 'line-through', color: colors.textMuted },
                ]}
              >
                {r.title}
                {r.assigneeName ? <Text style={styles.hint}> · {r.assigneeId === me.uid ? t('you') : r.assigneeName}</Text> : null}
              </Text>
            </Pressable>
          );
        })}
      </Card>

      <LatestUpdatesCard />
      <ComingUpCard today={today} />
      {/* Every feature (can be folded away), then emergency help, then whether alerts reach this phone. */}
      <FeatureGrid />
      <Pressable
        onPress={() => router.push('/sos')}
        accessibilityRole="button"
        accessibilityLabel={t("SOS. I need help")}
        accessibilityHint={t("Opens the One-Tap SOS screen")}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          minHeight: 60,
          paddingHorizontal: space.md,
          borderRadius: radius.lg,
          backgroundColor: colors.danger,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Ionicons name="warning" size={24} color={colors.white} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: colors.white, fontSize: font.large, fontWeight: '800', flexShrink: 1 }}>{t("SOS – I need help")}</Text>
      </Pressable>
      <AlertsStatus />
      <View style={{ height: space.md }} />
    </Screen>
  );
}
