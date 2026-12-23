import { useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { collection, query } from '@react-native-firebase/firestore';
import { Button, ErrorText, Field, Loading, Row, Screen, styles } from '../components/ui';
import { DateField, dateToYmd } from '../components/DateField';
import { TimeField } from '../components/TimeField';
import { useCircle } from '../context/SessionContext';
import { Ionicons } from '@expo/vector-icons';
import { deleteEvent, saveEvent } from '../lib/api';
import { formatTime } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { CalendarEvent } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

/** "Monday, December 14, 2026, 7:00 PM" (or "…, all day"). */
function whenLabel(ymd: string, time: string | null) {
  const [y, m, d] = ymd.split('-').map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return `${day}, ${time ? formatTime(time) : t("all day")}`;
}

/** Add or edit a family calendar event or milestone. */
export default function EventScreen() {
  const { id, date } = useLocalSearchParams<{ id?: string; date?: string }>();
  const { circle } = useCircle();
  const events = useLiveQuery<CalendarEvent>(
    id ? query(collection(db, 'circles', circle.id, 'events')) : null,
    `events-edit:${circle.id}:${id}`,
  );
  if (id && events.loading) return <Loading />;
  const existing = id ? events.data.find((e) => e.id === id) : undefined;
  return <EventForm key={existing?.id ?? 'new'} existing={existing} initialDate={date ?? dateToYmd(new Date())} />;
}

function EventForm({ existing, initialDate }: { existing?: CalendarEvent; initialDate: string }) {
  const { circle, me } = useCircle();
  const [title, setTitle] = useState(existing?.title ?? '');
  const [date, setDate] = useState(existing?.date ?? initialDate);
  // New activities get a time by default (e.g. Family dinner at 7:00 PM); milestones are all day.
  const [allDay, setAllDay] = useState(existing ? existing.time == null : false);
  const [time, setTime] = useState(existing?.time ?? '19:00');
  const [kind, setKind] = useState<CalendarEvent['kind']>(existing?.kind ?? 'event');
  const [note, setNote] = useState(existing?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!title.trim()) return setError(t("Please give the event a name."));
    setBusy(true);
    try {
      await saveEvent(
        circle.id,
        me,
        { title, date, time: allDay ? null : time, kind, repeatsYearly: kind === 'milestone', note },
        existing?.id,
      );
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (!existing) return;
    Alert.alert(t("Delete this event?"), existing.title, [
      { text: t("Cancel"), style: 'cancel' },
      {
        text: t("Delete"),
        style: 'destructive',
        onPress: () => deleteEvent(circle.id, existing.id).then(() => router.back()),
      },
    ]);
  }

  return (
    <Screen>
      <Text style={styles.label}>{t("Type")}</Text>
      <Row style={{ gap: space.sm }}>
        {(['event', 'milestone'] as const).map((k) => {
          const selected = kind === k;
          return (
            <Pressable
              key={k}
              onPress={() => {
                setKind(k);
                if (!existing) setAllDay(k === 'milestone');
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={{
                flex: 1,
                minHeight: 52,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: colors.primary,
                backgroundColor: selected ? colors.primary : colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
                padding: space.xs,
              }}
            >
              <Text style={{ fontSize: font.body, fontWeight: '700', color: selected ? colors.white : colors.primaryDark }}>
                {k === 'event' ? t("Family activity") : t("Milestone")}
              </Text>
              <Text style={{ fontSize: fs(13), color: selected ? colors.white : colors.textMuted }}>
                {k === 'event' ? t("Dinner, check-up, trip") : t("Birthday, anniversary · yearly")}
              </Text>
            </Pressable>
          );
        })}
      </Row>
      <Field
        label={t("Name")}
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        placeholder={kind === 'milestone' ? t("e.g. Mama's birthday") : t("e.g. Family dinner")}
      />
      <DateField label={t("Date")} value={date} onChange={setDate} />
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("Set a time")}</Text>
          <Text style={styles.hint}>{allDay ? t("Off: shown as all day") : t("e.g. dinner at 7:00 PM")}</Text>
        </View>
        <Switch
          value={!allDay}
          onValueChange={(on) => setAllDay(!on)}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.white}
          accessibilityLabel={t("Set a time")}
        />
      </Row>
      {!allDay && <TimeField label={t("Time")} value={time} onChange={setTime} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Ionicons name="calendar" size={20} color={colors.primaryDark} />
        <Text style={[styles.body, { flex: 1, fontWeight: '700', color: colors.primaryDark }]}>
          {whenLabel(date, allDay ? null : time)}
        </Text>
      </View>
      <Field label={t("Note (optional)")} value={note} onChangeText={setNote} maxLength={120} placeholder={t("e.g. Kuya JC will drive")} />
      <View style={{ backgroundColor: colors.primarySoft, padding: space.sm, borderRadius: radius.md }}>
        <Text style={styles.hint}>
          {kind === 'milestone'
            ? t("The family is reminded the day before and on the day, every year.")
            : allDay
              ? t("The family is reminded on the morning of the event.")
              : t("The family is reminded on the morning of the event and 1 hour before it starts.")}
        </Text>
      </View>
      <ErrorText>{error}</ErrorText>
      <Button title={existing ? t("Save changes") : t("Add to calendar")} onPress={save} loading={busy} />
      {existing && <Button title={t("Delete")} variant="ghost" onPress={confirmDelete} />}
    </Screen>
  );
}
