import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Circle as MapCircle, Marker } from 'react-native-maps';
import { PlaceText } from '../components/LocationLink';
import { Body, Button, Chip, ErrorText, Field, Row, Screen, styles } from '../components/ui';
import { useCircle } from '../context/SessionContext';
import { savePlace } from '../lib/api';
import { DEFAULT_ARRIVAL_RADIUS } from '../lib/background';
import { mapsUrl } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { mapsEnabled } from '../lib/maps';
import { getCurrentLocation } from '../lib/location';
import { searchAddress, type AddressMatch } from '../lib/placeName';
import { colors, font, radius, space } from '../lib/theme';

const PRESETS = ['Home', 'School', 'Work'];
const RADII = [100, 150, 300];

/** Add a saved place for Safe Arrival: search an address, use where you are, or tap the map. */
export default function AddPlace() {
  const { circle, me } = useCircle();
  const [name, setName] = useState('');
  const [point, setPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [radiusM, setRadiusM] = useState(DEFAULT_ARRIVAL_RADIUS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [locating, setLocating] = useState(false);
  const [address, setAddress] = useState('');
  const [searching, setSearching] = useState(false);
  const [matches, setMatches] = useState<AddressMatch[] | null>(null);
  // Bumped when the pin is set from a search, so the map re-centres on it.
  const [mapKey, setMapKey] = useState(0);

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
      if (loc) {
        setPoint({ latitude: loc.latitude, longitude: loc.longitude });
        setMapKey((k) => k + 1);
      } else setError('Location unavailable. Please allow location access in your phone settings.');
    } finally {
      setLocating(false);
    }
  }

  async function search() {
    if (!address.trim()) return setError('Type an address or landmark to search.');
    setSearching(true);
    setError('');
    setMatches(null);
    try {
      const found = await searchAddress(address);
      if (found === 'no-permission') setError('Please allow location access so the phone can look up addresses.');
      else setMatches(found);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSearching(false);
    }
  }

  function pick(m: AddressMatch) {
    setPoint({ latitude: m.latitude, longitude: m.longitude });
    setMatches(null);
    setMapKey((k) => k + 1);
  }

  async function save() {
    if (!name.trim()) return setError('Please name this place.');
    if (!point) return setError('Search an address or use where you are now to set where this place is.');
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
      <Row style={{ gap: space.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Search an address or landmark"
            value={address}
            onChangeText={setAddress}
            placeholder="e.g. UP Diliman, Quezon City"
            returnKeyType="search"
            onSubmitEditing={search}
            maxLength={120}
          />
        </View>
        <Button title="Search" icon="search" variant="secondary" onPress={search} loading={searching} style={{ paddingHorizontal: space.md }} />
      </Row>
      {matches && matches.length === 0 && <Body muted>No places found. Try adding the city, e.g. "Marikina".</Body>}
      {matches?.map((m) => (
        <Pressable
          key={`${m.latitude},${m.longitude}`}
          onPress={() => pick(m)}
          accessibilityRole="button"
          accessibilityLabel={`Use ${m.label}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            padding: space.md,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: pressed ? colors.primarySoft : colors.surface,
          })}
        >
          <Ionicons name="location-outline" size={22} color={colors.primary} />
          <Text style={[styles.body, { flex: 1 }]}>{m.label}</Text>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>Use</Text>
        </Pressable>
      ))}

      {!mapsEnabled ? (
        <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryHalo }}>
          {point ? (
            <>
              <Body muted>The place will be saved here:</Body>
              <PlaceText point={point} />
              <Pressable onPress={() => Linking.openURL(mapsUrl(point.latitude, point.longitude))} accessibilityRole="link">
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>
                  {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)} · Check in Maps
                </Text>
              </Pressable>
            </>
          ) : (
            <Body muted>Finding your location…</Body>
          )}
          <Button title="Use where I am now" icon="navigate" variant="secondary" onPress={useHere} loading={locating} />
        </View>
      ) : (
        <>
          <Body muted>Starts at your current location. Search above, or tap the map to move the pin.</Body>
          <View style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
            {point ? (
              <MapView
                key={mapKey}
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
          {point && <PlaceText point={point} prefix="Pin is near " />}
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
