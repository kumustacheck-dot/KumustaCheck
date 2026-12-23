import { useState } from 'react';
import { backToOnboardingStart, useBackHandler } from '../../components/BackButton';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { useProfileForm } from '../../components/ProfileFields';
import { createCircle } from '../../lib/api';
import { deviceTimezone } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { PLANS } from '../../lib/plans';
import { t } from '../../lib/i18n';

export default function CreateCircle() {
  useBackHandler(backToOnboardingStart);
  const profile = useProfileForm();
  const [circleName, setCircleName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onCreate() {
    setError('');
    if (!circleName.trim()) return setError(t("Please give your family circle a name."));
    setBusy(true);
    try {
      const me = await profile.submit();
      if ('error' in me) {
        setError(me.error);
        setBusy(false);
        return;
      }
      await createCircle({ name: circleName.trim(), ...me.value, timezone: deviceTimezone() });
      // The session picks up the new circle and opens the Home dashboard.
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>
        {t("You'll get an invite code to share with your family. The Free plan has room for")}{' '}{PLANS.free.maxMembers} {t("members. You can switch plans later for a bigger circle.")}
      </Body>
      <Field
        label={t("Family circle name")}
        value={circleName}
        onChangeText={setCircleName}
        placeholder={t("e.g. Santos Family")}
        autoCapitalize="words"
      />
      {profile.fields}
      <ErrorText>{error}</ErrorText>
      <Button title={t("Create circle")} icon="people" onPress={onCreate} loading={busy} />
    </Screen>
  );
}
