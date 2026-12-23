import { t } from './i18n';
/** Turns Firebase error codes into plain-language messages. */
export function friendlyError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const message = (e as { message?: string })?.message ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': t("That email address doesn't look right."),
    'auth/missing-password': t("Please enter your password."),
    'auth/weak-password': t("Please use a password with at least 6 characters."),
    'auth/email-already-in-use': t("An account with this email already exists. Try signing in."),
    'auth/invalid-credential': t("Wrong email or password."),
    'auth/wrong-password': t("Wrong email or password."),
    'auth/user-not-found': t("No account found with that email."),
    'auth/too-many-requests': t("Too many attempts. Please wait a moment and try again."),
    'auth/network-request-failed': t("No internet connection. Please try again."),
    'auth/invalid-phone-number': t("Please enter a valid mobile number, e.g. 0917 123 4567."),
    'auth/invalid-verification-code': t("That code is incorrect. Please check the SMS and try again."),
    'auth/session-expired': t("The code expired. Please request a new one."),
    'auth/operation-not-allowed': t("This sign-in method isn't turned on yet in Firebase."),
    'firestore/permission-denied': t("You don't have permission to do that."),
    'firestore/unavailable': t("Can't reach the server. Please check your internet connection."),
  };
  return map[code] ?? (message.replace(/^\[[^\]]+\]\s*/, '') || t("Something went wrong. Please try again."));
}
