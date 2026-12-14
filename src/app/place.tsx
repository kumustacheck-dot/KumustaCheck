import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import MapView, { Circle as MapCircle, Marker } from 'react-native-maps';
import { Body, Button, ErrorText, Field, Row, Screen, styles } from '../components/ui';
import { useCircle } from '../context/SessionContext';
import { savePlace } from '../lib/api';
import { DEFAULT_ARRIVAL_RADIUS } from '../lib/background';
import { mapsUrl } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { mapsEnabled } from '../lib/maps';
import { getCurrentLocation } from '../lib/location';
import { colors, font, radius, space } from '../lib/theme';

const PRESETS = ['Home', 'School', 'Work'];
const RADII = [100, 150, 300];

/** Add a saved place for Safe Arrival: tap the map to place the pin. */
export default function AddPlace() {
  const { circle, me } = useCircle();
  const [name, setName] = useState('');
  const [point, setPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [radiusM, setRadiusM] = useState(DEFAULT_ARRIVAL_RADIUS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getCurrentLocation().then((loc) => {
      if (!cancelled && loc) setPoint((p) => p ?? { latitude: loc.latitude, longitude: loc.longitude });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Without a map, the place is wherever the phone is: stand there and tap. */
  async function useHere() {
    setLocating(true);
    setError('');
    try {
      const loc = await getCurrentLocation();
      if (loc) setPoint({ latitude: loc.latitude, longitude: loc.longitude });
      else setError('Location unavailable. Please allow location access in your phone settings.');
    } finally {
      setLocating(false);
    }
  }

  async function save() {
    if (!name.trim()) return setError('Please name this place.');
    if (!point) return setError('Tap the map to set where this place is.');
    setBusy(true);
    try {
      await savePlace(circle.id, me.uid, { name, latitude: point.latitude, longitude: point.longitude, radius: radiusM });
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Home" maxLength={40} />
      <Row style={{ gap: space.sm }}>
        {PRESETS.map((p) => (
          <Chip key={p} label={p} selected={name === p} onPress={() => setName(p)} />
        ))}
      </Row>

      <Text style={styles.label}>Where is it?</Text>
      {!mapsEnabled ? (
        <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryHalo }}>
          <Body muted>The place is set to where your phone is now. Save it while you are there.</Body>
          {point ? (
            <Pressable onPress={() => Linking.openURL(mapsUrl(point.latitude, point.longitude))} accessibilityRole="link">
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>
                {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)} · Check in Maps
              </Text>
            </Pressable>
          ) : (
            <Body muted>Finding your location…</Body>
          )}
          <Button title="Use where I am now" icon="navigate" variant="secondary" onPress={useHere} loading={locating} />
        </View>
      ) : (
        <>
          <Body muted>Starts at your current location. Tap the map to move the pin.</Body>
          <View style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
            {point ? (
              <MapView
                style={{ flex: 1 }}
                initialRegion={{ ...point, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
                onPress={(e) => setPoint(e.nativeEvent.coordinate)}
                accessibilityLabel="Map. Tap to set the place"
              >
                <Marker coordinate={point} draggable onDragEnd={(e) => setPoint(e.nativeEvent.coordinate)} />
                <MapCircle center={point} radius={radiusM} strokeColor={colors.primary} fillColor="rgba(46,125,50,0.15)" />
              </MapView>
            ) : (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
                <Body muted>Finding your location…</Body>
              </View>
            )}
          </View>
        </>
      )}

      <Text style={styles.label}>Arrival area</Text>
      <Row style={{ gap: space.sm }}>
        {RADII.map((r) => (
          <Chip key={r} label={`${r} m`} selected={radiusM === r} onPress={() => setRadiusM(r)} />
        ))}
      </Row>
      <ErrorText>{error}</ErrorText>
      <Button title="Save place" onPress={save} loading={busy} />
    </Screen>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={{
        paddingHorizontal: space.md,
        minHeight: 44,
        justifyContent: 'center',
        borderRadius: radius.round,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
      }}
    >
      <Text style={{ fontSize: font.small, fontWeight: '700', color: selected ? colors.primaryDark : colors.text }}>{label}</Text>
    </Pressable>
  );
}
