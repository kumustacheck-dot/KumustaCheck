import { Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { styles } from './ui';
import { mapsUrl } from '../lib/dates';
import { usePlaceName } from '../lib/placeName';
import { colors, radius, space } from '../lib/theme';
import type { GeoPoint } from '../lib/types';
import { t } from '../lib/i18n';

/**
 * A shared location as a readable place ("Malate, Manila") that opens in the
 * phone's maps app. Falls back to "Tap to open in Maps" when no name is known.
 */
export function LocationLink({ point, title, who }: { point: GeoPoint; title: string; who?: string }) {
  const place = usePlaceName(point);
  return (
    <Pressable
      onPress={() => Linking.openURL(mapsUrl(point.latitude, point.longitude))}
      accessibilityRole="link"
      accessibilityLabel={t("{0}{1}. Open in Maps", [who ? `${who}'s location` : title, place ? `: ${place}` : ''])}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        backgroundColor: colors.primarySoft,
        padding: space.md,
        borderRadius: radius.md,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name="location" size={26} color={colors.primaryDark} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.body, { fontWeight: '700', color: colors.primaryDark }]}>{place ?? title}</Text>
        <Text style={styles.hint}>{place ? t("{0} · Open in Maps", [title]) : t("Tap to open in Maps")}</Text>
      </View>
      <Ionicons name="open-outline" size={20} color={colors.primaryDark} />
    </Pressable>
  );
}

/** Just the place name as text, e.g. under someone's name; nothing if unknown. */
export function PlaceText({ point, prefix = '' }: { point: GeoPoint | null | undefined; prefix?: string }) {
  const place = usePlaceName(point);
  if (!place) return null;
  return (
    <Text style={styles.hint} numberOfLines={2}>
      {prefix}
      {place}
    </Text>
  );
}
