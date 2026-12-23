import { doc, serverTimestamp, updateDoc } from '@react-native-firebase/firestore';
import { db } from './firebase';
import { notify, othersIn } from './notify';
import type { Member, MemberStatus } from './types';
import { t } from './i18n';

/** A status is shown for this long, then treated as out of date. */
export const STATUS_MAX_AGE_HOURS = 12;

/** Quick choices on the status sheet (the member's saved places are offered too). */
export const AT_PRESETS = [t("Home"), t("School"), t("Work"), t("Church"), t("the market"), t("the hospital")];
export const HEADING_PRESETS = [t("Home"), t("School"), t("Work"), t("Lola's house"), t("the mall")];

/** The member's status if it is recent enough to show. */
export function activeStatus(member: Pick<Member, 'status'>, now = Date.now()): MemberStatus | null {
  const s = member.status;
  if (!s?.text) return null;
  const at = s.at?.toMillis() ?? now; // just set: server time not back yet
  return now - at <= STATUS_MAX_AGE_HOURS * 3600 * 1000 ? s : null;
}

/** "At School" / "Heading to Lola's house". */
export function statusLabel(s: Pick<MemberStatus, 'kind' | 'text'>): string {
  const text = s.text.trim();
  return s.kind === 'at' ? t("At {0}", [text]) : t("Heading to {0}", [text]);
}

/** Sets (or clears, with null) the member's status and tells the rest of the family. */
export async function setMyStatus(circleId: string, me: Member, status: { kind: MemberStatus['kind']; text: string } | null) {
  const text = status?.text.trim().slice(0, 60) ?? '';
  await updateDoc(doc(db, 'circles', circleId, 'members', me.uid), {
    status: status && text ? { kind: status.kind, text, at: serverTimestamp() } : null,
  });
  if (!status || !text) return;
  try {
    await notify(circleId, await othersIn(circleId, me.uid), {
      type: 'status',
      title: status.kind === 'at' ? t("{0} is at {1}", [me.displayName, text]) : t("{0} is heading to {1}", [me.displayName, text]),
      body: status.kind === 'at' ? t("Tap to see the family.") : t("Tap to see the family. You can ask for their location if you're worried."),
      url: '/location',
      subjectUid: me.uid,
    });
  } catch (e) {
    console.warn('Notification failed', e);
  }
}
