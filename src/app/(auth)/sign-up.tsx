import { useState } from 'react';
import { createUserWithEmailAndPassword, updateProfile } from '@react-native-firebase/auth';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { auth } from '../../lib/firebase';
import { saveProfile } from '../../lib/api';
import { isValidPhone, toE164 } from '../../lib/phone';
import { friendlyError } from '../../lib/errors';

export default function SignUp() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit() {
    setError('');
    if (!name.trim()) return setError('Please enter your name.');
    if (!isValidPhone(phone)) return setError('Please enter your mobile number, e.g. 0917 123 4567, so your family can call you.');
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
      <Body muted>Create your account, then start or join your family circle.</Body>
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" placeholder="e.g. Maria Santos" />
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder="0917 123 4567"
        hint="Your family's Call buttons will dial this number."
      />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint="At least 6 characters."
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Create account" onPress={onSubmit} loading={busy} />
    </Screen>
  );
}
