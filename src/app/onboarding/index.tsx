import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { BackButton, useBackHandler } from '../../components/BackButton';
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

  // The screen before this one is Sign-In, so going back means signing out.
  // Ask first, so nobody loses their place by accident.
  const confirmBack = useCallback(() => {
    Alert.alert('Go back to sign in?', "You'll be signed out. You can sign in again any time.", [
      { text: 'Stay here', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut().catch(() => {}) },
    ]);
    return true; // handled: don't close the app
  }, [signOut]);
  useBackHandler(confirmBack);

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
      <Stack.Screen options={{ headerLeft: () => <BackButton onPress={confirmBack} disabled={busy} /> }} />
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
        <Heading>Set up your family circle</Heading>
        <Body muted>Start a new circle for your family, or join one with the code a family member sent you.</Body>
        <Button title="Create a Family Circle" icon="people" onPress={() => go('create')} disabled={busy} />
        <Button
          title="Join via Invitation Code"
          icon="key"
          variant="secondary"
          onPress={() => go('join')}
          disabled={busy}
        />
      </Card>

      <View style={{ flex: 1 }} />
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
