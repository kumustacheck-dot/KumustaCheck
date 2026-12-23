import { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Timestamp, collection, query, where } from '@react-native-firebase/firestore';
import { Body, Card, Loading, Row, Screen, styles } from '../components/ui';
import { MemberAvatar } from '../components/family';
import { LockedFeature, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { db } from '../lib/firebase';
import { type DayResult, computePulse, lastSevenDates } from '../lib/pulse';
import { colors, font, radius, space } from '../lib/theme';
import type { CheckIn, Post, RoutineLog, Trip } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

const DAY_STYLE: Record<DayResult, { color: string; label: string }> = {
  ontime: { color: colors.primary, label: t("On time") },
  late: { color: colors.warning, label: t("Late") },
  missed: { color: colors.danger, label: t("Missed") },
  pending: { color: colors.border, label: t("Not yet") },
  none: { color: 'transparent', label: t("Not in circle yet") },
};

function weekday(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'narrow' });
}

export default function FamilyPulse() {
  const { circle, members } = useCircle();
  const { can } = useFeatureGate();
  const enabled = can('familyPulse');
  const [now] = useState(() => Date.now());
  const [since] = useState(() => lastSevenDates(now)[0]);
  const sinceTs = Timestamp.fromMillis(now - 7 * 24 * 60 * 60 * 1000);
  const base = `pulse:${circle.id}:${enabled}:${since}`;

  const checkins = useLiveQuery<CheckIn>(
    enabled ? query(collection(db, 'circles', circle.id, 'checkins'), where('date', '>=', since)) : null,
    `${base}:checkins`,
  );
  const posts = useLiveQuery<Post>(
    enabled ? query(collection(db, 'circles', circle.id, 'posts'), where('createdAt', '>=', sinceTs)) : null,
    `${base}:posts`,
  );
  const logs = useLiveQuery<RoutineLog>(
    enabled ? query(collection(db, 'circles', circle.id, 'routineLogs'), where('date', '>=', since)) : null,
    `${base}:logs`,
  );
  const trips = useLiveQuery<Trip>(
    enabled ? query(collection(db, 'circles', circle.id, 'trips'), where('startedAt', '>=', sinceTs)) : null,
    `${base}:trips`,
  );

  if (!enabled) {
    return (
      <Screen>
        <LockedFeature
          feature="familyPulse"
          title={t("Family Pulse")}
          description={t("A weekly summary of your family's check-ins, routines, Moments and safe arrivals.")}
        />
      </Screen>
    );
  }
  if (checkins.loading || posts.loading || logs.loading || trips.loading) return <Loading />;

  const pulse = computePulse(members, checkins.data, posts.data, logs.data, trips.data, now);

  return (
    <Screen>
      <Body muted>{t("Last 7 days")}</Body>
      <Row style={{ gap: space.sm }}>
        <Stat icon="checkmark-circle" color={colors.primary} value={pulse.onTime} label={t("On time")} />
        <Stat icon="time" color={colors.warning} value={pulse.late} label={t("Late")} />
        <Stat icon="alert-circle" color={colors.danger} value={pulse.missed} label={t("Missed")} />
      </Row>
      <Row style={{ gap: space.sm }}>
        <Stat icon="images" color={colors.primary} value={pulse.moments} label={t("Moments")} />
        <Stat icon="list" color={colors.primary} value={pulse.routinesDone} label={t("Routines")} />
        <Stat icon="location" color={colors.primary} value={pulse.arrivals} label={t("Arrivals")} />
      </Row>

      <Card>
        <Text style={styles.heading}>{t("Check-ins this week")}</Text>
        <Row style={{ paddingLeft: 48 + space.sm }}>
          {pulse.dates.map((d) => (
            <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: font.small, color: colors.textMuted }}>
              {weekday(d)}
            </Text>
          ))}
        </Row>
        {pulse.members.map((p) => (
          <Row key={p.member.uid} style={{ gap: space.sm }}>
            <MemberAvatar member={p.member} size={40} />
            <View
              style={{ flex: 1, flexDirection: 'row', gap: 4 }}
              accessible
              accessibilityLabel={t("{0}: {1} on time, {2} late, {3} missed", [p.member.displayName, p.onTime, p.late, p.missed])}
            >
              {p.days.map((d, i) => (
                <View
                  key={pulse.dates[i]}
                  style={{
                    flex: 1,
                    height: 28,
                    borderRadius: 6,
                    backgroundColor: DAY_STYLE[d].color,
                    borderWidth: d === 'none' ? 1 : 0,
                    borderStyle: 'dashed',
                    borderColor: colors.border,
                  }}
                />
              ))}
            </View>
          </Row>
        ))}
        <Row style={{ flexWrap: 'wrap', gap: space.md, marginTop: space.xs }}>
          {(['ontime', 'late', 'missed', 'pending'] as DayResult[]).map((d) => (
            <Row key={d} style={{ gap: 6 }}>
              <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: DAY_STYLE[d].color }} />
              <Text style={styles.hint}>{DAY_STYLE[d].label}</Text>
            </Row>
          ))}
        </Row>
      </Card>

      <Card>
        <Text style={styles.heading}>{t("Highlights")}</Text>
        {pulse.highlights.length === 0 ? (
          <Body muted>{t("Highlights appear as your family checks in, shares Moments and finishes routines.")}</Body>
        ) : (
          pulse.highlights.map((h) => (
            <Row key={h} style={{ gap: space.sm, alignItems: 'flex-start' }}>
              <Ionicons name="sparkles" size={18} color={colors.primary} style={{ marginTop: 3 }} />
              <Text style={[styles.body, { flex: 1 }]}>{h}</Text>
            </Row>
          ))
        )}
      </Card>
      <Body muted>{t("A summary is also sent to everyone every Sunday evening.")}</Body>
    </Screen>
  );
}

function Stat({ icon, color, value, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; color: string; value: number; label: string }) {
  return (
    <View
      style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border }}
      accessible
      accessibilityLabel={`${value} ${label}`}
    >
      <Ionicons name={icon} size={22} color={color} />
      <Text style={{ fontSize: fs(26), fontWeight: '800', color: colors.text }}>{value}</Text>
      <Text style={styles.hint}>{label}</Text>
    </View>
  );
}
