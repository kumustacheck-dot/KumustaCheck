import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query, where } from '@react-native-firebase/firestore';
import { Body, Card, ErrorText, Row, Screen, styles } from '../../components/ui';
import { PlanBadge, useFeatureGate } from '../../components/plan';
import { useCircle } from '../../context/SessionContext';
import { checkIn } from '../../lib/api';
import { formatTime, localDate, parseTime } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { db } from '../../lib/firebase';
import { MISSED_GRACE_MINUTES, checkInStatus } from '../../lib/status';
import { colors, font, radius, space } from '../../lib/theme';
import type { CheckIn } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { t } from '../../lib/i18n';

export default function CheckInScreen() {
  const { circle, me } = useCircle();
  const { guard } = useFeatureGate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = checkInStatus(me);
  const done = status === 'ok';

  const recent = useLiveQuery<CheckIn>(
    query(collection(db, 'circles', circle.id, 'checkins'), where('uid', '==', me.uid), orderBy('date', 'desc'), limit(10)),
    `recent-checkins:${circle.id}:${me.uid}`,
  );

  async function onPress() {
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

  // Last 4 days: today, then the 3 days before.
  const byDate = new Map<string, CheckIn>();
  for (const c of recent.data) if (!byDate.has(c.date)) byDate.set(c.date, c);
  const { hour, minute } = parseTime(me.checkInTime);
  const dueMinutes = hour * 60 + minute + MISSED_GRACE_MINUTES;
  const rows = [0, 1, 2, 3].map((i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const date = localDate(d, me.timezone);
    const c = byDate.get(date);
    const at = c?.at?.toDate();
    const label = i === 0 ? t("Today") : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    if (at) {
      const onTime = at.getHours() * 60 + at.getMinutes() <= dueMinutes;
      return { date, label, time: at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), result: onTime ? t("On time") : t("Late"), color: onTime ? colors.primary : colors.warning };
    }
    if (i === 0 && status !== 'missed') {
      return { date, label, time: formatTime(me.checkInTime), result: status === 'late' ? t("Due now") : t("Upcoming"), color: colors.textMuted };
    }
    return { date, label, time: t("Not checked in"), result: t("Missed · family notified"), color: colors.call };
  });

  const size = 200;

  return (
    <Screen contentStyle={{ gap: space.lg }}>
      <Body muted style={{ textAlign: 'center' }}>
        {done ? t("Salamat! Your family knows you are safe today.") : t("One tap tells your family you are safe today.")}
      </Body>

      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: size + 48,
            height: size + 48,
            borderRadius: (size + 48) / 2,
            backgroundColor: colors.primaryHalo,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Pressable
            onPress={onPress}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={done ? t("Checked in. Tap to check in again") : t("I'm Okay. Tap to check in")}
            style={({ pressed }) => ({
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: done ? colors.primaryDark : colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              borderWidth: 4,
              borderColor: '#A5D6A7',
              transform: [{ scale: pressed ? 0.96 : 1 }],
              opacity: busy ? 0.7 : 1,
            })}
          >
            <Ionicons name={done ? 'checkmark' : 'heart-outline'} size={44} color={colors.white} />
            <Text style={{ color: colors.white, fontSize: font.huge, fontWeight: '800' }}>{done ? t("Okay na!") : t("I'm Okay")}</Text>
            <Text style={{ color: colors.white, fontSize: font.small }}>{done ? t("Checked in today") : t("Tap to check in")}</Text>
          </Pressable>
        </View>
      </View>
      <ErrorText>{error}</ErrorText>

      <Pressable
        onPress={() =>
          guard('voiceCheckIn', () => router.push('/voice-check-in'))
        }
        accessibilityRole="button"
        accessibilityLabel={t("Check in by voice. Family Plus feature")}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          minHeight: 56,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: colors.primary,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Ionicons name="mic-outline" size={22} color={colors.primary} />
        <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.body }}>{t("Check in by voice")}</Text>
        <PlanBadge plan="plus" />
      </Pressable>

      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.hint, { fontWeight: '700', letterSpacing: 0.5 }]}>{t("MY SCHEDULE")}</Text>
            <Text style={[styles.body, { fontWeight: '700' }]}>{t("Every day at")}{' '}{formatTime(me.checkInTime)}</Text>
            <Text style={styles.hint}>{t("If I miss it, my family circle is notified")}</Text>
          </View>
          <Pressable
            onPress={() => router.push('/settings/check-in-time')}
            accessibilityRole="button"
            accessibilityLabel={t("Change check-in time")}
            style={{ backgroundColor: colors.primarySoft, borderRadius: radius.round, paddingHorizontal: space.md, minHeight: 40, justifyContent: 'center' }}
          >
            <Text style={{ color: colors.primaryDark, fontWeight: '700', fontSize: font.small }}>{t("Change")}</Text>
          </Pressable>
        </Row>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.heading}>{t("Check-in history")}</Text>
          <Pressable onPress={() => router.push('/history')} accessibilityRole="link" hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small, textDecorationLine: 'underline' }}>{t("View all")}</Text>
          </Pressable>
        </Row>
        {rows.map((r) => (
          <Row key={r.date} style={{ justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={styles.body}>
              <Text style={{ fontWeight: '700' }}>{r.label}</Text> · {r.time}
            </Text>
            <Text style={{ color: r.color, fontWeight: '700', fontSize: font.small, flexShrink: 1, textAlign: 'right' }}>{r.result}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
