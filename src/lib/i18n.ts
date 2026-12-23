// Language setting: English or Tagalog for the whole app. Like the text size,
// the choice is saved in a small file and read when the app starts, so every
// screen is built in the chosen language; changing it restarts the app.
//
// Text in the code is written in English and passed through t(), which looks
// up the Tagalog version in ./i18n/tl.ts. Placeholders: t('Hi {0}', [name]).
// Anything without a translation falls back to the English text.

import { File, Paths } from 'expo-file-system';
import { TL } from './i18n/tl';

export type LanguageId = 'en' | 'tl';

export const LANGUAGES: { id: LanguageId; label: string; native: string }[] = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'tl', label: 'Tagalog', native: 'Tagalog' },
];

const FILE_NAME = 'language.txt';

function readSaved(): LanguageId {
  try {
    const file = new File(Paths.document, FILE_NAME);
    if (!file.exists) return 'en';
    const saved = file.textSync().trim();
    return saved === 'tl' ? 'tl' : 'en';
  } catch {
    return 'en';
  }
}

/** The language the app is running in (fixed until the next start). */
export const currentLanguage: LanguageId = readSaved();
export const isTagalog = currentLanguage === 'tl';

/** Save a new choice; it applies when the app restarts. */
export function saveLanguage(id: LanguageId) {
  const file = new File(Paths.document, FILE_NAME);
  if (!file.exists) file.create();
  file.writeSync(id);
}

/** Translate English UI text; {0}, {1}… are replaced by vars. */
export function t(english: string, vars?: readonly unknown[]): string {
  const text = (isTagalog && TL[english]) || english;
  if (!vars || vars.length === 0) return text;
  return text.replace(/\{(\d+)\}/g, (m, i: string) => {
    const v = vars[Number(i)];
    return v === undefined || v === null ? '' : String(v);
  });
}
