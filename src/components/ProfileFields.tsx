import { useState } from 'react';
import { Field } from './ui';
import { TimeField } from './TimeField';
import { useSession } from '../context/SessionContext';
import { saveProfile } from '../lib/api';
import { DEFAULT_CHECK_IN_TIME } from '../lib/dates';
import { formatPhone, isValidPhone, toE164 } from '../lib/phone';
import { t } from '../lib/i18n';

export interface ProfileInput {
  displayName: string;
  phoneNumber: string;
  checkInTime: string;
}

/**
 * Name, mobile number and daily check-in time: asked on both the Create and
 * Join screens, since every member needs them.
 */
export function useProfileForm() {
  const { user, profile } = useSession();
  const [name, setName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [phone, setPhone] = useState(formatPhone(profile?.phoneNumber ?? user?.phoneNumber ?? ''));
  const [time, setTime] = useState(DEFAULT_CHECK_IN_TIME);

  /** Checks the fields and saves the profile. Returns an error message, or the values. */
  async function submit(): Promise<{ error: string } | { value: ProfileInput }> {
    if (!user) return { error: t("Please sign in again.") };
    if (!name.trim()) return { error: t("Please enter your name so your family knows who you are.") };
    if (!isValidPhone(phone)) {
      return { error: t("Please enter your mobile number, e.g. 0917 123 4567, so your family can call you.") };
    }
    const phoneNumber = toE164(phone);
    await saveProfile(user.uid, { displayName: name.trim(), email: user.email ?? null, phoneNumber });
    return { value: { displayName: name.trim(), phoneNumber, checkInTime: time } };
  }

  const fields = (
    <>
      <Field label={t("Your name")} value={name} onChangeText={setName} placeholder={t("e.g. Lola Nena")} autoComplete="name" />
      <Field
        label={t("Mobile number")}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="0917 123 4567"
        hint={t("So your family can call you from the app.")}
      />
      <TimeField
        label={t("Daily check-in time")}
        value={time}
        onChange={setTime}
        hint={t("You'll get a reminder at this time. You can change it later.")}
      />
    </>
  );

  return { fields, submit };
}
