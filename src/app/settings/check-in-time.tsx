import { useState } from 'react';
import { router } from 'expo-router';
import { Body, Button, ErrorText, Screen } from '../../components/ui';
import { TimeField } from '../../components/TimeField';
import { useCircle } from '../../context/SessionContext';
import { updateMyMember } from '../../lib/api';
import { deviceTimezone } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { MISSED_GRACE_MINUTES } from '../../lib/status';
import { t } from '../../lib/i18n';

export default function CheckInTime() {
  const { circle, me } = useCircle();
  const [time, setTime] = useState(me.checkInTime);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    try {
      // Also refresh the time zone in case the member has travelled.
      await updateMyMember(circle.id, me.uid, { checkInTime: time, timezone: deviceTimezone() });
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TimeField label={t("Daily check-in time")} value={time} onChange={setTime} />
      <Body muted>
        {t("You'll get a reminder at this time each day. If you haven't checked in")}{' '}{MISSED_GRACE_MINUTES} {t("minutes later, your family will be notified so someone can check on you.")}
      </Body>
      <ErrorText>{error}</ErrorText>
      <Button title={t("Save")} onPress={save} loading={busy} />
    </Screen>
  );
}
