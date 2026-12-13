import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Body, Button, Card, ErrorText, Field, Heading, Screen, Title } from '../../components/ui';
import { TimeField } from '../../components/TimeField';
import { useSession } from '../../context/SessionContext';
import { saveProfile } from '../../lib/api';
import { DEFAULT_CHECK_IN_TIME } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { formatPhone, isValidPhone, toE164 } from '../../lib/phone';
import { space } from '../../lib/theme';

export default function Onboarding() {
  const { user, profile, signOut } = useSession();
  const [name, setName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [phone, setPhone] = useState(formatPhone(profile?.phoneNumber ?? user?.phoneNumber ?? ''));
  const [time, setTime] = useState(DEFAULT_CHECK_IN_TIME);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function go(next: 'create' | 'join') {
    setError('');
    if (!user) return;
    if (!name.trim()) return setError('Please enter your name so your family knows who you are.');
    if (!isValidPhone(phone)) return setError('Please enter your mobile number, e.g. 0917 123 4567, so your family can call you.');
    const phoneNumber = toE164(phone);
    setBusy(true);
    try {
      await saveProfile(user.uid, {
        displayName: name.trim(),
        email: user.email ?? null,
        phoneNumber,
      });
      router.push({ pathname: `/onboarding/${next}`, params: { name: name.trim(), time, phone: phoneNumber } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Kumusta! 👋</Title>
      <Body muted>
        Each day you'll tap one big "I'm Okay" button. If you forget, your family circle gets a gentle alert so
        someone can check on you.
      </Body>

      <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Lola Nena" autoComplete="name" />
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="0917 123 4567"
        hint="So your family can call you from the app."
      />
      <TimeField
        label="Daily check-in time"
        value={time}
        onChange={setTime}
        hint="You'll get a reminder at this time. You can change it later."
      />
      <ErrorText>{error}</ErrorText>

      <Card style={{ gap: space.md }}>
        <Heading>Is your family already on KumustaCheck?</Heading>
        <Button title="Join with an invite code" icon="key" onPress={() => go('join')} disabled={busy} />
        <Button
          title="Start a new family circle"
          icon="people"
          variant="secondary"
          onPress={() => go('create')}
          disabled={busy}
        />
      </Card>

      <View style={{ flex: 1 }} />
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
