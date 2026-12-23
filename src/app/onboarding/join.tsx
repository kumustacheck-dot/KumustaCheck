import { useState } from 'react';
import { router } from 'expo-router';
import { backToOnboardingStart, useBackHandler } from '../../components/BackButton';
import { Body, Button, Card, ErrorText, Field, Heading, Screen } from '../../components/ui';
import { useProfileForm } from '../../components/ProfileFields';
import { joinCircle } from '../../lib/api';
import { deviceTimezone } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { font, space } from '../../lib/theme';
import { t } from '../../lib/i18n';

export default function JoinCircle() {
  useBackHandler(backToOnboardingStart);
  const profile = useProfileForm();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onJoin() {
    setError('');
    setBusy(true);
    try {
      const me = await profile.submit();
      if ('error' in me) {
        setError(me.error);
        setBusy(false);
        return;
      }
      await joinCircle({ code, ...me.value, timezone: deviceTimezone() });
      // The session picks up the circle and opens the Home dashboard.
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>
        {t("Ask the family member who set up KumustaCheck for the 6-character invite code. They'll find it under More → Family circle.")}
      </Body>
      <Field
        label={t("Invite code")}
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
        placeholder={t("e.g. K7M2QX")}
        style={{ fontSize: font.title, letterSpacing: 6, textAlign: 'center', fontWeight: '700' }}
      />
      {profile.fields}
      <ErrorText>{error}</ErrorText>
      <Button title={t("Join family circle")} icon="enter" onPress={onJoin} loading={busy} disabled={code.trim().length !== 6} />

      <Card style={{ marginTop: space.lg }}>
        <Heading>{t("No code yet?")}</Heading>
        <Body muted>{t("If you're the first in your family on KumustaCheck, create the circle and share its code with them.")}</Body>
        <Button
          title={t("Create a Family Circle instead")}
          icon="people"
          variant="secondary"
          disabled={busy}
          onPress={() => router.replace('/onboarding/create')}
        />
      </Card>
    </Screen>
  );
}
