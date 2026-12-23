// Text size setting: smaller for more on screen, bigger for older family members. The choice is saved in a
// tiny file on the phone and read synchronously when the app starts, so every
// screen (and every style sheet) is built at the chosen size from the first
// frame. Changing it restarts the app.
//
// This module must not import theme.ts: theme.ts imports it.

import { File, Paths } from 'expo-file-system';

export type TextSizeId = 'small' | 'normal' | 'large' | 'xlarge';

export const TEXT_SIZES: { id: TextSizeId; label: string; tagalog: string; scale: number }[] = [
  { id: 'small', label: 'Small', tagalog: 'Maliit', scale: 0.88 },
  { id: 'normal', label: 'Normal', tagalog: 'Karaniwan', scale: 1 },
  { id: 'large', label: 'Large', tagalog: 'Malaki', scale: 1.15 },
  { id: 'xlarge', label: 'Extra large', tagalog: 'Pinakamalaki', scale: 1.3 },
];

const FILE_NAME = 'text-size.txt';

function readSaved(): TextSizeId {
  try {
    const file = new File(Paths.document, FILE_NAME);
    if (!file.exists) return 'normal';
    const saved = file.textSync().trim();
    return TEXT_SIZES.some((s) => s.id === saved) ? (saved as TextSizeId) : 'normal';
  } catch {
    return 'normal';
  }
}

/** The size the app is running with (fixed until the next start). */
export const currentTextSize: TextSizeId = readSaved();
export const textScale = TEXT_SIZES.find((s) => s.id === currentTextSize)!.scale;

/** A font size (or line height) at the chosen text size. */
export function fs(size: number): number {
  return Math.round(size * textScale);
}

/** Save a new choice; it applies when the app restarts. */
export function saveTextSize(id: TextSizeId) {
  const file = new File(Paths.document, FILE_NAME);
  if (!file.exists) file.create();
  file.writeSync(id);
}
