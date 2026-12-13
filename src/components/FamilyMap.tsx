import { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { avatarColor } from './family';
import { relativeTime } from '../lib/dates';
import { colors, radius } from '../lib/theme';
import type { GeoPoint, Member } from '../lib/types';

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

export function FamilyMap({ pins, myUid, height = 260 }: { pins: MapPin[]; myUid: string; height?: number }) {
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
        accessibilityLabel={`Family map with ${pins.length} ${pins.length === 1 ? 'person' : 'people'}`}
      >
        {pins.map((p) => (
          <Marker
            key={p.member.uid}
            coordinate={{ latitude: p.point.latitude, longitude: p.point.longitude }}
            title={p.member.uid === myUid ? 'You' : p.member.displayName}
            description={p.live ? `Live · ${relativeTime(p.at) || 'now'}` : `Shared ${relativeTime(p.at)}`}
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
                  <Text style={{ color: colors.white, fontWeight: '800', fontSize: 11 }}>
                    {p.member.displayName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join('')}
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                    {p.member.uid === myUid ? 'You' : p.member.displayName.split(' ')[0]}
                  </Text>
                  <Text style={{ fontSize: 10, color: p.live ? colors.primary : colors.textMuted }}>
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
