import { useCallback, useState } from 'react';
import { Stack } from 'expo-router';
import { signInWithPhoneNumber, type ConfirmationResult } from '@react-native-firebase/auth';
import { BackButton, goBack, useBackHandler } from '../../components/BackButton';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { auth } from '../../lib/firebase';
import { friendlyError } from '../../lib/errors';
import { toE164 } from '../../lib/phone';

export default function PhoneSignIn() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // On the code step, Back returns to the number step instead of leaving the screen.
  const onBack = useCallback(() => {
    if (!confirmation) return goBack();
    setConfirmation(null);
    setCode('');
    setError('');
    return true;
  }, [confirmation]);
  useBackHandler(onBack);

  async function sendCode() {
    setError('');
    setBusy(true);
    try {
      setConfirmation(await signInWithPhoneNumber(auth, toE164(phone)));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode() {
    if (!confirmation) return;
    setError('');
    setBusy(true);
    try {
      await confirmation.confirm(code.trim());
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerLeft: () => <BackButton onPress={onBack} /> }} />
      {!confirmation ? (
        <>
          <Body muted>We'll send a 6-digit code by SMS to confirm it's you.</Body>
          <Field
            label="Mobile number"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            placeholder="0917 123 4567"
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Send code" onPress={sendCode} loading={busy} disabled={phone.trim().length < 10} />
        </>
      ) : (
        <>
          <Body muted>Enter the code we sent to {toE164(phone)}.</Body>
          <Field
            label="6-digit code"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={6}
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Confirm" onPress={confirmCode} loading={busy} disabled={code.trim().length !== 6} />
          <Button title="Use a different number" variant="ghost" onPress={onBack} />
        </>
      )}
    </Screen>
  );
}
