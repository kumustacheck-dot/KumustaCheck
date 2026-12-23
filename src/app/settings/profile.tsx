import { useState } from 'react';
import { router } from 'expo-router';
import { Body, Button, Card, ErrorText, Field, Screen } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { updateMyMember } from '../../lib/api';
import { friendlyError } from '../../lib/errors';
import { MAX_NICKNAME_LENGTH, nameOf } from '../../lib/names';
import { formatPhone, isValidPhone, toE164 } from '../../lib/phone';
import { t } from '../../lib/i18n';

export default function Profile() {
  const { circle, me, members, user } = useCircle();
  const [name, setName] = useState(me.displayName);
  const [nickname, setNickname] = useState(me.nickname ?? '');
  const [phone, setPhone] = useState(formatPhone(me.phoneNumber));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const nick = nickname.replace(/@/g, '').replace(/\s+/g, ' ').trim();
    if (!name.trim()) return setError(t("Please enter your name."));
    if (!isValidPhone(phone)) return setError(t("Please enter a valid mobile number, e.g. 0917 123 4567."));
    const taken = members.find((m) => m.uid !== me.uid && nameOf(m).toLowerCase() === nick.toLowerCase());
    if (nick && taken) return setError(t("{0} already uses \"{1}\". Please choose another nickname.", [taken.displayName, nick]));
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
      <Field label={t("Your name")} value={name} onChangeText={setName} autoComplete="name" />
      <Field
        label={t("Nickname (optional)")}
        value={nickname}
        onChangeText={setNickname}
        maxLength={MAX_NICKNAME_LENGTH}
        autoCapitalize="words"
        placeholder={t("e.g. Lola, Kuya Ben, Mama")}
        hint={t("What your family calls you. The app shows it to your family, and they can mention you with it, like @Lola.")}
      />
      <Field
        label={t("Mobile number")}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="0917 123 4567"
        hint={t("Your family's Call buttons dial this number.")}
      />
      <Card>
        {user.email ? <Body>{t("Email:")}{' '}{user.email}</Body> : null}
        <Body muted>{t("Signed in with")}{' '}{user.providerData.map((p) => providerName(p.providerId)).join(', ') || 'email'}</Body>
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title={t("Save")} onPress={save} loading={busy} />
    </Screen>
  );
}

function providerName(id: string): string {
  return id === 'google.com' ? t("Google") : id === 'phone' ? t("phone number") : id === 'password' ? 'email' : id;
}
