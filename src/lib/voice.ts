/** Phrases that count as "I'm okay" for voice check-in, in English and Filipino. */
const OKAY_PATTERNS = [
  /\bok(ay)?\b/,
  /\bo\.k\.?/,
  /\bi'?m (fine|good|safe|alright|all right)\b/,
  /\bsafe\b/,
  /\bayos\b/,
  /\bmabuti\b/,
  /\bmaayos\b/,
  /\bok(ay)? lang\b/,
];

export function isOkayPhrase(text: string): boolean {
  const t = text.toLowerCase();
  return OKAY_PATTERNS.some((re) => re.test(t));
}
