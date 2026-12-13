import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { joinCircle } from '../../lib/api';
import { DEFAULT_CHECK_IN_TIME, deviceTimezone } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { font } from '../../lib/theme';

export default function JoinCircle() {
  const params = useLocalSearchParams<{ name: string; time: string; phone: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onJoin() {
    setError('');
    setBusy(true);
    try {
      await joinCircle({
        code,
        displayName: params.name ?? '',
        phoneNumber: params.phone ?? '',
        checkInTime: params.time ?? DEFAULT_CHECK_IN_TIME,
        timezone: deviceTimezone(),
      });
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>Ask the family member who set up KumustaCheck for the 6-character invite code. They'll find it under More → Family circle.</Body>
      <Field
        label="Invite code"
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
        placeholder="ABC123"
        style={{ fontSize: font.title, letterSpacing: 6, textAlign: 'center', fontWeight: '700' }}
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Join family circle" icon="enter" onPress={onJoin} loading={busy} disabled={code.trim().length !== 6} />
    </Screen>
  );
}
