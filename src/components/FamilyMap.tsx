import { useEffect, useRef } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { avatarColor, MemberAvatar, StatusLine } from './family';
import { Body, Row, styles } from './ui';
import { mapsUrl, relativeTime } from '../lib/dates';
import { mapsEnabled } from '../lib/maps';
import { usePlaceName } from '../lib/placeName';
import { colors, font, radius, space } from '../lib/theme';
import type { GeoPoint, Member } from '../lib/types';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

const MANILA = { latitude: 14.5995, longitude: 120.9842, latitudeDelta: 0.2, longitudeDelta: 0.2 };

export interface MapPin {
  member: Member;
  point: GeoPoint;
  live: boolean;
  at: Date | undefined;
}

/** Pins for consenting members: live positions first, otherwise their last shared location. */
export function familyPins(members: Member[], now: number): MapPin[] {
  const pins: MapPin[] = [];
  for (const m of members) {
    const live = (m.liveUntil?.toMillis() ?? 0) > now && m.liveLocation;
    if (live && m.liveLocation) pins.push({ member: m, point: m.liveLocation, live: true, at: m.liveLocation.at?.toDate() });
    else if (m.lastLocation) pins.push({ member: m, point: m.lastLocation, live: false, at: m.lastLocation.at?.toDate() });
  }
  return pins;
}

/** One member's location: name, place ("Malate, Manila"), when, and their status. Opens in Maps. */
function PinRow({ pin: p, myUid }: { pin: MapPin; myUid: string }) {
  const place = usePlaceName(p.point);
  const when = p.live ? t("Live · {0}", [relativeTime(p.at) || t('just now')]) : t("Shared {0}", [relativeTime(p.at) || t('just now')]);
  const name = p.member.uid === myUid ? t("You") : p.member.displayName;
  return (
    <Pressable
      onPress={() => Linking.openURL(mapsUrl(p.point.latitude, p.point.longitude))}
      accessibilityRole="link"
      accessibilityLabel={t("{0}{1}, {2}. Open in Maps", [p.member.displayName, place ? `, near ${place}` : '', p.live ? 'sharing live' : `shared ${relativeTime(p.at)}`])}
    >
      <Row style={{ backgroundColor: colors.surface, borderRadius: radius.md, padding: space.sm, alignItems: 'flex-start' }}>
        <MemberAvatar member={p.member} size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.body, { fontWeight: '700' }]}>{name}</Text>
          {place ? <Text style={[styles.body, { fontSize: font.small }]}>{place}</Text> : null}
          <Text style={[styles.hint, p.live && { color: colors.primary }]}>{when}</Text>
          <StatusLine member={p.member} />
        </View>
        <Ionicons name="open-outline" size={20} color={colors.primaryDark} />
      </Row>
    </Pressable>
  );
}

/** Each shared location as a row that opens the phone's maps app. */
export function FamilyPinList({ pins, myUid, emptyText }: { pins: MapPin[]; myUid: string; emptyText: string }) {
  if (pins.length === 0) return <Body muted>{emptyText}</Body>;
  return (
    <>
      {pins.map((p) => (
        <PinRow key={p.member.uid} pin={p} myUid={myUid} />
      ))}
    </>
  );
}

export function FamilyMap({ pins, myUid, height = 260 }: { pins: MapPin[]; myUid: string; height?: number }) {
  // Without a Maps API key the map cannot load: list the locations instead.
  if (!mapsEnabled) {
    return (
      <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryHalo }}>
        <Text style={styles.heading}>{t("Family locations")}</Text>
        <FamilyPinList pins={pins} myUid={myUid} emptyText={t("No one has shared a location yet.")} />
      </View>
    );
  }
  return <FamilyMapView pins={pins} myUid={myUid} height={height} />;
}

function FamilyMapView({ pins, myUid, height }: { pins: MapPin[]; myUid: string; height: number }) {
  const ref = useRef<MapView>(null);
  const key = pins.map((p) => `${p.member.uid}:${p.point.latitude.toFixed(4)},${p.point.longitude.toFixed(4)}`).join('|');

  useEffect(() => {
    if (!pins.length) return;
    const t = setTimeout(
      () =>
        ref.current?.fitToCoordinates(
          pins.map((p) => p.point),
          { edgePadding: { top: 60, right: 60, bottom: 60, left: 60 }, animated: true },
        ),
      300,
    );
    return () => clearTimeout(t);
    // Refit only when the set of positions changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <View style={{ height, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
      <MapView
        ref={ref}
        style={{ flex: 1 }}
        initialRegion={
          pins[0] ? { ...pins[0].point, latitudeDelta: 0.05, longitudeDelta: 0.05 } : MANILA
        }
        toolbarEnabled={false}
        accessibilityLabel={t("Family map with {0} {1}", [pins.length, pins.length === 1 ? 'person' : 'people'])}
      >
        {pins.map((p) => (
          <Marker
            key={p.member.uid}
            coordinate={{ latitude: p.point.latitude, longitude: p.point.longitude }}
            title={p.member.uid === myUid ? t("You") : p.member.displayName}
            description={p.live ? t("Live · {0}", [relativeTime(p.at) || t('just now')]) : t("Shared {0}", [relativeTime(p.at)])}
          >
            <View style={{ alignItems: 'center' }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: colors.surface,
                  borderRadius: radius.round,
                  paddingVertical: 4,
                  paddingLeft: 4,
                  paddingRight: 10,
                  borderWidth: 2,
                  borderColor: p.live ? colors.primary : colors.border,
                }}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: avatarColor(p.member.uid),
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: colors.white, fontWeight: '800', fontSize: fs(11) }}>
                    {p.member.displayName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join('')}
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: fs(12), fontWeight: '800', color: colors.text }}>
                    {p.member.uid === myUid ? t("You") : p.member.displayName.split(' ')[0]}
                  </Text>
                  <Text style={{ fontSize: fs(10), color: p.live ? colors.primary : colors.textMuted }}>
                    {p.live ? 'live' : relativeTime(p.at)}
                  </Text>
                </View>
              </View>
            </View>
          </Marker>
        ))}
      </MapView>
    </View>
  );
}
