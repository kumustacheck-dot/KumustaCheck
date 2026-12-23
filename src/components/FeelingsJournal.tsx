import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where } from '@react-native-firebase/firestore';
import { Card, MemberAvatar, Row, styles } from './ui';
import { useCircle } from '../context/SessionContext';
import { localDate } from '../lib/dates';
import { addDays, countFeelings, feelingById } from '../lib/feelings';
import { db } from '../lib/firebase';
import { nameOf } from '../lib/names';
import { colors, font, radius, space } from '../lib/theme';
import type { FeelingLog } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

type View3 = 'week' | 'month' | 'year';

const WEEKDAYS = [t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat"), t("Sun")];

/** A YYYY-MM-DD date at noon UTC, so formatting never slips a day. */
function asDate(ymd: string): Date {
  return new Date(`${ymd}T12:00:00Z`);
}

function fmt(ymd: string, options: Intl.DateTimeFormatOptions): string {
  return asDate(ymd).toLocaleDateString([], { ...options, timeZone: 'UTC' });
}

/** Monday of the week containing `ymd`. */
function weekStart(ymd: string): string {
  const day = asDate(ymd).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((day + 6) % 7));
}

function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/**
 * Feelings journal: one person's feelings by week, month (a calendar) or
 * year, with their notes. Anyone in the family can look at anyone's journal.
 */
