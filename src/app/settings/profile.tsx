import { useState } from 'react';
import { router } from 'expo-router';
import { Body, Button, Card, ErrorText, Field, Screen } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { updateMyMember } from '../../lib/api';
import { friendlyError } from '../../lib/errors';
import { formatPhone, isValidPhone, toE164 } from '../../lib/phone';

export default function Profile() {
  const { circle, me, user } = useCircle();
  const [name, setName] = useState(me.displayName);
  const [phone, setPhone] = useState(formatPhone(me.phoneNumber));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) return setError('Please enter your name.');
    if (!isValidPhone(phone)) return setError('Please enter a valid mobile number, e.g. 0917 123 4567.');
    setBusy(true);
    try {
      await updateMyMember(circle.id, me.uid, { displayName: name.trim(), phoneNumber: toE164(phone) });
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="0917 123 4567"
        hint="Your family's Call buttons dial this number."
      />
      <Card>
        {user.email ? <Body>Email: {user.email}</Body> : null}
        <Body muted>Signed in with {user.providerData.map((p) => providerName(p.providerId)).join(', ') || 'email'}</Body>
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
    </Screen>
  );
}

function providerName(id: string): string {
  return id === 'google.com' ? 'Google' : id === 'phone' ? 'phone number' : id === 'password' ? 'email' : id;
}
