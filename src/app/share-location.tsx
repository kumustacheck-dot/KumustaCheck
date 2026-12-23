import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { LocationLink } from '../components/LocationLink';
import { Body, Button, Chip, ErrorText, Field, Screen } from '../components/ui';
import { useCircle } from '../context/SessionContext';
import { shareLocation } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { getCurrentLocation } from '../lib/location';
import type { GeoPoint } from '../lib/types';
import { t } from '../lib/i18n';

const NOTES = [t("At home"), t("At school"), t("At work"), t("On my way home"), t("On my way to school"), t("Just arrived")];

/** Send my location once, with where I am in words and an optional note ("On my way home"). */
export default function ShareLocationScreen() {
  const { circle, me } = useCircle();
  const [loc, setLoc] = useState<GeoPoint | null>(null);
  const [finding, setFinding] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function find() {
    try {
      const found = await getCurrentLocation();
      if (found) setLoc(found);
      else setError(t("Location unavailable. Please allow location access in your phone settings and try again."));
    } finally {
      setFinding(false);
    }
  }

  function locate() {
    setFinding(true);
    setError('');
    find();
  }

  useEffect(() => {
    find();
  }, []);

  async function send() {
    if (!loc) return;
    setBusy(true);
    try {
      await shareLocation(circle.id, me, loc, note);
      router.back();
      Alert.alert(t("Location shared"), t("Your family can see it in Updates."));
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>{t("Your family will see where you are right now. Your location is not tracked after this.")}</Body>

      {loc ? (
        <LocationLink point={loc} title={t("You are here")} />
      ) : (
        <Body muted>{finding ? t("Finding your location…") : ''}</Body>
      )}
      {!finding && (
        <Button title={t("Refresh my location")} icon="refresh" variant="secondary" onPress={locate} />
      )}

      <Field
        label={t("Add a note (optional)")}
        value={note}
        onChangeText={setNote}
        placeholder={t("e.g. On my way home")}
        maxLength={140}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {NOTES.map((n) => (
          <Chip key={n} label={n} selected={note === n} onPress={() => setNote(note === n ? '' : n)} />
        ))}
      </View>

      <ErrorText>{error}</ErrorText>
      <Button title={t("Share my location")} icon="navigate" onPress={send} loading={busy} disabled={!loc || finding} />
    </Screen>
  );
}
