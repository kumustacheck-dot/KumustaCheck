import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { formatTime, parseTime, toHHmm } from '../lib/dates';
import { colors, font, space } from '../lib/theme';
import { styles } from './ui';
import { t } from '../lib/i18n';

/** A large, tappable time field. Value is "HH:mm". */
export function TimeField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (hhmm: string) => void;
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const { hour, minute } = parseTime(value);
  const date = new Date();
  date.setHours(hour, minute, 0, 0);

  function onPicked(event: DateTimePickerEvent, picked?: Date) {
    if (Platform.OS === 'android') setOpen(false);
    if (event.type === 'set' && picked) onChange(toHHmm(picked));
  }

  return (
    <View style={{ gap: space.xs }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={t("{0}: {1}. Tap to change.", [label, formatTime(value)])}
        style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
      >
        <Text style={{ fontSize: font.large, fontWeight: '700', color: colors.text }}>{formatTime(value)}</Text>
        <Ionicons name="time-outline" size={26} color={colors.primary} />
      </Pressable>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {open && (
        <DateTimePicker
          value={date}
          mode="time"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onPicked}
          minuteInterval={5}
        />
      )}
      {open && Platform.OS === 'ios' && (
        <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={{ alignSelf: 'flex-end', padding: space.sm }}>
          <Text style={{ fontSize: font.body, color: colors.primaryDark, fontWeight: '700' }}>{t("Done")}</Text>
        </Pressable>
      )}
    </View>
  );
}
