import { Alert, Linking } from 'react-native';
import { t } from './i18n';

/** Accepts 09171234567, 9171234567, +639171234567 or other +country numbers. */
export function toE164(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('63')) return `+${digits}`;
  if (digits.startsWith('0')) return `+63${digits.slice(1)}`;
  return `+63${digits}`;
}

/** True for a plausible mobile number (PH numbers: +63 followed by 10 digits). */
export function isValidPhone(input: string): boolean {
  const e164 = toE164(input);
  if (e164.startsWith('+63')) return /^\+639\d{9}$/.test(e164);
  return /^\+\d{8,15}$/.test(e164);
}

/** "+639171234567" → "0917 123 4567" for PH numbers. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = /^\+63(9\d{2})(\d{3})(\d{4})$/.exec(e164);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** Opens the phone dialer for a family member. */
export function callMember(member: { displayName: string; phoneNumber?: string | null }) {
  if (!member.phoneNumber) {
    Alert.alert(t("No mobile number"), t("{0} hasn't added a mobile number yet.", [member.displayName]));
    return;
  }
  Linking.openURL(`tel:${member.phoneNumber}`).catch(() =>
    Alert.alert(t("Cannot place call"), t("Please call {0} at {1}.", [member.displayName, formatPhone(member.phoneNumber)])),
  );
}
