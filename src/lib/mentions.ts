import { nameOf } from './names';
import type { Member, Mention } from './types';

/** At most this many people can be mentioned in one update or comment. */
export const MAX_MENTIONS = 20;

// A letter or digit right after "@Name" means it is a longer word ("@Ben" in "@Benny").
const WORD_CHAR = /[A-Za-z0-9À-ɏ]/;

function isTokenAt(text: string, token: string, index: number): boolean {
  return text.startsWith(token, index) && !WORD_CHAR.test(text[index + token.length] ?? '');
}

function hasToken(text: string, token: string): boolean {
  for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) {
    if (isTokenAt(text, token, i)) return true;
  }
  return false;
}

/** Family members (other than me) named as "@Nickname" or "@Name" in the text. */
export function findMentions(text: string, members: Member[], myUid: string): Mention[] {
  const found: Mention[] = [];
  for (const m of members) {
    if (m.uid === myUid) continue;
    const name = [nameOf(m), m.displayName].find((n) => hasToken(text, `@${n}`));
    if (name) found.push({ uid: m.uid, name });
  }
  return found.slice(0, MAX_MENTIONS);
}

/** True if the text mentions "@Name" (as a whole name). */
export function hasMention(text: string, name: string): boolean {
  return hasToken(text, `@${name}`);
}

/** Adds "@Name " at the end of the text. */
export function insertMention(text: string, name: string): string {
  const gap = text && !/\s$/.test(text) ? ' ' : '';
  return `${text}${gap}@${name} `;
}

/** Takes every "@Name" (and the space after it) out of the text. */
export function removeMention(text: string, name: string): string {
  const token = `@${name}`;
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '@' && isTokenAt(text, token, i)) {
      i += token.length;
      if (text[i] === ' ') i++;
      continue;
    }
    out += text[i];
    i++;
  }
  return out;
}

/** Splits text into plain parts and "@Name" parts, so mentions can be highlighted. */
export function splitMentions(text: string, mentions: Mention[] | undefined): { text: string; mention: boolean }[] {
  if (!mentions?.length) return [{ text, mention: false }];
  // Longest first, so "@Lola Nena" wins over "@Lola".
  const tokens = [...new Set(mentions.map((m) => `@${m.name}`))].sort((a, b) => b.length - a.length);
  const parts: { text: string; mention: boolean }[] = [];
  let plainStart = 0;
  let i = 0;
  while (i < text.length) {
    const token = text[i] === '@' ? tokens.find((t) => isTokenAt(text, t, i)) : undefined;
    if (!token) {
      i++;
      continue;
    }
    if (i > plainStart) parts.push({ text: text.slice(plainStart, i), mention: false });
    parts.push({ text: token, mention: true });
    i += token.length;
    plainStart = i;
  }
  if (plainStart < text.length) parts.push({ text: text.slice(plainStart), mention: false });
  return parts;
}
