import { useState } from 'react';
import { router } from 'expo-router';
import { Body, Button, Card, ErrorText, Field, Screen } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { updateMyMember } from '../../lib/api';
import { friendlyError } from '../../lib/errors';
import { MAX_NICKNAME_LENGTH, nameOf } from '../../lib/names';
import { formatPhone, isValidPhone, toE164 } from '../../lib/phone';

export default function Profile() {
  const { circle, me, members, user } = useCircle();
  const [name, setName] = useState(me.displayName);
  const [nickname, setNickname] = useState(me.nickname ?? '');
  const [phone, setPhone] = useState(formatPhone(me.phoneNumber));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const nick = nickname.replace(/@/g, '').replace(/\s+/g, ' ').trim();
    if (!name.trim()) return setError('Please enter your name.');
    if (!isValidPhone(phone)) return setError('Please enter a valid mobile number, e.g. 0917 123 4567.');
    const taken = members.find((m) => m.uid !== me.uid && nameOf(m).toLowerCase() === nick.toLowerCase());
    if (nick && taken) return setError(`${taken.displayName} already uses "${nick}". Please choose another nickname.`);
    setBusy(true);
    try {
      await updateMyMember(circle.id, me.uid, {
        displayName: name.trim(),
        nickname: nick || null,
        phoneNumber: toE164(phone),
      });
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
        label="Nickname (optional)"
        value={nickname}
        onChangeText={setNickname}
        maxLength={MAX_NICKNAME_LENGTH}
        autoCapitalize="words"
        placeholder="e.g. Lola, Kuya Ben, Mama"
        hint="What your family calls you. The app shows it to your family, and they can mention you with it, like @Lola."
      />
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
