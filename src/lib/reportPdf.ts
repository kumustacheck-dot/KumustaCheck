// Activity reports as PDF files (Family Premium): one for a single member, or
// one for the whole family (a summary page, then a page per member).
// The PDF is drawn from HTML by expo-print and handed to the share sheet, where
// it can be saved to the phone, Google Drive, or sent in a chat.

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { feelingById } from './feelings';
import { nameOf } from './names';
import { formatMinutes, monthDates, monthLabel, type FamilyReport, type MemberReport } from './reports';

const GREEN = '#2E7D32';
const GREEN_SOFT = '#E8F3E8';
const MUTED = '#5B6B62';

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`);

const STYLE = `
  @page { size: A4; margin: 14mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, 'Segoe UI', Arial, sans-serif; color: #1B2A22; font-size: 11pt; margin: 0; }
  .page { page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  header { border-bottom: 3px solid ${GREEN}; padding-bottom: 6px; margin-bottom: 12px; }
  .brand { color: ${GREEN}; font-weight: 800; font-size: 11pt; letter-spacing: .5px; }
  h1 { font-size: 22pt; margin: 4px 0 2px; }
  h2 { font-size: 13pt; margin: 14px 0 6px; color: ${GREEN}; }
  .sub { color: ${MUTED}; font-size: 11pt; }
  .tiles { display: flex; gap: 10px; flex-wrap: wrap; }
  .tile { flex: 1 1 22%; background: ${GREEN_SOFT}; border-radius: 10px; padding: 10px 12px; }
  .tile .v { font-size: 20pt; font-weight: 800; }
  .tile .l { color: ${MUTED}; font-size: 10pt; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #D5E2DA; font-size: 11pt; vertical-align: top; }
  th { color: ${MUTED}; font-weight: 600; font-size: 10pt; }
  .num { text-align: right; }
  .bar { height: 8px; background: ${GREEN_SOFT}; border-radius: 4px; overflow: hidden; }
  .bar > div { height: 100%; background: ${GREEN}; }
  .chips span { display: inline-block; background: ${GREEN_SOFT}; border-radius: 14px; padding: 3px 10px; margin: 0 6px 6px 0; }
  .cal { table-layout: fixed; }
  .cal th { text-align: center; }
  .cal td { text-align: center; height: 36px; border: 1px solid #E3ECE6; font-size: 9pt; color: ${MUTED}; }
  .cal td .e { display: block; font-size: 14pt; line-height: 1.15; }
  .note { color: ${MUTED}; }
  footer { page-break-inside: avoid; break-inside: avoid; margin-top: 16px; color: ${MUTED}; font-size: 9pt; }
`;

function head(title: string, subtitle: string): string {
  return `<header><div class="brand">KumustaCheck · Activity report</div><h1>${esc(title)}</h1><div class="sub">${esc(subtitle)}</div></header>`;
}

function tile(value: string | number, label: string): string {
  return `<div class="tile"><div class="v">${esc(String(value))}</div><div class="l">${esc(label)}</div></div>`;
}

/** The month as a small calendar with the member's feeling on each day. */
function feelingCalendar(month: string, r: MemberReport): string {
  const byDate = new Map(r.journal.map((j) => [j.date, j]));
  const dates = monthDates(month);
  const lead = (new Date(`${month}-01T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells: string[] = Array.from({ length: lead }, () => '<td></td>');
  for (const d of dates) {
    const f = feelingById(byDate.get(d)?.feeling);
    cells.push(`<td>${Number(d.slice(8))}<span class="e">${f ? f.emoji : '&nbsp;'}</span></td>`);
  }
  while (cells.length % 7) cells.push('<td></td>');
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<th>${d}</th>`).join('');
  return `<table class="cal"><tr>${days}</tr>${rows.join('')}</table>`;
}

function memberPage(month: string, r: MemberReport, circleName: string): string {
  const name = nameOf(r.member);
  const subtitle = `${circleName} · ${monthLabel(month)}${r.member.nickname ? ` · ${r.member.displayName}` : ''}`;
  const details: [string, string][] = [
    ['Usual check-in time', r.averageMinutes !== null ? formatMinutes(r.averageMinutes) : '—'],
    ['Best streak', `${r.longestStreak} day${r.longestStreak === 1 ? '' : 's'}`],
    ['Checked in by voice', String(r.voice)],
    ['SOS alerts sent', String(r.sos)],
    ['Kumusta Moments shared', String(r.moments)],
    ['Routines done', String(r.routines)],
    ['Safe arrivals', String(r.arrivals)],
  ];
  const top = r.feelings[0];
  const notes = r.journal.filter((j) => j.note);
  return `<section class="page">
    ${head(`${name}'s report`, subtitle)}
    <div class="tiles">
      ${tile(pct(r.rate), 'Checked in')}
      ${tile(r.onTime, 'On time')}
      ${tile(r.late, 'Late')}
      ${tile(r.missed, 'Missed')}
    </div>
    <h2>Check-ins and activity</h2>
    <table>${details.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num"><b>${esc(v)}</b></td></tr>`).join('')}</table>
    <h2>Feelings</h2>
    ${
      top
        ? `<p>Most often: <b>${top.feeling.emoji} ${esc(top.feeling.label)}</b> (${top.count} of ${r.journal.length} day${r.journal.length === 1 ? '' : 's'} shared)</p>
           <div class="chips">${r.feelings.map((f) => `<span>${f.feeling.emoji} ${esc(f.feeling.label)} × ${f.count}</span>`).join('')}</div>
           ${feelingCalendar(month, r)}`
        : '<p class="note">No feelings shared this month.</p>'
    }
    ${
      notes.length
        ? `<h2>Journal notes</h2><table>${notes
            .map((j) => {
              const f = feelingById(j.feeling);
              const day = new Date(`${j.date}T12:00:00Z`).toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
              return `<tr><td style="width:22%">${esc(day)}</td><td style="width:8%">${f ? f.emoji : ''}</td><td>${esc(j.note ?? '')}</td></tr>`;
            })
            .join('')}</table>`
        : ''
    }
    <footer>"Late" means more than an hour after the member's check-in time. The report covers each member from the day they joined.<br/>
    KumustaCheck is a family notification tool, not an emergency or medical service.</footer>
  </section>`;
}

function familyPage(r: FamilyReport, circleName: string, smsCount: number): string {
  const rows = r.members
    .map((m) => {
      const top = m.feelings[0];
      return `<tr>
        <td><b>${esc(nameOf(m.member))}</b></td>
        <td style="width:22%"><div class="bar"><div style="width:${Math.round((m.rate ?? 0) * 100)}%"></div></div></td>
        <td class="num">${pct(m.rate)}</td>
        <td class="num">${m.onTime}</td><td class="num">${m.late}</td><td class="num">${m.missed}</td>
        <td>${top ? `${top.feeling.emoji} ${esc(top.feeling.label)}` : '—'}</td>
      </tr>`;
    })
    .join('');
  const weeks = r.weeks.map((w) => `<tr><td>Days ${esc(w.label)}</td><td class="num">${w.checkedIn} of ${w.expected}</td><td class="num"><b>${pct(w.rate)}</b></td></tr>`).join('');
  return `<section class="page">
    ${head(familyTitle(circleName), monthLabel(r.month))}
    <div class="tiles">
      ${tile(pct(r.rate), 'Family check-in rate')}
      ${tile(r.checkIns, 'Check-ins')}
      ${tile(r.missed, 'Missed')}
      ${tile(r.sos, 'SOS alerts')}
    </div>
    <div class="tiles" style="margin-top:10px">
      ${tile(r.arrivals, 'Safe arrivals')}
      ${tile(r.moments, 'Moments')}
      ${tile(r.updates, 'Updates')}
      ${tile(smsCount, 'SMS alerts')}
    </div>
    <h2>Each member</h2>
    <table>
      <tr><th>Member</th><th></th><th class="num">Rate</th><th class="num">On time</th><th class="num">Late</th><th class="num">Missed</th><th>Most often felt</th></tr>
      ${rows}
    </table>
    <h2>Check-ins by week</h2>
    <table>${weeks}</table>
    ${
      r.feelings.length
        ? `<h2>Family feelings</h2><div class="chips">${r.feelings.map((f) => `<span>${f.feeling.emoji} ${esc(f.feeling.label)} × ${f.count}</span>`).join('')}</div>`
        : ''
    }
    <footer>Each member's own report follows on the next pages.</footer>
  </section>`;
}

/** "Faner Family" → "Faner Family report"; "Santos" → "Santos family report". */
function familyTitle(circleName: string): string {
  return /family\s*$/i.test(circleName.trim()) ? `${circleName.trim()} report` : `${circleName.trim()} family report`;
}

function html(body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${STYLE}</style></head><body>${body}</body></html>`;
}

function fileName(parts: string[]): string {
  return `${parts.join(' ').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '-')}.pdf`;
}

async function sharePdf(htmlText: string, name: string, title: string) {
  const { uri } = await Print.printToFileAsync({ html: htmlText, width: 595, height: 842 });
  // Give the file a readable name, e.g. "KumustaCheck-Report-Lola-2026-12.pdf".
  const dest = new File(Paths.cache, name);
  if (dest.exists) dest.delete();
  new File(uri).move(dest);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing files is not available on this phone.');
  await Sharing.shareAsync(dest.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}

/** One member's report for the month, as a PDF. */
export async function shareMemberReportPdf(report: FamilyReport, member: MemberReport, circleName: string) {
  const name = nameOf(member.member);
  await sharePdf(
    html(memberPage(report.month, member, circleName)),
    fileName(['KumustaCheck', 'Report', name, report.month]),
    `${name}'s report`,
  );
}

/** The whole family's report: a summary page, then one page per member. */
export async function shareFamilyReportPdf(report: FamilyReport, circleName: string, smsCount: number) {
  const pages = [familyPage(report, circleName, smsCount), ...report.members.map((m) => memberPage(report.month, m, circleName))];
  const title = familyTitle(circleName);
  await sharePdf(html(pages.join('')), fileName(['KumustaCheck', title, report.month]), title);
}
