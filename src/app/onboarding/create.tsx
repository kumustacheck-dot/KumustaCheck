import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { createCircle } from '../../lib/api';
import { DEFAULT_CHECK_IN_TIME, deviceTimezone } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { PLANS } from '../../lib/plans';

export default function CreateCircle() {
  const params = useLocalSearchParams<{ name: string; time: string; phone: string }>();
  const [circleName, setCircleName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onCreate() {
    setError('');
    if (!circleName.trim()) return setError('Please give your family circle a name.');
    setBusy(true);
    try {
      await createCircle({
        name: circleName.trim(),
        displayName: params.name ?? '',
        phoneNumber: params.phone ?? '',
        checkInTime: params.time ?? DEFAULT_CHECK_IN_TIME,
        timezone: deviceTimezone(),
      });
      // The session picks up the new circle and opens the home screen.
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>
        You'll get an invite code to share with your family. The Free plan has room for {PLANS.free.maxMembers}{' '}
        members. You can switch plans later for a bigger circle.
      </Body>
      <Field
        label="Family circle name"
        value={circleName}
        onChangeText={setCircleName}
        placeholder="e.g. Santos Family"
        autoCapitalize="words"
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Create circle" icon="people" onPress={onCreate} loading={busy} />
    </Screen>
  );
}
