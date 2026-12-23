import { useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, ErrorText, Field, Row, Screen, styles } from '../components/ui';
import { LockedFeature, useFeatureGate } from '../components/plan';
import { TimeField } from '../components/TimeField';
import { useCircle } from '../context/SessionContext';
import { updateMyMember } from '../lib/api';
import { enableScheduledSharing, syncLiveSharing } from '../lib/background';
import { formatTime } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { DAY_NAMES, MAX_SCHEDULES, describeDays, isValidSchedule } from '../lib/schedules';
import { colors, font, radius, space } from '../lib/theme';
import type { LocationSchedule } from '../lib/types';
import { t } from '../lib/i18n';

const PRESETS: { label: string; days: number[]; start: string; end: string }[] = [
  { label: t("School run"), days: [1, 2, 3, 4, 5], start: '06:30', end: '08:00' },
  { label: t("Commute home"), days: [1, 2, 3, 4, 5], start: '17:00', end: '19:30' },
  { label: t("Weekend errands"), days: [0, 6], start: '09:00', end: '12:00' },
];

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

/** Custom location-sharing schedules (Family Premium): share automatically at set times. */
export default function LocationSchedules() {
  const { circle, me } = useCircle();
  const { can } = useFeatureGate();
  const schedules = me.locationSchedules ?? [];
  const [editing, setEditing] = useState<LocationSchedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!can('customSharingSchedules')) {
    return (
      <Screen>
        <LockedFeature
          feature="customSharingSchedules"
          title={t("Location schedules")}
          description={t("Share your location automatically at set times, like the school run or your commute home, and nowhere else.")}
        />
      </Screen>
    );
  }

  async function save(next: LocationSchedule[]) {
    setBusy(true);
    setError('');
    try {
      if (next.length > schedules.length || (schedules.length === 0 && next.length > 0)) {
        const ok = await enableScheduledSharing();
        if (!ok) {
          Alert.alert(
            t("Allow location \"all the time\""),
            t("Location schedules need background location access. Choose \"Allow all the time\" in your phone settings, then try again."),
            [{ text: t("Not now"), style: 'cancel' }, { text: t("Open settings"), onPress: () => Linking.openSettings() }],
          );
          return false;
        }
      }
      await updateMyMember(circle.id, me.uid, { locationSchedules: next });
      await syncLiveSharing({ ...me, locationSchedules: next }, circle.plan);
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveEditing() {
    if (!editing) return;
    const problem = isValidSchedule(editing);
    if (problem) return setError(problem);
    const exists = schedules.some((s) => s.id === editing.id);
    const next = exists ? schedules.map((s) => (s.id === editing.id ? editing : s)) : [...schedules, editing];
    if (await save(next)) setEditing(null);
  }

  function remove(s: LocationSchedule) {
    Alert.alert(t("Delete \"{0}\"?", [s.label]), undefined, [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: () => save(schedules.filter((x) => x.id !== s.id)) },
    ]);
  }

  if (editing) {
    const toggleDay = (d: number) =>
      setEditing({ ...editing, days: editing.days.includes(d) ? editing.days.filter((x) => x !== d) : [...editing.days, d].sort() });
    return (
      <Screen>
        <Field label={t("Name")} value={editing.label} onChangeText={(label) => setEditing({ ...editing, label })} placeholder={t("e.g. School run")} maxLength={30} />
        <Text style={styles.label}>{t("Days")}</Text>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {DAY_NAMES.map((name, d) => {
            const on = editing.days.includes(d);
            return (
              <Pressable
                key={name}
                onPress={() => toggleDay(d)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{
                  width: 52,
                  height: 48,
                  borderRadius: radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? colors.primary : colors.surface,
                  borderWidth: 1,
                  borderColor: on ? colors.primary : colors.border,
                }}
              >
                <Text style={{ fontSize: font.small, fontWeight: '700', color: on ? colors.white : colors.text }}>{name}</Text>
              </Pressable>
            );
          })}
        </Row>
        <TimeField label={t("Start sharing at")} value={editing.start} onChange={(start) => setEditing({ ...editing, start })} />
        <TimeField label={t("Stop sharing at")} value={editing.end} onChange={(end) => setEditing({ ...editing, end })} />
        <ErrorText>{error}</ErrorText>
        <Button title={t("Save schedule")} onPress={saveEditing} loading={busy} />
        <Button title={t("Cancel")} variant="ghost" onPress={() => { setEditing(null); setError(''); }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Body muted>
        {t("Your family sees your live location only during these times. Outside them, nothing is shared. Your phone shows a notification while schedules are on.")}
      </Body>
      {schedules.length === 0 && (
        <Card>
          <Text style={styles.heading}>{t("Quick start")}</Text>
          {PRESETS.map((p) => (
            <Pressable key={p.label} onPress={() => setEditing({ id: newId(), ...p })} accessibilityRole="button">
              <Row style={{ paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.body, { fontWeight: '700' }]}>{p.label}</Text>
                  <Text style={styles.hint}>
                    {describeDays(p.days)} · {formatTime(p.start)}–{formatTime(p.end)}
                  </Text>
                </View>
              </Row>
            </Pressable>
          ))}
        </Card>
      )}
      {schedules.map((s) => (
        <Card key={s.id}>
          <Row>
            <Ionicons name="time-outline" size={26} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>{s.label}</Text>
              <Text style={styles.hint}>
                {describeDays(s.days)} · {formatTime(s.start)}–{formatTime(s.end)}
              </Text>
            </View>
            <Pressable onPress={() => setEditing(s)} accessibilityRole="button" accessibilityLabel={t("Edit {0}", [s.label])} hitSlop={10}>
              <Ionicons name="create-outline" size={24} color={colors.primary} />
            </Pressable>
            <Pressable onPress={() => remove(s)} accessibilityRole="button" accessibilityLabel={t("Delete {0}", [s.label])} hitSlop={10}>
              <Ionicons name="trash-outline" size={24} color={colors.danger} />
            </Pressable>
          </Row>
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
      {schedules.length < MAX_SCHEDULES && (
        <Button
          title={t("Add a schedule")}
          icon="add"
          variant={schedules.length === 0 ? 'secondary' : 'primary'}
          onPress={() => setEditing({ id: newId(), label: '', days: [1, 2, 3, 4, 5], start: '07:00', end: '08:00' })}
          loading={busy}
        />
      )}
    </Screen>
  );
}
