import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Timestamp, collection, query, where } from '@react-native-firebase/firestore';
import { Body, Button, Card, Loading, MemberAvatar, Row, Screen, styles, type IconName } from '../components/ui';
import { LockedFeature, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { nameOf } from '../lib/names';
import { shareFamilyReportPdf, shareMemberReportPdf } from '../lib/reportPdf';
import { computeReport, formatMinutes, monthLabel, recentMonths, type FamilyReport, type MemberReport } from '../lib/reports';
import { colors, font, radius, space } from '../lib/theme';
import type { CheckIn, FeelingLog, Post, RoutineLog, SosAlert, Trip } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`);
const MONTHS_BACK = 12;

function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  return { start: Timestamp.fromDate(new Date(y, m - 1, 1)), end: Timestamp.fromDate(new Date(y, m, 1)) };
}

/**
 * Activity reports (Family Premium): pick a month, then Everyone or one
 * person, and download that report as a PDF.
 */
export default function Reports() {
  const { circle, me, members } = useCircle();
  const { can } = useFeatureGate();
  const enabled = can('activityReports');
  const [now] = useState(() => Date.now());
  const [months] = useState(() => recentMonths(now, MONTHS_BACK));
  const [monthIndex, setMonthIndex] = useState(0);
  const month = months[monthIndex];
  const [who, setWho] = useState<'all' | string>('all');
  const [exporting, setExporting] = useState(false);
  const { start, end } = monthRange(month);
  const key = `report:${circle.id}:${enabled}:${month}`;
  const col = (name: string) => collection(db, 'circles', circle.id, name);
  const byDate = (name: string) => query(col(name), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`));

  const checkins = useLiveQuery<CheckIn>(enabled ? byDate('checkins') : null, `${key}:checkins`);
  const logs = useLiveQuery<RoutineLog>(enabled ? byDate('routineLogs') : null, `${key}:logs`);
  const feelings = useLiveQuery<FeelingLog>(enabled ? byDate('feelings') : null, `${key}:feelings`);
  const posts = useLiveQuery<Post>(
    enabled ? query(col('posts'), where('createdAt', '>=', start), where('createdAt', '<', end)) : null,
    `${key}:posts`,
  );
  const sos = useLiveQuery<SosAlert>(
    enabled ? query(col('sos'), where('createdAt', '>=', start), where('createdAt', '<', end)) : null,
    `${key}:sos`,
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
          title={t("Activity reports")}
          description={t("A monthly report for each member and for the whole family, ready to download as a PDF.")}
        />
      </Screen>
    );
  }

  const loading = checkins.loading || posts.loading || sos.loading || logs.loading || trips.loading || feelings.loading;
  const report = loading
    ? null
    : computeReport(month, members, checkins.data, posts.data, sos.data, logs.data, trips.data, feelings.data, now);
  const smsCount = circle.smsCounts?.[month] ?? 0;
  // Me first, then the rest of the family.
  const people = [me, ...members.filter((m) => m.uid !== me.uid)];
  const selected = report && who !== 'all' ? report.members.find((r) => r.member.uid === who) ?? null : null;

  async function download() {
    if (!report) return;
    setExporting(true);
    try {
      if (selected) await shareMemberReportPdf(report, selected, circle.name);
      else await shareFamilyReportPdf(report, circle.name, smsCount);
    } catch (e) {
      Alert.alert(t("Could not make the PDF"), friendlyError(e));
    } finally {
      setExporting(false);
    }
  }

  const downloadLabel = selected
    ? t("Download {0} report (PDF)", [selected.member.uid === me.uid ? 'my' : `${nameOf(selected.member)}'s`])
    : t("Download family report (PDF)");

  return (
    <Screen>
      {/* Month */}
      <Row style={{ justifyContent: 'space-between' }}>
        <RoundButton
          icon="chevron-back"
          label={t("Earlier month")}
          disabled={monthIndex >= months.length - 1}
          onPress={() => setMonthIndex((i) => i + 1)}
        />
        <Text style={[styles.heading, { flex: 1, textAlign: 'center' }]}>{monthLabel(month)}</Text>
        <RoundButton icon="chevron-forward" label={t("Later month")} disabled={monthIndex === 0} onPress={() => setMonthIndex((i) => i - 1)} />
      </Row>

      {/* Whose report */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        <PersonChip label={t("Everyone")} selected={who === 'all'} onPress={() => setWho('all')} icon="people" />
        {people.map((m) => (
          <PersonChip
            key={m.uid}
            label={m.uid === me.uid ? t("Me") : nameOf(m)}
            selected={who === m.uid}
            onPress={() => setWho(m.uid)}
            avatar={{ uid: m.uid, displayName: nameOf(m) }}
          />
        ))}
      </ScrollView>

      {!report ? (
        <Loading />
      ) : selected ? (
        <MemberView r={selected} />
      ) : (
        <FamilyView report={report} smsCount={smsCount} onOpen={setWho} />
      )}

      {report && (
        <>
          <Button title={exporting ? t("Making the PDF…") : downloadLabel} icon="download-outline" onPress={download} loading={exporting} />
          <Body muted>
            {selected
              ? t("Save it to your phone or Google Drive, or send it in a chat.")
              : t("The family report has a summary page, then a page for each member.")}{' '}
            {t("\"Late\" means more than an hour after the member's check-in time.")}
          </Body>
        </>
      )}
    </Screen>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.primarySoft,
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Ionicons name={icon} size={24} color={colors.primaryDark} />
    </Pressable>
  );
}

