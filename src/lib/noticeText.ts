// Shortens notifications saved before the short wording (2026-12-23), when
// they are shown: full names become the nickname or first name, and a
// second line that only repeats the title is dropped. New notifications are
// already written short (see api.ts, sweep.ts, background.ts).
import { shortName } from './names';
import type { Member } from './types';

type Text = { title: string; body: string };

/** Second lines that add nothing to their title or the card's buttons. */
const REDUNDANT = new Set([
  'Checked in today.',
  'The missed check-in has been followed up.',
  'Maybe call to see how they are.',
  'Tap to see where.',
  'Tap to see where they are.',
  'Tap to see it.',
  'Tap to see the family.',
  'Tap to see the family. You can ask for their location if you\'re worried.',
  'Tap to see your family circle.',
  'Tap to see who is in your circle.',
  'The SOS is over.',
  'You can call instead.',
  'You can call them instead.',
  'You can ask for it or call.',
  'Live location is off.',
  'Arrived safely.',
  "You'll be told when they arrive.",
  'Their live location is no longer shown.',
  'Their location is no longer shown. You can ask for it or call them.',
  'No one has marked them safe yet. Please call now.',
]);

type Rule = { title: RegExp; body?: RegExp; make: (t: string[], b: string[], name: (full: string) => string) => Text };

// Old long wording → short wording. `t` and `b` are the title and body matches.
const RULES: Rule[] = [
  {
    title: /^(.+) hasn't checked in today$/,
    body: /check-in time was (.+?)\. Please call/,
    make: (t, b, name) => ({ title: `${name(t[1])} hasn't checked in today`, body: `Was due at ${b[1]}.` }),
  },
  {
    title: /^⚠️ Still no word from (.+)$/,
    body: /no one has followed up/,
    make: (t, _b, name) => ({ title: `⚠️ Still no word from ${name(t[1])}`, body: 'No one has followed up yet.' }),
  },
  { title: /^(.+) is okay ✅$/, make: (t, _b, name) => ({ title: `${name(t[1])} is okay ✅`, body: '' }) },
  {
    title: /^(.+) checked on (.+)$/,
    body: /followed up on/,
    make: (t, _b, name) => ({ title: `${name(t[1])} checked on ${name(t[2])}`, body: '' }),
  },
  {
    title: /^(.+) has checked in late 3 days in a row$/,
    make: (t, _b, name) => ({ title: `${name(t[1])} checked in late 3 days in a row`, body: '' }),
  },
  {
    title: /^🚨 SOS from (.+)$/,
    body: /needs help(?: near (.+?))?\./,
    make: (t, b, name) => ({ title: `🚨 SOS from ${name(t[1])}`, body: b[1] ? `Needs help near ${b[1]}.` : 'Please call now.' }),
  },
  {
    title: /^SOS resolved$/,
    body: /^(.+) says they're safe now\.$/,
    make: (_t, b, name) => ({ title: `✅ ${name(b[1])} is safe now`, body: '' }),
  },
  {
    title: /^SOS resolved$/,
    body: /^(.+) marked (.+) as safe\.$/,
    make: (_t, b, name) => ({ title: `✅ ${name(b[2])} is safe now`, body: `Marked safe by ${name(b[1])}.` }),
  },
  {
    title: /^(.+) is feeling (.+) today (\S+)$/,
    make: (t, _b, name) => ({ title: `${t[3]} ${name(t[1])} is feeling ${t[2]} today`, body: '' }),
  },
  {
    title: /^📍 (.+) shared their location$/,
    body: /^(.*)$/,
    // Keeps "Near X"; the "Tap to see…" part is removed below.
    make: (t, b, name) => ({ title: `📍 ${name(t[1])} shared a location`, body: b[1] }),
  },
  {
    title: /^(.+) is on the way 🚗$/,
    body: /is heading to (.+?)\./,
    make: (t, b, name) => ({ title: `🚗 ${name(t[1])} is on the way to ${b[1]}`, body: '' }),
  },
  {
    title: /^(.+) arrived safely ✅$/,
    body: /has arrived at (.+)\.$/,
    make: (t, b, name) => ({ title: `✅ ${name(t[1])} arrived at ${b[1]}`, body: '' }),
  },
  {
    title: /^(.+) stopped sharing their (live )?location$/,
    make: (t, _b, name) => ({ title: `${name(t[1])} stopped ${t[2] ? 'live location' : 'sharing location'}`, body: '' }),
  },
  {
    title: /^New family member$/,
    body: /^(.+) joined your family circle\.$/,
    make: (_t, b, name) => ({ title: `👋 ${name(b[1])} joined the family`, body: '' }),
  },
  {
    title: /^Routine done ✔️$/,
    body: /^(.+) completed "(.+)"\.$/,
    make: (_t, b, name) => ({ title: `✔️ ${name(b[1])} finished "${b[2]}"`, body: '' }),
  },
  {
    title: /^📷 (.+) shared a Kumusta Moment$/,
    make: (t, _b, name) => ({ title: `📷 ${name(t[1])} shared a photo`, body: '' }),
  },
  {
    title: /^(.+) asked for your location$/,
    make: (t, _b, name) => ({ title: `📍 ${name(t[1])} asked where you are`, body: 'Share it once, or decline.' }),
  },
  {
    title: /^Your family has been notified$/,
    make: () => ({ title: 'Your family was told you missed your check-in', body: 'Tap "I\'m Okay" to let them know you\'re safe.' }),
  },
];

// Plain ranges (not \p{...}) so every JavaScript engine on phones understands it.
const EMOJI = /\s*[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{231A}-\u{23FF}]\uFE0F?\s*/gu;

function withoutEmoji(text: string): string {
  return text.replace(EMOJI, ' ').replace(/\s+/g, ' ').trim();
}

/** The words to show for a notification: short, with no line that repeats the title. */
export function tidyNotice(n: Text, members: Pick<Member, 'displayName' | 'nickname'>[]): Text {
  // A full name from an old notice → that member's nickname, or their first name.
  const name = (full: string) => shortName(members.find((m) => m.displayName === full) ?? { displayName: full });
  let out: Text = { title: n.title, body: n.body ?? '' };
  for (const rule of RULES) {
    const t = rule.title.exec(n.title);
    if (!t) continue;
    const b = rule.body ? rule.body.exec(out.body) : [];
    if (!b) continue;
    out = rule.make([...t], [...b], name);
    break;
  }
  // Old "Near X. Tap to see where they are." keeps just the place.
  out.body = out.body.replace(/\s*Tap to see where( they are)?\.$/, '').trim();
  if (REDUNDANT.has(out.body)) out.body = '';
  // The card already has an icon, so emojis in old titles are dropped.
  out.title = withoutEmoji(out.title);
  out.body = withoutEmoji(out.body);
  return out;
}