export function FeelingsJournal() {
  const { circle, me, members } = useCircle();
  const today = localDate();
  const [personUid, setPersonUid] = useState(me.uid);
  const [view, setView] = useState<View3>('month');
  const [anchor, setAnchor] = useState(today);
  const [selected, setSelected] = useState<string | null>(null);

  const people = [me, ...members.filter((m) => m.uid !== me.uid)];
  const person = people.find((m) => m.uid === personUid) ?? me;
  const isMe = person.uid === me.uid;

  // One person's whole journal (one document per day they shared): no extra index needed.
  const logs = useLiveQuery<FeelingLog>(
    query(collection(db, 'circles', circle.id, 'feelings'), where('uid', '==', person.uid)),
    `journal:${circle.id}:${person.uid}`,
  );
  const byDate = new Map(logs.data.map((l) => [l.date, l]));

  // The dates shown, the title and how far the arrows move.
  let title: string;
  let range: string[];
  let canGoNext: boolean;
  let move: (by: number) => void;
  if (view === 'week') {
    const start = weekStart(anchor);
    range = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    title = `${fmt(range[0], { month: 'short', day: 'numeric' })} – ${fmt(range[6], { month: 'short', day: 'numeric', year: 'numeric' })}`;
    canGoNext = range[6] < today;
    move = (by) => setAnchor(addDays(start, by * 7));
  } else if (view === 'month') {
    const month = anchor.slice(0, 7);
    range = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
    title = fmt(`${month}-01`, { month: 'long', year: 'numeric' });
    canGoNext = month < today.slice(0, 7);
    move = (by) => setAnchor(`${shiftMonth(month, by)}-01`);
  } else {
    const year = anchor.slice(0, 4);
    range = [`${year}-01-01`, `${year}-12-31`];
    title = year;
    canGoNext = year < today.slice(0, 4);
    move = (by) => setAnchor(`${Number(year) + by}-01-01`);
  }

  const inRange = logs.data.filter((l) =>
    view === 'year' ? l.date.startsWith(anchor.slice(0, 4)) : l.date >= range[0] && l.date <= range[range.length - 1],
  );
  const counts = countFeelings(inRange.map((l) => l.feeling));

  function changeView(v: View3) {
    setView(v);
    setSelected(null);
  }

  return (
    <Card style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Text style={styles.heading}>{t("Feelings journal")}</Text>
        <Text style={styles.hint}>{isMe
            ? t("See how you felt each day. Tap a day to read the note.")
            : t("See how {0} felt each day. Tap a day to read the note.", [nameOf(person)])}</Text>
      </View>

      {/* Whose journal */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {people.map((m) => {
          const sel = m.uid === person.uid;
          const name = m.uid === me.uid ? t("You") : nameOf(m);
          return (
            <Pressable
              key={m.uid}
              onPress={() => {
                setPersonUid(m.uid);
                setSelected(null);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={t("{0}'s journal", [name])}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.xs,
                minHeight: 48,
                paddingLeft: 4,
                paddingRight: space.md,
                borderRadius: radius.round,
                borderWidth: 1.5,
                borderColor: sel ? colors.primary : colors.border,
                backgroundColor: sel ? colors.primarySoft : colors.surface,
              }}
            >
              <MemberAvatar member={{ uid: m.uid, displayName: nameOf(m) }} size={36} />
              <Text style={{ fontSize: font.body, fontWeight: '700', color: sel ? colors.primaryDark : colors.text }}>{name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Week / Month / Year */}
      <Row style={{ gap: 0, backgroundColor: colors.primarySoft, borderRadius: radius.round, padding: 4 }}>
        {(['week', 'month', 'year'] as View3[]).map((v) => {
          const sel = v === view;
          return (
            <Pressable
              key={v}
              onPress={() => changeView(v)}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.round,
                backgroundColor: sel ? colors.primary : 'transparent',
              }}
            >
              <Text style={{ fontSize: font.body, fontWeight: '700', color: sel ? colors.white : colors.primaryDark }}>
                {v === 'week' ? t("Week") : v === 'month' ? t("Month") : t("Year")}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      {/* Period and arrows */}
      <Row style={{ justifyContent: 'space-between' }}>
        <ArrowButton icon="chevron-back" label={t("Earlier")} onPress={() => move(-1)} />
        <Text style={[styles.body, { fontWeight: '800', flex: 1, textAlign: 'center' }]}>{title}</Text>
        <ArrowButton icon="chevron-forward" label={t("Later dates")} onPress={() => move(1)} disabled={!canGoNext} />
      </Row>

      {view === 'week' && (
        <View style={{ gap: space.sm }}>
          {range.map((d) => (
            <WeekRow key={d} date={d} log={byDate.get(d)} isToday={d === today} future={d > today} />
          ))}
        </View>
      )}

      {view === 'month' && (
        <MonthCalendar
          month={anchor.slice(0, 7)}
          byDate={byDate}
          today={today}
          selected={selected}
          onSelect={(d) => setSelected(d === selected ? null : d)}
        />
      )}

      {view === 'month' && selected && <DayDetail date={selected} log={byDate.get(selected)} />}

      {view === 'year' && (
        <YearGrid
          year={anchor.slice(0, 4)}
          logs={inRange}
          today={today}
          onOpenMonth={(month) => {
            setAnchor(`${month}-01`);
            changeView('month');
          }}
        />
      )}

      <Summary counts={counts} total={inRange.length} period={view} loading={logs.loading} />
    </Card>
  );
}

function ArrowButton({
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

function timeOf(log: FeelingLog): string {
  return log.at ? log.at.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

/** One roomy row per day of the week. */
function WeekRow({ date, log, isToday, future }: { date: string; log?: FeelingLog; isToday: boolean; future: boolean }) {
  const f = feelingById(log?.feeling);
  return (
    <Row
      style={{
        gap: space.md,
        padding: space.sm,
        borderRadius: radius.md,
        backgroundColor: f ? f.bg : colors.background,
        borderWidth: isToday ? 2 : 0,
        borderColor: colors.primary,
        alignItems: 'flex-start',
      }}
      accessible
      accessibilityLabel={`${fmt(date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${f ? f.label : t("nothing shared")}${log?.note ? t(". Note: {0}", [log.note]) : ''}`}
    >
      <View style={{ width: 52, alignItems: 'center' }}>
        <Text style={{ fontSize: font.small, fontWeight: '700', color: colors.textMuted }}>{fmt(date, { weekday: 'short' })}</Text>
        <Text style={{ fontSize: font.large, fontWeight: '800', color: colors.text }}>{Number(date.slice(8))}</Text>
      </View>
      <Text style={{ fontSize: fs(34), lineHeight: fs(42) }}>{f ? f.emoji : ' '}</Text>
      <View style={{ flex: 1, justifyContent: 'center', minHeight: 42 }}>
        {f ? (
          <>
            <Text style={[styles.body, { fontWeight: '700' }]}>
              {f.label} <Text style={{ fontWeight: '400', color: colors.textMuted }}>· {f.tagalog}</Text>
            </Text>
            {log?.note ? <Text style={styles.body}>“{log.note}”</Text> : null}
          </>
        ) : (
          <Text style={styles.hint}>{future ? '' : t("Nothing shared")}</Text>
        )}
      </View>
    </Row>
  );
}

/** A month as a calendar, an emoji on each day a feeling was shared. */
function MonthCalendar({
  month,
  byDate,
  today,
  selected,
  onSelect,
}: {
  month: string;
  byDate: Map<string, FeelingLog>;
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const days = daysInMonth(month);
  const lead = (asDate(`${month}-01`).getUTCDay() + 6) % 7; // blanks before day 1 (weeks start Monday)
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  return (
    <View style={{ gap: 6 }}>
      <Row style={{ gap: 6 }}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={[styles.hint, { flex: 1, textAlign: 'center', fontWeight: '700' }]}>
            {d.slice(0, 1)}
          </Text>
        ))}
      </Row>
      {weeks.map((week, wi) => (
        <Row key={wi} style={{ gap: 6 }}>
          {week.map((d, di) => {
            if (!d) return <View key={di} style={{ flex: 1 }} />;
            const log = byDate.get(d);
            const f = feelingById(log?.feeling);
            const isSel = d === selected;
            const future = d > today;
            return (
              <Pressable
                key={d}
                onPress={() => onSelect(d)}
                disabled={future}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={`${fmt(d, { month: 'long', day: 'numeric' })}: ${f ? f.label : t("nothing shared")}`}
                style={{
                  flex: 1,
                  height: 58,
                  borderRadius: radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: f ? f.bg : colors.background,
                  borderWidth: isSel || d === today ? 2 : 0,
                  borderColor: isSel ? colors.primaryDark : colors.primary,
                  opacity: future ? 0.4 : 1,
                }}
              >
                <Text style={{ fontSize: fs(12), fontWeight: '700', color: colors.textMuted }}>{Number(d.slice(8))}</Text>
                <Text style={{ fontSize: fs(22), lineHeight: fs(28) }}>{f ? f.emoji : ''}</Text>
                {log?.note ? (
                  <View style={{ position: 'absolute', top: 5, right: 5, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary }} />
                ) : null}
              </Pressable>
            );
          })}
        </Row>
      ))}
      <Text style={styles.hint}>{t("A small green dot means there's a note.")}</Text>
    </View>
  );
}

function DayDetail({ date, log }: { date: string; log?: FeelingLog }) {
  const f = feelingById(log?.feeling);
  return (
    <View
      style={{ padding: space.md, borderRadius: radius.md, backgroundColor: f ? f.bg : colors.background, gap: space.xs }}
      accessible
    >
      <Text style={[styles.hint, { fontWeight: '700' }]}>{fmt(date, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      {f && log ? (
        <>
          <Row style={{ gap: space.sm }}>
            <Text style={{ fontSize: fs(36) }}>{f.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '800' }]}>
                {f.label} · {f.tagalog}
              </Text>
              {timeOf(log) ? <Text style={styles.hint}>{t("Shared at")}{' '}{timeOf(log)}</Text> : null}
            </View>
          </Row>
          <Text style={styles.body}>{log.note ? `“${log.note}”` : t("No note for this day.")}</Text>
        </>
      ) : (
        <Text style={styles.body}>{t("Nothing shared this day.")}</Text>
      )}
    </View>
  );
}

/** Twelve month cards: each month's most common feeling. */
function YearGrid({
  year,
  logs,
  today,
  onOpenMonth,
}: {
  year: string;
  logs: FeelingLog[];
  today: string;
  onOpenMonth: (month: string) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {Array.from({ length: 12 }, (_, i) => {
        const month = `${year}-${String(i + 1).padStart(2, '0')}`;
        const monthLogs = logs.filter((l) => l.date.startsWith(month));
        const top = countFeelings(monthLogs.map((l) => l.feeling))[0];
        const future = month > today.slice(0, 7);
        return (
          <Pressable
            key={month}
            onPress={() => onOpenMonth(month)}
            disabled={future}
            accessibilityRole="button"
            accessibilityLabel={`${fmt(`${month}-01`, { month: 'long' })}: ${top ? t("mostly {0}, {1} days shared", [top.feeling.label, monthLogs.length]) : t("nothing shared")}`}
            style={{
              flexBasis: '30%',
              flexGrow: 1,
              minHeight: 104,
              padding: space.sm,
              borderRadius: radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              backgroundColor: top ? top.feeling.bg : colors.background,
              borderWidth: month === today.slice(0, 7) ? 2 : 0,
              borderColor: colors.primary,
              opacity: future ? 0.4 : 1,
            }}
          >
            <Text style={{ fontSize: font.small, fontWeight: '800', color: colors.text }}>{fmt(`${month}-01`, { month: 'short' })}</Text>
            <Text style={{ fontSize: fs(30), lineHeight: fs(38) }}>{top ? top.feeling.emoji : '·'}</Text>
            <Text style={{ fontSize: fs(13), color: colors.textMuted }}>
              {monthLogs.length ? t("{0} day{1}", [monthLogs.length, monthLogs.length === 1 ? '' : 's']) : ' '}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const NONE_SHARED = {
  week: 'No feelings shared this week.',
  month: 'No feelings shared this month.',
  year: 'No feelings shared this year.',
} as const;
const MOST_OFTEN = { week: 'Most often this week:', month: 'Most often this month:', year: 'Most often this year:' } as const;

function Summary({
  counts,
  total,
  period,
  loading,
}: {
  counts: ReturnType<typeof countFeelings>;
  total: number;
  period: View3;
  loading: boolean;
}) {
  if (loading) return null;
  if (!total) return <Text style={styles.hint}>{t(NONE_SHARED[period])}</Text>;
  const top = counts[0];
  return (
    <View style={{ gap: space.sm }}>
      <Text style={styles.body}>
        {t(MOST_OFTEN[period])}{' '}
        <Text style={{ fontWeight: '800' }}>
          {top.feeling.emoji} {top.feeling.label}
        </Text>{' '}
        {t("({0} of {1} days)", [top.count, total])}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {counts.map(({ feeling, count }) => (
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
    </View>
  );
}
