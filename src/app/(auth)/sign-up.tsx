import { useState } from 'react';
import { createUserWithEmailAndPassword, updateProfile } from '@react-native-firebase/auth';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { auth } from '../../lib/firebase';
import { saveProfile } from '../../lib/api';
import { isValidPhone, toE164 } from '../../lib/phone';
import { friendlyError } from '../../lib/errors';
import { t } from '../../lib/i18n';

export default function SignUp() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit() {
    setError('');
    if (!name.trim()) return setError(t("Please enter your name."));
    if (!isValidPhone(phone)) return setError(t("Please enter your mobile number, e.g. 0917 123 4567, so your family can call you."));
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name.trim() });
      await saveProfile(cred.user.uid, { displayName: name.trim(), email: cred.user.email, phoneNumber: toE164(phone) });
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>{t("Create your account, then start or join your family circle.")}</Body>
      <Field label={t("Your name")} value={name} onChangeText={setName} autoComplete="name" placeholder={t("e.g. Maria Santos")} />
      <Field
        label={t("Mobile number")}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder="0917 123 4567"
        hint={t("Your family's Call buttons will dial this number.")}
      />
      <Field
        label={t("Email")}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <Field
        label={t("Password")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint={t("At least 6 characters.")}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={t("Create account")} onPress={onSubmit} loading={busy} />
    </Screen>
  );
}
