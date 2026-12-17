'use strict';
/**
 * Daily cron (vercel.json, 09:00 UTC). The day after a Sofa Sessions evening it adds one row to the Notion page
 * "Sofa Sessions ziedojumi" and posts the same numbers in Slack #3-sofa-sessions. No donor names in either.
 * Does nothing if the evening is already in the table, or until the page says "Automātiskā uzskaite: ieslēgta no …".
 * Env: CRON_SECRET, DONATIONS_NOTION_TOKEN, SLACK_SOFA_WEBHOOK
 */
const { IDS, all, notion, rigaDay } = require('../lib/donations');
const HOUR = 3600e3;

const text = (rich) => (rich || []).map((r) => r.plain_text).join('');
const euros = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')) + ' EUR';
const gifts = (g) => `${g.n} ${g.n % 10 === 1 && g.n % 100 !== 11 ? 'ziedojums' : 'ziedojumi'}, ${euros(g.sum)}`;
const lvDate = (ymd) => ymd.split('-').reverse().join('.');

/** The moment when clocks in Riga show `hour` on that day. */
function riga(ymd, hour) {
  const utc = new Date(`${ymd}T${String(hour).padStart(2, '0')}:00:00Z`);
  const shown = Number(utc.toLocaleString('en-GB', { timeZone: 'Europe/Riga', hour: '2-digit', hourCycle: 'h23' }));
  return utc.getTime() - ((shown - hour + 24) % 24) * HOUR;
}
const nextDay = (ymd) => new Date(Date.parse(ymd + 'T12:00:00Z') + 24 * HOUR).toISOString().slice(0, 10);

/** days: evenings as YYYY-MM-DD, rows: [{at, sum, status}]. Before = since 06:00 after the previous evening; evening = 18:00 to 06:00. */
function summarise(days, rows, day) {
  const previous = days.filter((d) => d < day).sort().pop();
  const from = previous ? riga(nextDay(previous), 6) : 0;
  const start = riga(day, 18);
  const end = riga(nextDay(day), 6);
  const add = (list) => ({ n: list.length, sum: Math.round(list.reduce((t, r) => t + r.sum, 0) * 100) / 100 });
  const got = rows.filter((r) => r.status === 'Veiksmīgs');
  return {
    before: add(got.filter((r) => r.at >= from && r.at < start)),
    evening: add(got.filter((r) => r.at >= start && r.at < end)),
    open: add(rows.filter((r) => ['Gaida', 'Atcelts'].includes(r.status) && r.at >= from && r.at < end)),
    total: add(got.filter((r) => r.at < end)),
  };
}

async function report(now) {
  const events = await all('POST', `/databases/${IDS.program}/query`, {
    filter: { and: [{ property: 'Event Name', title: { starts_with: 'Sofa Sessions' } }, { property: 'Event Date', date: { on_or_after: '2026-07-01' } }] },
  });
  const days = events
    .filter((e) => e.properties['Event Date'].date && !/cancel|atcel/i.test((e.properties.Status.select || {}).name || ''))
    .map((e) => { const d = e.properties['Event Date'].date.start; return d.length > 10 ? rigaDay(d) : d; });
  const day = days.filter((d) => riga(nextDay(d), 6) <= now && now - riga(d, 18) < 8 * 24 * HOUR).sort().pop();
  if (!day) return 'no_evening';

  const blocks = await all('GET', `/blocks/${IDS.page}/children`);
  const line = (start) => blocks.find((b) => b.type === 'paragraph' && text(b.paragraph.rich_text).startsWith(start));
  const table = blocks.find((b) => b.type === 'table');
  const totalLine = line('Saņemts no');
  if (!table || !totalLine) throw new Error('report page: table or total line not found');
  if (!line('Automātiskā uzskaite: ieslēgta no')) return 'not_switched_on';
  const done = await all('GET', `/blocks/${table.id}/children`);
  if (done.some((r) => text(r.table_row.cells[0]) === lvDate(day))) return 'already_reported';

  const rows = (await all('POST', `/databases/${IDS.donations}/query`, { filter: { property: 'Mērķis', select: { equals: 'Sofa Sessions' } } }))
    .map((r) => r.properties)
    .filter((p) => p.Datums.date && !/pārbaudes maksājum/i.test(text(p['Piezīmes'].rich_text)))
    .map((p) => ({ at: Date.parse(p.Datums.date.start), sum: p.Summa.number || 0, status: (p.Statuss.select || {}).name }));
  const s = summarise(days, rows, day);

  const cell = (g) => (g.n ? gifts(g) : '0');
  const cells = [lvDate(day), cell(s.before), cell(s.evening), s.open.n ? `${s.open.n} (${euros(s.open.sum)})` : '0'];
  const added = await notion('PATCH', `/blocks/${table.id}/children`, {
    children: [{ type: 'table_row', table_row: { cells: cells.map((c) => [{ text: { content: c } }]) } }],
  });
  const message = [
    `*Sofa Sessions ziedojumi, ${lvDate(day)}*`,
    ...(s.evening.n + s.before.n ? [`Vakarā: ${gifts(s.evening)}.`, `Kopš iepriekšējā vakara: ${gifts(s.before)}.`] : ['Ziedojumu nebija.']),
    `Kopā no 2026. gada jūlija: ${gifts(s.total)}.`,
    `<https://app.notion.com/p/${IDS.page.replace(/-/g, '')}|Visi vakari>`,
  ].join('\n');
  const sent = await fetch(process.env.SLACK_SOFA_WEBHOOK, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: message }), signal: AbortSignal.timeout(8000),
  }).catch((e) => ({ ok: false, status: e.name }));
  if (!sent.ok) { // take the row back, so tomorrow's run tries again
    await notion('DELETE', `/blocks/${added.results[added.results.length - 1].id}`);
    throw new Error(`Slack ${sent.status}`);
  }
  await notion('PATCH', `/blocks/${totalLine.id}`, {
    paragraph: { rich_text: [
      { text: { content: `Saņemts no 2026. gada jūlija: ${euros(s.total.sum)}, ${gifts(s.total).split(',')[0]}.` }, annotations: { bold: true } },
      { text: { content: ` Dati līdz ${lvDate(rigaDay(now))}.` } },
    ] },
  });
  return 'reported';
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'cron_only' });
  if (!process.env.DONATIONS_NOTION_TOKEN || !process.env.SLACK_SOFA_WEBHOOK) return res.status(503).json({ error: 'not_configured' });
  try {
    return res.status(200).json({ result: await report(Date.now()) });
  } catch (e) {
    console.error('sofa-report', e.message);
    return res.status(502).json({ error: 'upstream' });
  }
};
module.exports.report = report; // for tests
