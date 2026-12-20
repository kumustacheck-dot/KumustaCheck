import type { Member } from './types';

export const MAX_NICKNAME_LENGTH = 30;

/** The name the family calls this member: their nickname if they set one, else their name. */
export function nameOf(member: Pick<Member, 'displayName' | 'nickname'>): string {
  return member.nickname?.trim() || member.displayName;
}
