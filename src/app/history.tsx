import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query, where } from '@react-native-firebase/firestore';
import { Body, Card, EmptyState, Heading, Loading, Row, Screen, styles } from '../components/ui';
import { useCircle } from '../context/SessionContext';
import { localDate } from '../lib/dates';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { CheckIn } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { t } from '../lib/i18n';

export default function History() {
  const { circle, me, members } = useCircle();
  // Free plan: basic history (7 days). Paid plans: 30 days.
  const days = circle.plan === 'free' ? 7 : 30;
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - (days - 1));
  const since = localDate(sinceDate, me.timezone);

  const [who, setWho] = useState(me.uid);
  const checkins = useLiveQuery<CheckIn>(
    query(
      collection(db, 'circles', circle.id, 'checkins'),
      where('uid', '==', who),
      where('date', '>=', since),
      orderBy('date', 'desc'),
      limit(days * 3),
    ),
    `history:${circle.id}:${who}:${since}`,
  );

  // One row per day, newest first, marking days without a check-in.
  const byDate = new Map<string, CheckIn>();
  for (const c of checkins.data) if (!byDate.has(c.date)) byDate.set(c.date, c);
  const rows: { date: string; checkIn?: CheckIn }[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = localDate(d, me.timezone);
    rows.push({ date: key, checkIn: byDate.get(key) });
  }

  const person = members.find((m) => m.uid === who);
  const okCount = rows.filter((r) => r.checkIn).length;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {members.map((m) => {
          const selected = m.uid === who;
          return (
            <Pressable
              key={m.uid}
              onPress={() => setWho(m.uid)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={{
                paddingHorizontal: space.md,
                minHeight: 44,
                justifyContent: 'center',
                borderRadius: radius.round,
                borderWidth: 2,
                borderColor: colors.primary,
                backgroundColor: selected ? colors.primary : colors.surface,
              }}
            >
              <Text style={{ fontSize: font.body, fontWeight: '600', color: selected ? colors.white : colors.primaryDark }}>
                {m.uid === me.uid ? t("Me") : m.displayName}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {checkins.loading ? (
        <Loading />
      ) : checkins.error ? (
        <EmptyState icon="cloud-offline-outline" title={t("Couldn't load history")} body={checkins.error.message} />
      ) : (
        <Card>
          <Heading>
            {person?.uid === me.uid
              ? t("You checked in {0} of the last {1} days", [okCount, days])
              : t("{0} checked in {1} of the last {2} days", [person?.displayName ?? '', okCount, days])}
          </Heading>
          {rows.map(({ date, checkIn }) => (
            <Row key={date} style={{ paddingVertical: space.sm }}>
              <Ionicons
                name={checkIn ? 'checkmark-circle' : 'ellipse-outline'}
                size={26}
                color={checkIn ? colors.primary : colors.border}
              />
              <Text style={[styles.body, { flex: 1 }]}>{formatDay(date)}</Text>
              <Text style={styles.hint}>
                {checkIn?.at
                  ? checkIn.at.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                  : t("No check-in")}
              </Text>
            </Row>
          ))}
        </Card>
      )}
      {days === 7 && <Body muted>{t("The Free plan shows the last 7 days. Paid plans show 30 days.")}</Body>}
    </Screen>
  );
}

function formatDay(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
