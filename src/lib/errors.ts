/** Turns Firebase error codes into plain-language messages. */
export function friendlyError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const message = (e as { message?: string })?.message ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': 'That email address doesn\'t look right.',
    'auth/missing-password': 'Please enter your password.',
    'auth/weak-password': 'Please use a password with at least 6 characters.',
    'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'No account found with that email.',
    'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'auth/network-request-failed': 'No internet connection. Please try again.',
    'auth/invalid-phone-number': 'Please enter a valid mobile number, e.g. 0917 123 4567.',
    'auth/invalid-verification-code': 'That code is incorrect. Please check the SMS and try again.',
    'auth/session-expired': 'The code expired. Please request a new one.',
    'auth/operation-not-allowed': 'This sign-in method isn\'t turned on yet in Firebase.',
    'functions/not-found': 'That invite code wasn\'t found. Please check it and try again.',
    'functions/resource-exhausted': message || 'This family circle is full on its current plan.',
    'functions/failed-precondition': message || 'That can\'t be done right now.',
    'functions/permission-denied': message || 'You don\'t have permission to do that.',
    'functions/invalid-argument': message || 'Some details are missing or invalid.',
    'functions/unavailable': 'Can\'t reach the server. Please check your internet connection.',
    'firestore/permission-denied': 'You don\'t have permission to do that.',
    'firestore/unavailable': 'Can\'t reach the server. Please check your internet connection.',
  };
  return map[code] ?? (message.replace(/^\[[^\]]+\]\s*/, '') || 'Something went wrong. Please try again.');
}