function PersonChip({
  label,
  selected,
  onPress,
  avatar,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  avatar?: { uid: string; displayName: string };
  icon?: IconName;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={t("{0}'s report", [label])}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        minHeight: 48,
        paddingLeft: 4,
        paddingRight: space.md,
        borderRadius: radius.round,
        borderWidth: 1.5,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
      }}
    >
      {avatar ? (
        <MemberAvatar member={avatar} size={36} />
      ) : (
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon ?? 'people'} size={20} color={colors.white} />
        </View>
      )}
      <Text style={{ fontSize: font.body, fontWeight: '700', color: selected ? colors.primaryDark : colors.text }}>{label}</Text>
    </Pressable>
  );
}

function RateBar({ rate, label }: { rate: number | null; label: string }) {
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.primarySoft, overflow: 'hidden' }} accessible accessibilityLabel={label}>
      <View style={{ width: `${Math.round((rate ?? 0) * 100)}%`, height: '100%', borderRadius: 5, backgroundColor: colors.primary }} />
    </View>
  );
}

function FamilyView({ report, smsCount, onOpen }: { report: FamilyReport; smsCount: number; onOpen: (uid: string) => void }) {
  return (
    <>
      <Card style={{ alignItems: 'center', gap: 2 }}>
        <Text style={styles.hint}>{t("Family check-in rate")}</Text>
        <Text style={{ fontSize: fs(44), fontWeight: '800', color: colors.text }}>{pct(report.rate)}</Text>
        <Text style={styles.hint}>
          {report.checkIns} {t("check-ins ·")}{' '}{report.missed} missed
        </Text>
      </Card>

      <Row style={{ gap: space.sm }}>
        <Stat icon="warning-outline" value={report.sos} label="SOS" />
        <Stat icon="flag-outline" value={report.arrivals} label={t("Arrivals")} />
        <Stat icon="chatbubble-ellipses-outline" value={smsCount} label="SMS" />
      </Row>
      <Row style={{ gap: space.sm }}>
        <Stat icon="images-outline" value={report.moments} label={t("Moments")} />
        <Stat icon="newspaper-outline" value={report.updates} label={t("Updates")} />
        <Stat icon="list-outline" value={report.routines} label={t("Routines")} />
      </Row>

      <Card>
        <Text style={styles.heading}>{t("Check-ins by week")}</Text>
        <WeekBars weeks={report.weeks} />
      </Card>

      <Card style={{ paddingVertical: space.xs }}>
        <Text style={[styles.heading, { paddingTop: space.sm }]}>{t("Each member")}</Text>
        {report.members.map((r, i) => {
          const top = r.feelings[0];
          return (
            <Pressable
              key={r.member.uid}
              onPress={() => onOpen(r.member.uid)}
              accessibilityRole="button"
              accessibilityLabel={t("{0}: {1} checked in. Open their report", [nameOf(r.member), pct(r.rate)])}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                paddingVertical: space.md,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <MemberAvatar member={{ uid: r.member.uid, displayName: nameOf(r.member) }} size={40} />
              <View style={{ flex: 1, gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={[styles.body, { fontWeight: '700', flex: 1 }]} numberOfLines={1}>
                    {nameOf(r.member)} {top ? top.feeling.emoji : ''}
                  </Text>
                  <Text style={[styles.body, { fontWeight: '800' }]}>{pct(r.rate)}</Text>
                </Row>
                <RateBar rate={r.rate} label={t("{0} checked in", [pct(r.rate)])} />
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.textMuted} />
            </Pressable>
          );
        })}
      </Card>
    </>
  );
}

function MemberView({ r }: { r: MemberReport }) {
  const name = nameOf(r.member);
  const top = r.feelings[0];
  const rows: { icon: IconName; label: string; value: string }[] = [
    { icon: 'time-outline', label: t("Usual check-in time"), value: r.averageMinutes !== null ? formatMinutes(r.averageMinutes) : '—' },
    { icon: 'flame-outline', label: t("Best streak"), value: `${r.longestStreak} day${r.longestStreak === 1 ? '' : 's'}` },
    { icon: 'mic-outline', label: t("Checked in by voice"), value: String(r.voice) },
    { icon: 'warning-outline', label: t("SOS alerts sent"), value: String(r.sos) },
    { icon: 'images-outline', label: t("Moments shared"), value: String(r.moments) },
    { icon: 'list-outline', label: t("Routines done"), value: String(r.routines) },
    { icon: 'flag-outline', label: t("Safe arrivals"), value: String(r.arrivals) },
  ];
  return (
    <>
      <Card style={{ alignItems: 'center', gap: space.xs }}>
        <MemberAvatar member={{ uid: r.member.uid, displayName: name }} size={56} />
        <Text style={styles.heading}>{name}</Text>
        <Text style={{ fontSize: fs(44), fontWeight: '800', color: colors.text }}>{pct(r.rate)}</Text>
        <Text style={styles.hint}>
          {t("checked in on")}{' '}{r.onTime + r.late} of {r.expected} day{r.expected === 1 ? '' : 's'}
        </Text>
      </Card>

      <Row style={{ gap: space.sm }}>
        <Stat icon="checkmark-circle-outline" value={r.onTime} label={t("On time")} />
        <Stat icon="time-outline" value={r.late} label={t("Late")} />
        <Stat icon="alert-circle-outline" value={r.missed} label={t("Missed")} />
      </Row>

      <Card style={{ paddingVertical: space.xs }}>
        {rows.map((row, i) => (
          <Row
            key={row.label}
            style={{ paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}
            accessible
            accessibilityLabel={`${row.label}: ${row.value}`}
          >
            <Ionicons name={row.icon} size={22} color={colors.primary} />
            <Text style={[styles.body, { flex: 1 }]}>{row.label}</Text>
            <Text style={[styles.body, { fontWeight: '800' }]}>{row.value}</Text>
          </Row>
        ))}
      </Card>

      <Card>
        <Text style={styles.heading}>{t("Feelings this month")}</Text>
        {top ? (
          <>
            <Text style={styles.body}>
              {t("Most often:")}{' '}
              <Text style={{ fontWeight: '800' }}>
                {top.feeling.emoji} {top.feeling.label}
              </Text>{' '}
              ({top.count} of {r.journal.length} day{r.journal.length === 1 ? '' : 's'})
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {r.feelings.map(({ feeling, count }) => (
                <View
                  key={feeling.id}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, minHeight: 36, borderRadius: radius.round, backgroundColor: feeling.bg }}
                  accessible
                  accessibilityLabel={t("{0}: {1} days", [feeling.label, count])}
                >
                  <Text style={{ fontSize: fs(18) }}>{feeling.emoji}</Text>
                  <Text style={{ fontSize: font.small, fontWeight: '700', color: colors.text }}>× {count}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.hint}>{t("See each day and the notes in the Feelings tab's journal. The PDF includes them too.")}</Text>
          </>
        ) : (
          <Text style={styles.hint}>{t("No feelings shared this month.")}</Text>
        )}
      </Card>
    </>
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
      <Text style={{ fontSize: fs(24), fontWeight: '800', color: colors.text }}>{value}</Text>
      <Text style={styles.hint}>{label}</Text>
    </View>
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
            accessibilityLabel={t("Days {0}: {1}", [w.label, w.rate === null ? 'no check-ins expected' : `${pct(w.rate)}, ${w.checkedIn} of ${w.expected}`])}
          >
            <Text style={{ fontSize: fs(13), color: colors.textMuted, marginBottom: 4 }}>{pct(w.rate)}</Text>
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
          <Text key={w.label} style={{ flex: 1, textAlign: 'center', fontSize: fs(13), color: colors.textMuted }}>
            {w.label}
          </Text>
        ))}
      </Row>
    </View>
  );
}
