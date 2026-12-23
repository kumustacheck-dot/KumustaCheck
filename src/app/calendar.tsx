import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, query } from '@react-native-firebase/firestore';
import { Body, Card, Loading, Row, Screen, styles } from '../components/ui';
import { dateToYmd } from '../components/DateField';
import { LockedFeature, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { occurrencesInMonth, upcoming, type Occurrence } from '../lib/calendar';
import { formatTime } from '../lib/dates';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { CalendarEvent } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MILESTONE = { bg: '#FBE3EC', fg: '#B0417A' };
const EVENT = { bg: '#DCEBFB', fg: '#1D4ED8' };

export default function Calendar() {
  const { circle } = useCircle();
  const { can } = useFeatureGate();
  const today = dateToYmd(new Date());
  const [cursor, setCursor] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 }));
  const [selected, setSelected] = useState(today);

  const events = useLiveQuery<CalendarEvent>(
    can('familyCalendar') ? query(collection(db, 'circles', circle.id, 'events')) : null,
    `events:${circle.id}:${can('familyCalendar')}`,
  );

  if (!can('familyCalendar')) {
    return (
      <Screen>
        <LockedFeature
          feature="familyCalendar"
          title={t("Family Calendar")}
          description={t("Share family activities and get reminders for birthdays, anniversaries and other milestones.")}
        />
      </Screen>
    );
  }
  if (events.loading) return <Loading />;

  const byDay = occurrencesInMonth(events.data, cursor.year, cursor.month);
  const first = new Date(cursor.year, cursor.month - 1, 1);
  const daysInMonth = new Date(cursor.year, cursor.month, 0).getDate();
  const cells: (number | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const monthName = first.toLocaleDateString([], { month: 'long', year: 'numeric' });
  const selectedItems = byDay.get(selected) ?? [];
  const coming = upcoming(events.data, today);

  function shift(delta: number) {
    setCursor(({ year, month }) => {
      const m = month + delta;
      return m < 1 ? { year: year - 1, month: 12 } : m > 12 ? { year: year + 1, month: 1 } : { year, month: m };
    });
  }

  return (
    <Screen>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel={t("Previous month")} hitSlop={12} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <Text style={styles.heading} accessibilityRole="header">
            {monthName}
          </Text>
          <Pressable onPress={() => shift(1)} accessibilityRole="button" accessibilityLabel={t("Next month")} hitSlop={12} style={{ padding: 6 }}>
            <Ionicons name="chevron-forward" size={24} color={colors.text} />
          </Pressable>
        </Row>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((d, i) => (
            <Text key={i} style={{ flex: 1, textAlign: 'center', color: colors.textMuted, fontWeight: '700', fontSize: font.small }}>
              {d}
            </Text>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((day, i) => {
            if (!day) return <View key={i} style={{ width: `${100 / 7}%`, height: 46 }} />;
            const date = `${cursor.year}-${String(cursor.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const items = byDay.get(date) ?? [];
            const isSelected = date === selected;
            const hasMilestone = items.some((o) => o.event.kind === 'milestone');
            const bg = isSelected ? colors.primary : hasMilestone ? MILESTONE.bg : items.length ? EVENT.bg : date === today ? colors.primarySoft : 'transparent';
            return (
              <View key={i} style={{ width: `${100 / 7}%`, height: 46, alignItems: 'center', justifyContent: 'center' }}>
                <Pressable
                  onPress={() => setSelected(date)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${day}${items.length ? `, ${items.length} event${items.length > 1 ? 's' : ''}` : ''}`}
                  style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ fontSize: font.small + 1, fontWeight: isSelected || items.length ? '800' : '500', color: isSelected ? colors.white : colors.text }}>
                    {day}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </Card>

      {selectedItems.length > 0 && (
        <Card>
          <Text style={styles.heading}>
            {new Date(`${selected}T00:00:00`).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
          </Text>
          {selectedItems.map((o) => (
            <EventRow key={o.event.id} occurrence={o} />
          ))}
        </Card>
      )}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.heading}>{t("Coming up")}</Text>
          <Pressable
            onPress={() => router.push({ pathname: '/event', params: { date: selected >= today ? selected : today } })}
            accessibilityRole="button"
            accessibilityLabel={t("Add event")}
            style={{ backgroundColor: colors.primarySoft, borderRadius: radius.round, paddingHorizontal: space.md, minHeight: 40, justifyContent: 'center' }}
          >
            <Text style={{ color: colors.primaryDark, fontWeight: '800', fontSize: font.small }}>{t("+ Add")}</Text>
          </Pressable>
        </Row>
        {coming.length === 0 && <Body muted>{t("Nothing in the next 60 days. Add a family dinner, a check-up or a birthday.")}</Body>}
        {coming.slice(0, 10).map((o) => (
          <EventRow key={`${o.event.id}-${o.date}`} occurrence={o} showDate />
        ))}
      </Card>
    </Screen>
  );
}

function EventRow({ occurrence, showDate }: { occurrence: Occurrence; showDate?: boolean }) {
  const { event, date } = occurrence;
  const d = new Date(`${date}T00:00:00`);
  const accent = event.kind === 'milestone' ? MILESTONE.fg : EVENT.fg;
  const detail = [
    event.kind === 'milestone' ? t("Milestone reminder") : null,
    event.time ? formatTime(event.time) : t("All day"),
    event.note || null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event', params: { id: event.id } })}
      accessibilityRole="button"
      accessibilityLabel={t("{0}, {1}. {2}. Tap to edit", [event.title, d.toDateString(), detail])}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border }}
    >
      {showDate && (
        <View style={{ width: 44, alignItems: 'center' }}>
          <Text style={{ fontSize: fs(12), fontWeight: '700', color: colors.textMuted }}>
            {d.toLocaleDateString([], { month: 'short' }).toUpperCase()}
          </Text>
          <Text style={{ fontSize: font.large, fontWeight: '800', color: colors.text }}>{d.getDate()}</Text>
        </View>
      )}
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: accent }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.body, { fontWeight: '700' }]}>{event.title}</Text>
        <Text style={styles.hint}>{detail}</Text>
      </View>
    </Pressable>
  );
}
