import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Timestamp, collection, query, where } from '@react-native-firebase/firestore';
import { Body, Button, Card, Loading, Row, Screen, styles, type IconName } from '../components/ui';
import { MemberAvatar } from '../components/family';
import { LockedFeature, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { db } from '../lib/firebase';
import { computeReport, formatMinutes, monthLabel, recentMonths, reportText } from '../lib/reports';
import { colors, font, radius, space } from '../lib/theme';
import type { CheckIn, Post, RoutineLog, SosAlert, Trip } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';

const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`);

function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  return { start: Timestamp.fromDate(new Date(y, m - 1, 1)), end: Timestamp.fromDate(new Date(y, m, 1)) };
}

/** Advanced family activity reports (Family Premium). */
export default function Reports() {
  const { circle, members } = useCircle();
  const { can } = useFeatureGate();
  const enabled = can('activityReports');
  const [now] = useState(() => Date.now());
  const [months] = useState(() => recentMonths(now, 3));
  const [month, setMonth] = useState(months[0]);
  const { start, end } = monthRange(month);
  const key = `report:${circle.id}:${enabled}:${month}`;
  const col = (name: string) => collection(db, 'circles', circle.id, name);

  const checkins = useLiveQuery<CheckIn>(
    enabled ? query(col('checkins'), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`)) : null,
    `${key}:checkins`,
  );
  const posts = useLiveQuery<Post>(
    enabled ? query(col('posts'), where('createdAt', '>=', start), where('createdAt', '<', end)) : null,
    `${key}:posts`,
  );
  const sos = useLiveQuery<SosAlert>(
    enabled ? query(col('sos'), where('createdAt', '>=', start), where('createdAt', '<', end)) : null,
    `${key}:sos`,
  );
  const logs = useLiveQuery<RoutineLog>(
    enabled ? query(col('routineLogs'), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`)) : null,
    `${key}:logs`,
  );
  const trips = useLiveQuery<Trip>(
    enabled ? query(col('trips'), where('startedAt', '>=', start), where('startedAt', '<', end)) : null,
    `${key}:trips`,
  );

  if (!enabled) {
    return (
      <Screen>
        <LockedFeature
          feature="activityReports"
          title="Activity reports"
          description="A monthly report of each member's check-ins, safety alerts and family activity, ready to share."
        />
      </Screen>
    );
  }

  const loading = checkins.loading || posts.loading || sos.loading || logs.loading || trips.loading;
  const report = loading ? null : computeReport(month, members, checkins.data, posts.data, sos.data, logs.data, trips.data, now);
  const smsCount = circle.smsCounts?.[month] ?? 0;

  return (
    <Screen>
      <Row style={{ gap: space.sm }}>
        {months.map((m) => {
          const sel = m === month;
          return (
            <Pressable
              key={m}
              onPress={() => setMonth(m)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.round,
                backgroundColor: sel ? colors.primary : colors.surface,
                borderWidth: 1,
                borderColor: sel ? colors.primary : colors.border,
              }}
            >
              <Text style={{ fontSize: font.small, fontWeight: '700', color: sel ? colors.white : colors.text }}>
                {monthLabel(m).split(' ')[0]}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      {!report ? (
        <Loading />
      ) : (
        <>
          <Card style={{ alignItems: 'center', gap: 2 }}>
            <Text style={styles.hint}>Family check-in rate · {monthLabel(month)}</Text>
            <Text style={{ fontSize: 44, fontWeight: '800', color: colors.text }}>{pct(report.rate)}</Text>
            <Text style={styles.hint}>
              {report.checkIns} check-ins · {report.missed} missed
            </Text>
          </Card>

          <Row style={{ gap: space.sm }}>
            <Stat icon="warning-outline" value={report.sos} label="SOS" />
            <Stat icon="flag-outline" value={report.arrivals} label="Arrivals" />
            <Stat icon="chatbubble-ellipses-outline" value={smsCount} label="SMS" />
          </Row>
          <Row style={{ gap: space.sm }}>
            <Stat icon="images-outline" value={report.moments} label="Moments" />
            <Stat icon="newspaper-outline" value={report.updates} label="Updates" />
            <Stat icon="list-outline" value={report.routines} label="Routines" />
          </Row>

          <Card>
            <Text style={styles.heading}>Check-ins by week</Text>
            <WeekBars weeks={report.weeks} />
          </Card>

          <Text style={styles.heading}>By member</Text>
          {report.members.map((r) => (
            <Card key={r.member.uid}>
              <Row>
                <MemberAvatar member={r.member} size={40} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={[styles.body, { fontWeight: '700' }]}>{r.member.displayName}</Text>
                    <Text style={[styles.body, { fontWeight: '800' }]}>{pct(r.rate)}</Text>
                  </Row>
                  <View
                    style={{ height: 10, borderRadius: 5, backgroundColor: colors.primarySoft, overflow: 'hidden' }}
                    accessible
                    accessibilityLabel={`${r.member.displayName} checked in on ${pct(r.rate)} of days`}
                  >
                    <View style={{ width: `${Math.round((r.rate ?? 0) * 100)}%`, height: '100%', borderRadius: 5, backgroundColor: colors.primary }} />
                  </View>
                </View>
              </Row>
              <Row style={{ gap: space.md, flexWrap: 'wrap' }}>
                <Count icon="checkmark-circle" color={colors.primary} value={r.onTime} label="on time" />
                <Count icon="time" color={colors.warning} value={r.late} label="late" />
                <Count icon="alert-circle" color={colors.danger} value={r.missed} label="missed" />
              </Row>
              <Text style={styles.hint}>
                {[
                  r.averageMinutes !== null ? `Usually checks in at ${formatMinutes(r.averageMinutes)}` : null,
                  `best streak ${r.longestStreak} day${r.longestStreak === 1 ? '' : 's'}`,
                  r.voice ? `${r.voice} by voice` : null,
                  r.sos ? `${r.sos} SOS` : null,
                  r.moments ? `${r.moments} Moments` : null,
                  r.routines ? `${r.routines} routines` : null,
                  r.arrivals ? `${r.arrivals} safe arrivals` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Card>
          ))}

          <Button
            title="Share this report"
            icon="share-outline"
            variant="secondary"
            onPress={() => Share.share({ message: reportText(report, circle.name, smsCount) })}
          />
          <Body muted>Reports cover each member from the day they joined. "Late" means more than an hour after their check-in time.</Body>
        </>
      )}
    </Screen>
  );
}

function Stat({ icon, value, label }: { icon: IconName; value: number; label: string }) {
  return (
    <View
      style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, alignItems: 'center', gap: 2, borderWidth: 1, borderColor: colors.border }}
      accessible
      accessibilityLabel={`${value} ${label}`}
    >
      <Ionicons name={icon} size={20} color={colors.primary} />
      <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{value}</Text>
      <Text style={styles.hint}>{label}</Text>
    </View>
  );
}

function Count({ icon, color, value, label }: { icon: IconName; color: string; value: number; label: string }) {
  return (
    <Row style={{ gap: 4 }}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={styles.body}>
        <Text style={{ fontWeight: '700' }}>{value}</Text> {label}
      </Text>
    </Row>
  );
}

/** Single-series column chart: weekly family check-in rate, values labelled on each bar. */
function WeekBars({ weeks }: { weeks: { label: string; rate: number | null; checkedIn: number; expected: number }[] }) {
  const HEIGHT = 120;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: HEIGHT + 22, flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {weeks.map((w) => (
          <View
            key={w.label}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 6 }}
            accessible
            accessibilityLabel={`Days ${w.label}: ${w.rate === null ? 'no check-ins expected' : `${pct(w.rate)}, ${w.checkedIn} of ${w.expected}`}`}
          >
            <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 4 }}>{pct(w.rate)}</Text>
            <View
              style={{
                width: '100%',
                maxWidth: 36,
                height: Math.max(w.rate === null ? 0 : 2, (w.rate ?? 0) * HEIGHT),
                backgroundColor: colors.primary,
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
              }}
            />
          </View>
        ))}
      </View>
      <Row style={{ gap: 2 }}>
        {weeks.map((w) => (
          <Text key={w.label} style={{ flex: 1, textAlign: 'center', fontSize: 13, color: colors.textMuted }}>
            {w.label}
          </Text>
        ))}
      </Row>
    </View>
  );
}
