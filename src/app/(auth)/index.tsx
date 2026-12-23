import { useState } from 'react';
import { Text, View } from 'react-native';
import { Link } from 'expo-router';
import { signInWithEmailAndPassword } from '@react-native-firebase/auth';
import { Logo } from '../../components/Splash';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { auth } from '../../lib/firebase';
import { friendlyError } from '../../lib/errors';
import { signInWithGoogle } from '../../lib/googleSignIn';
import { colors, font, space } from '../../lib/theme';
import { t } from '../../lib/i18n';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState('');

  async function onEmail() {
    setError('');
    setBusy('email');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function onGoogle() {
    setError('');
    setBusy('google');
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={{ justifyContent: 'center', gap: space.lg }}>
      <View style={{ alignItems: 'center', gap: space.sm, marginBottom: space.md }}>
        <Logo />
        <Body muted style={{ textAlign: 'center' }}>{t("A daily \"I'm Okay\" for the whole family.")}</Body>
      </View>

      <Field
        label={t("Email")}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder={t("you@example.com")}
      />
      <Field
        label={t("Password")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={onEmail}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={t("Sign in")} onPress={onEmail} loading={busy === 'email'} disabled={busy != null} />

      <Link href="/forgot-password" style={{ alignSelf: 'center', color: colors.primaryDark, fontSize: font.body }}>
        {t("Forgot password?")}
      </Link>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Body muted>or</Body>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>

      <Button
        title={t("Continue with Google")}
        icon="logo-google"
        variant="secondary"
        onPress={onGoogle}
        loading={busy === 'google'}
        disabled={busy != null}
      />
      <Link href="/phone" asChild>
        <Button title={t("Continue with phone number")} icon="call" variant="secondary" onPress={() => {}} />
      </Link>

      <Link href="/sign-up" style={{ alignSelf: 'center', marginTop: space.sm }}>
        <Text style={{ fontSize: font.body, color: colors.text }}>
          {t("New here?")}{' '}<Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{t("Create an account")}</Text>
        </Text>
      </Link>
    </Screen>
  );
}
