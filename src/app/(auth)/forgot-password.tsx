import { useState } from 'react';
import { sendPasswordResetEmail } from '@react-native-firebase/auth';
import { Body, Button, Card, ErrorText, Field, Screen } from '../../components/ui';
import { auth } from '../../lib/firebase';
import { friendlyError } from '../../lib/errors';
import { t } from '../../lib/i18n';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit() {
    setError('');
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSent(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {sent ? (
        <Card>
          <Body>{t("If an account exists for")}{' '}{email.trim()}{t(", we've sent a link to reset your password. Check your email.")}</Body>
        </Card>
      ) : (
        <>
          <Body muted>{t("Enter your email and we'll send you a link to reset your password.")}</Body>
          <Field
            label={t("Email")}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <ErrorText>{error}</ErrorText>
          <Button title={t("Send reset link")} onPress={onSubmit} loading={busy} />
        </>
      )}
    </Screen>
  );
}
