import type { Member } from './types';

export const MAX_NICKNAME_LENGTH = 30;

/** The name the family calls this member: their nickname if they set one, else their name. */
export function nameOf(member: Pick<Member, 'displayName' | 'nickname'>): string {
  return member.nickname?.trim() || member.displayName;
}

// Words that come before a name ("Lola Nena", "Kuya Ben"): keep them with the name.
const TITLES = new Set(['lola', 'lolo', 'kuya', 'ate', 'tita', 'tito', 'tiya', 'tiyo', 'nanay', 'tatay', 'mama', 'papa', 'inay', 'itay', 'manang', 'manong', 'dr.', 'mr.', 'ms.', 'mrs.', 'sir', "ma'am"]);

/**
 * A short name for notifications: the nickname if set, else the first name
 * ("Precious Nicole Faner" → "Precious", "Lola Nena Cruz" → "Lola Nena").
 */
export function shortName(member: { displayName?: string | null; nickname?: string | null }): string {
  const nick = member.nickname?.trim();
  if (nick) return nick;
  const words = (member.displayName ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'Someone';
  return TITLES.has(words[0].toLowerCase()) && words[1] ? `${words[0]} ${words[1]}` : words[0];
}
