import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, space } from '../lib/theme';
import { styles } from './ui';
import { t } from '../lib/i18n';

export function ymdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dateToYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A large, tappable date field. Value is "YYYY-MM-DD". */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (ymd: string) => void }) {
  const [open, setOpen] = useState(false);
  const date = ymdToDate(value);
  const text = date.toLocaleDateString([], { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });

  function onPicked(event: DateTimePickerEvent, picked?: Date) {
    if (Platform.OS === 'android') setOpen(false);
    if (event.type === 'set' && picked) onChange(dateToYmd(picked));
  }

  return (
    <View style={{ gap: space.xs }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={t("{0}: {1}. Tap to change.", [label, text])}
        style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
      >
        <Text style={{ fontSize: font.body, fontWeight: '700', color: colors.text }}>{text}</Text>
        <Ionicons name="calendar-outline" size={24} color={colors.primary} />
      </Pressable>
      {open && <DateTimePicker value={date} mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'} onChange={onPicked} />}
      {open && Platform.OS === 'ios' && (
        <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={{ alignSelf: 'flex-end', padding: space.sm }}>
          <Text style={{ fontSize: font.body, color: colors.primaryDark, fontWeight: '700' }}>{t("Done")}</Text>
        </Pressable>
      )}
    </View>
  );
}
