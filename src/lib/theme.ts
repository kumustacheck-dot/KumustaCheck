import { fs } from './textSize';

// Visual language from the business plan: green "safe" colour scheme, large
// buttons and plain language, so the app is easy for older family members.
export const colors = {
  primary: '#2E7D32',
  primaryDark: '#1B5E20',
  primarySoft: '#E8F3E8',
  primaryHalo: '#D3E9D4',
  background: '#F4F7F3',
  surface: '#FFFFFF',
  text: '#1B2A22',
  textMuted: '#5B6B62',
  border: '#D5E2DA',
  danger: '#D93025',
  dangerSoft: '#FDECEA',
  warning: '#B7791F',
  warningSoft: '#FFF6E0',
  /** Orange "Call" buttons for missed check-ins. */
  call: '#C25A12',
  callSoft: '#FDEBDD',
  black: '#1F1F1F',
  white: '#FFFFFF',
};

/** Text sizes, scaled by the member's Text size setting (Normal / Large / Extra large). */
export const font = {
  small: fs(15),
  body: fs(18),
  large: fs(22),
  title: fs(28),
  huge: fs(34),
};

export const space = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const radius = {
  md: 12,
  lg: 20,
  round: 999,
};

/** Minimum touch target for important actions (larger than the 48dp guideline). */
export const touchTarget = 56;
