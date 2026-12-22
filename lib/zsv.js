'use strict';
/**
 * KKC Ziemassvētki 2026 (kanep.es/ziemassvetki) — invitation, RSVP, bar shifts, secret santa.
 * One Notion database = guest list + answers. No personal data lives in this repo.
 *
 * Env (Vercel only):
 *   ZSV_NOTION_TOKEN  integration with read + update on the guests DB (falls back to NOTION_TOKEN)
 *   ZSV_GUESTS_DB     guests database id
 *   ZSV_SECRET        random string: personal links and the santa draw are derived from it (HMAC)
 *   ZSV_TEAM_CODE     code in the shared team link (?t=…)
 *   ZSV_ADMIN_KEY     key for admin actions (links, draw, status)
 *   ZSV_PLUS_ONE      none | guests | all   (who may bring a +1; default all)
 *   ZSV_LOTTERY …     Izloze DCCC, off unless set: see lib/lottery.js
 *   ZSV_STORE=mock    in-memory demo data, no Notion (local preview)
 */
const crypto = require('crypto');

const API = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';
const SLOTS = ['19:00', '20:00', '21:00', '22:00', '23:00', '00:00'];
const SLOT_CAP = 2; // planned places per hour; shown for context only, not enforced
const PARTS = { cook: 'Vakariņas ar Austru', bar: 'Bāra maiņa', act: 'Priekšnesums' };
const RSVP = { yes: 'Jā', maybe: 'Varbūt', no: 'Nē' };
// Applications (bar, kitchen, stage) close at the end of 16.12 Riga time; RSVP itself stays changeable after that.
// ZSV_APPLY_UNTIL (ISO date-time) overrides it, for local tests only.
const applyOpen = () => Date.now() < Date.parse(process.env.ZSV_APPLY_UNTIL || '2026-12-17T00:00:00+02:00');
// Bar shifts and kitchen closed early, on 13.12 (Kaspars); stage stays open until 16.12. ZSV_EARLY_UNTIL overrides, for tests.
const EARLY = ['cook', 'bar'];
const earlyOpen = () => applyOpen() && Date.now() < Date.parse(process.env.ZSV_EARLY_UNTIL || '2026-12-13T00:00:00+02:00');
const partOpen = (p) => (EARLY.includes(p) ? earlyOpen() : applyOpen());
const closedParts = () => Object.keys(PARTS).filter((p) => !partOpen(p));
// After the draw a team member can still change their mind and join Secret Santa until the end of 20.12 (Kaspars, 09.12).
// Late joiners are paired among themselves as soon as two are waiting; names already given never change.
const lateOpen = () => Date.now() < Date.parse(process.env.ZSV_LATE_UNTIL || '2026-12-21T00:00:00+02:00');
const OPEN = ['Apstiprināts', 'Nosūtīts'];

function env(name, fallback) {
  const v = process.env[name] || fallback;
  if (!v) throw Object.assign(new Error(`Missing env ${name}`), { status: 500 });
  return v;
}
const isMock = () => (process.env.ZSV_STORE || '').toLowerCase() === 'mock';
const secret = () => (isMock() ? 'mock-secret' : env('ZSV_SECRET'));

function mac(kind, id, len) {
  return crypto.createHmac('sha256', secret()).update(`${kind}:${id}`).digest('hex').slice(0, len);
}
const tokenFor = (id) => mac('k', id, 14);
const pickFor = (id) => mac('p', id, 10);
// The envelope: who this person gives a gift to, sealed (AES-GCM) into their own row at the draw, so it never changes.
// Unreadable in Notion; the admin action 'pairs' opens it for Kaspars when someone has lost their name.
const sealKey = () => crypto.createHmac('sha256', secret()).update('seal-key').digest();
function sealFor(from, to) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', sealKey(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify({ f: from.id, t: to.id, n: to.name }), 'utf8'), c.final()]);
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}
function unseal(row) {
  if (!row.seal) return null;
  try {
    const b = Buffer.from(row.seal.replace(/^v1\./, ''), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', sealKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const o = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    return o.f === row.id ? o : null; // a seal copied into another row does not open
  } catch (e) {
    console.error('zsv unseal', row.id, e.message);
    return null;
  }
}
const same = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// ---- Notion ------------------------------------------------------------------

async function notion(method, path, body, attempt = 0) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${env('ZSV_NOTION_TOKEN', process.env.NOTION_TOKEN)}`,
      'Notion-Version': VERSION,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 2) {
    const wait = Number(res.headers.get('retry-after') || 1) * 1000 * (attempt + 1);
    await new Promise((r) => setTimeout(r, Math.min(wait, 4000)));
    return notion(method, path, body, attempt + 1);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Notion ${res.status}: ${json.message || res.statusText}`), { status: 502 });
  return json;
}

const lottery = require('./lottery')({ notion, isMock, env });

const plain = (p) => ((p && (p.rich_text || p.title)) || []).map((r) => r.plain_text).join('').trim();
const sel = (p) => (p && p.select ? p.select.name : null);
const chk = (p) => !!(p && p.checkbox);
const rt = (s) => ({ rich_text: s ? [{ text: { content: s } }] : [] });

function toRow(page) {
  const p = page.properties || {};
  const name = plain(p['Vārds']);
  return {
    id: page.id,
    name,
    call: plain(p['Uzruna']) || name.split(/\s+/)[0] || '',
    group: sel(p['Grupa']) === 'Komanda' ? 'team' : 'guest',
    invite: sel(p['Ielūgums']),
    rsvp: Object.keys(RSVP).find((k) => RSVP[k] === sel(p['RSVP'])) || null,
    plus: plain(p['Pavadonis']),
    parts: ((p['Dalība'] && p['Dalība'].multi_select) || [])
      .map((o) => Object.keys(PARTS).find((k) => PARTS[k] === o.name)).filter(Boolean),
    shift: sel(p['Bāra maiņa']),
    act: plain(p['Priekšnesums']),
    santa: chk(p['Slepenais vecītis']),
    inDraw: chk(p['Vecīša izlozē']),
    seal: plain(p['Vecīša aploksne']),
    wish: plain(p['Vēlmes vecītim']),
    note: plain(p['Komentārs']),
    show: chk(p['Rādīt sarakstā']),
    claimed: chk(p['Aizņemts']),
    answered: !!(p['Atbildēts'] && p['Atbildēts'].date),
    opened: !!(p['Atvērts'] && p['Atvērts'].date),
    clicked: !!(p['DCCC saite atvērta'] && p['DCCC saite atvērta'].date),
    pays: plain(p['DCCC maksājumi']).split(/\s+/).filter(Boolean), // EveryPay references of payments this person started
    seen: !!(p['Aploksne redzēta'] && p['Aploksne redzēta'].date),
    link: (p['Saite'] && p['Saite'].url) || '',
    email: (p['E-pasts'] && p['E-pasts'].email) || '',
    // Panel's decision (filled in Notion by hand on 16.12); shown only once "Lēmums paziņots" is ticked and applications closed.
    okBar: sel(p['Apstiprinātā bāra stunda']),
    okCook: chk(p['Apstiprināts virtuvei']),
    okAct: chk(p['Apstiprināts skatuvei']),
    told: chk(p['Lēmums paziņots']),
  };
}

let cache = { at: 0, rows: null };
let mockRows = null;

function mockData() {
  const mk = (i, name, group, extra) => Object.assign({
    id: `mock-${i}`, name, call: name.split(' ')[0], group, invite: 'Apstiprināts', rsvp: null, plus: '', parts: [],
    shift: null, act: '', santa: false, inDraw: false, seal: '', wish: '', note: '', show: false, claimed: false, answered: false,
    okBar: null, okCook: false, okAct: false, told: false, pays: [],
  }, extra || {});
  return [
    mk(1, 'Anna Paraugs', 'team', { rsvp: 'yes', show: true, santa: true, wish: 'kaut kas ēdams', answered: true, claimed: true }),
    mk(2, 'Jānis Piemērs', 'team', { rsvp: 'yes', show: true, santa: true, parts: ['bar'], shift: '20:00', answered: true, claimed: true }),
    mk(3, 'Līga Testa', 'team', { rsvp: 'yes', show: true, santa: true, answered: true, claimed: true }),
    mk(4, 'Pēteris Jaunais', 'team'),
    mk(5, 'Marta Viešņa', 'guest', { rsvp: 'yes', show: true, parts: ['bar', 'act'], shift: '20:00', act: 'DJ sets, 45 min', answered: true, okBar: '21:00', okAct: true, told: true }),
    mk(6, 'DJ Kaimiņš', 'guest', { call: 'DJ Kaimiņš', rsvp: 'maybe', show: true, parts: ['cook'], answered: true, told: true }),
    mk(7, 'Oto Gaidāmais', 'guest'),
    mk(8, 'Sanita Vēlā', 'team'),
  ];
}

async function loadRows(force) {
  if (isMock()) { if (!mockRows) mockRows = mockData(); return mockRows; }
  if (!force && cache.rows && Date.now() - cache.at < 15000) return cache.rows;
  const rows = [];
  let cursor;
  do {
    const json = await notion('POST', `/databases/${env('ZSV_GUESTS_DB')}/query`, Object.assign({ page_size: 100 }, cursor ? { start_cursor: cursor } : {}));
    for (const page of json.results || []) rows.push(toRow(page));
    cursor = json.has_more ? json.next_cursor : null;
  } while (cursor);
  cache = { at: Date.now(), rows };
  return rows;
}

async function patch(row, changes) {
  if (isMock()) { Object.assign(row, changes.local); return; }
  await notion('PATCH', `/pages/${row.id}`, { properties: changes.props });
  if (changes.local) Object.assign(row, changes.local); // so later steps in the same request see the change
  cache.at = 0;
}

// ---- views -------------------------------------------------------------------

const invited = (r) => OPEN.includes(r.invite);
const plusAllowed = (r) => {
  const m = (process.env.ZSV_PLUS_ONE || 'all').toLowerCase();
  return m === 'all' || (m === 'guests' && r.group === 'guest');
};

// The main draw: everyone ticked "Vecīša izlozē", in a secret order; each gives to the next. Used only while sealing.
function santaCycle(rows) {
  return rows.filter((r) => r.inDraw && r.group === 'team')
    .map((r) => ({ r, key: mac('s', r.id, 32) }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((x) => x.r);
}

const drawDone = (rows) => rows.some((r) => r.seal);
const lateWaiting = (rows) => rows.filter((r) => r.group === 'team' && invited(r) && r.rsvp === 'yes' && r.santa && !r.seal && !r.inDraw);

// States: open (before the draw) · drawn (has an envelope) · late (can still join) · waiting (joined late, no pair yet)
// · missed (late joining closed) · broken (in the draw, but the envelope does not open: Kaspars looks it up).
function santaView(rows, me) {
  if (me.group !== 'team') return null;
  const count = rows.filter((r) => r.group === 'team' && r.santa && r.rsvp === 'yes').length;
  if (!drawDone(rows)) return { state: 'open', joined: me.santa, count };
  if (me.seal) {
    const o = unseal(me);
    if (!o) return { state: 'broken' };
    const to = rows.find((r) => r.id === o.t);
    return { state: 'drawn', to: { name: o.n, wish: to ? to.wish : '' }, away: me.rsvp === 'no' };
  }
  if (me.inDraw) return { state: 'open', joined: true, count }; // the draw is being written right now
  const waiting = me.santa && me.rsvp === 'yes';
  return { state: waiting ? 'waiting' : lateOpen() ? 'late' : 'missed', lateOpen: lateOpen() };
}

// Late joiners form their own little circle once there are two or more of them. Nobody already drawn is touched.
async function pairLate(rows) {
  if (!lateOpen() || !drawDone(rows) || rows.some((r) => r.inDraw && !r.seal)) return 0;
  const w = lateWaiting(rows).map((r) => ({ r, key: mac('s', r.id, 32) })).sort((a, b) => (a.key < b.key ? -1 : 1)).map((x) => x.r);
  if (w.length < 2) return 0;
  for (let i = 0; i < w.length; i++) {
    const seal = sealFor(w[i], w[(i + 1) % w.length]);
    await patch(w[i], { props: { 'Vecīša aploksne': rt(seal) }, local: { seal } });
  }
  return w.length;
}

function partyView(rows) {
  const open = rows.filter(invited);
  const going = open.filter((r) => r.rsvp === 'yes');
  const bar = {};
  for (const s of SLOTS) bar[s] = 0;
  for (const r of open) if (r.rsvp !== 'no' && r.rsvp && r.parts.includes('bar') && r.shift && r.shift in bar) bar[r.shift] += 1;
  const count = (k) => open.filter((r) => r.rsvp && r.rsvp !== 'no' && r.parts.includes(k)).length;
  return {
    yes: going.length + going.filter((r) => r.plus).length,
    maybe: open.filter((r) => r.rsvp === 'maybe').length,
    who: going.filter((r) => r.show).map((r) => ({ n: r.call, g: r.group })).sort((a, b) => a.n.localeCompare(b.n, 'lv')),
    bar,
    cap: SLOT_CAP,
    acts: count('act'),
    cooks: count('cook'),
  };
}

// The decision leaves the server only when it is final for this person; before that it is not in the response at all.
function decisionView(r) {
  if (applyOpen() || !r.told || r.rsvp === 'no') return null;
  return { bar: SLOTS.includes(r.okBar) ? r.okBar : null, cook: r.okCook, act: r.okAct };
}

function meView(r) {
  return {
    decision: decisionView(r),
    call: r.call, group: r.group, rsvp: r.rsvp, plus: r.plus, parts: r.parts, shift: r.shift, act: r.act,
    santa: r.santa, wish: r.wish, note: r.note, show: r.answered ? r.show : true, answered: r.answered, plusAllowed: plusAllowed(r),
  };
}

async function byToken(k, force) {
  if (!k || typeof k !== 'string' || k.length > 40) return null;
  const rows = await loadRows(force);
  const me = rows.find((r) => same(tokenFor(r.id), k));
  return me ? { rows, me } : null;
}

// First time someone opens their own link: stamp "Atvērts" in Notion (open tracking without a mail pixel).
// Never blocks the page: a failed write is logged and ignored.
async function markOpened(row) {
  if (row.opened) return;
  row.opened = true;
  try {
    await patch(row, { props: { 'Atvērts': { date: { start: new Date().toISOString() } } }, local: { opened: true } });
  } catch (e) {
    row.opened = false;
    console.error('zsv markOpened', e.message);
  }
}

async function state(k, freshNumbers) {
  const hit = await byToken(k);
  if (!hit) return { error: 'unknown', status: 404 };
  if (!invited(hit.me)) return { error: 'not_open', status: 403 };
  await markOpened(hit.me);
  const santa = santaView(hit.rows, hit.me);
  // First page view with an envelope after the draw: stamp "Aploksne redzēta" (for the evening status count). Never blocks.
  if (santa && santa.state === 'drawn' && !hit.me.seen) {
    hit.me.seen = true;
    try { await patch(hit.me, { props: { 'Aploksne redzēta': { date: { start: new Date().toISOString() } } }, local: { seen: true } }); } catch (e) { hit.me.seen = false; console.error('zsv seen', e.message); }
  }
  if (lottery.mode() && hit.me.pays.length && lottery.allowed(hit.me.id)) {
    try { await lottery.catchUp([hit.me]); } catch (e) { console.error('zsv catchUp', e.message); }
  }
  return { me: meView(hit.me), party: partyView(hit.rows), santa, slots: SLOTS, applyOpen: applyOpen(), closedParts: closedParts(), lottery: await lottery.view(hit.me.id, freshNumbers) };
}

// ---- team link: pick your name once -------------------------------------------

async function teamList(code) {
  if (!same(code, isMock() ? 'komanda' : env('ZSV_TEAM_CODE'))) return { error: 'unknown', status: 404 };
  const rows = await loadRows();
  const team = rows.filter((r) => r.group === 'team' && invited(r));
  return {
    team: team.filter((r) => !r.claimed).map((r) => ({ p: pickFor(r.id), n: r.name })).sort((a, b) => a.n.localeCompare(b.n, 'lv')),
    taken: team.filter((r) => r.claimed).length,
  };
}

async function claim(code, pick) {
  if (!same(code, isMock() ? 'komanda' : env('ZSV_TEAM_CODE'))) return { error: 'unknown', status: 404 };
  const rows = await loadRows(true);
  const row = rows.find((r) => r.group === 'team' && invited(r) && same(pickFor(r.id), pick));
  if (!row) return { error: 'unknown', status: 404 };
  if (row.claimed) return { error: 'taken', status: 409 };
  await patch(row, { props: { 'Aizņemts': { checkbox: true } }, local: { claimed: true } });
  return { k: tokenFor(row.id) };
}

// ---- RSVP ---------------------------------------------------------------------

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

async function answer(body) {
  const hit = await byToken(body.k, true);
  if (!hit) return { error: 'unknown', status: 404 };
  const { rows, me } = hit;
  if (!invited(me)) return { error: 'not_open', status: 403 };
  if (!(body.rsvp in RSVP)) return { error: 'rsvp', status: 400 };

  const coming = body.rsvp !== 'no';
  // Shifts, kitchen and stage are applications (decided 26.11.2026): no cap, the team chooses on 16.12.
  // After applications close the existing ones are kept as they are (declining still clears them).
  // Each part closes on its own date (bar + kitchen 13.12, stage 16.12): a closed part keeps what the person had.
  const asked = Array.isArray(body.parts) ? body.parts.filter((p) => p in PARTS) : [];
  const parts = !coming ? [] : Object.keys(PARTS).filter((p) => (partOpen(p) ? asked.includes(p) : me.parts.includes(p)));
  const barOpen = partOpen('bar');
  const shift = !coming ? null : !barOpen ? me.shift : parts.includes('bar') && SLOTS.includes(body.shift) ? body.shift : null;
  if (barOpen && parts.includes('bar') && !shift) return { error: 'shift', status: 400 };
  const act = !coming ? '' : !partOpen('act') ? me.act : parts.includes('act') ? clean(body.act, 300) : '';
  const plus = coming && plusAllowed(me) ? clean(body.plus, 60) : '';
  // Whoever has an envelope stays in (their giver already has their name); the hint stays editable.
  // Others may join or leave freely, after the draw too, until late joining closes (20.12).
  const inMe = !!(me.seal || me.inDraw);
  const canChoose = !drawDone(rows) || lateOpen();
  const santa = me.group === 'team' && (inMe || (body.rsvp === 'yes' && (canChoose ? !!body.santa : me.santa)));
  const wish = !santa ? '' : typeof body.wish === 'string' ? clean(body.wish, 200) : me.wish;
  const note = clean(body.note, 300);
  const show = !!body.show;

  await patch(me, {
    props: {
      RSVP: { select: { name: RSVP[body.rsvp] } },
      Pavadonis: rt(plus),
      'Dalība': { multi_select: parts.map((p) => ({ name: PARTS[p] })) },
      'Bāra maiņa': { select: shift ? { name: shift } : null },
      'Priekšnesums': rt(act),
      'Slepenais vecītis': { checkbox: santa },
      'Vēlmes vecītim': rt(wish),
      'Komentārs': rt(note),
      'Rādīt sarakstā': { checkbox: show },
      'Atbildēts': { date: { start: new Date().toISOString() } },
    },
    local: { rsvp: body.rsvp, plus, parts, shift, act, santa, wish, note, show, answered: true },
  });
  if (me.group === 'team' && santa && !inMe && drawDone(rows)) {
    try { await pairLate(rows); } catch (e) { console.error('zsv pairLate', e.message); }
  }
  return state(body.k);
}

// ---- Izloze DCCC (lib/lottery.js) ----------------------------------------------

const BASE = 'https://kanep.es/ziemassvetki';
const orderFor = (id) => `Ziedojums-DCCC-${mac('l', id, 12)}`; // what the bank sees instead of a name or a personal link

async function play(body) {
  const hit = await byToken(body.k);
  if (!hit) return { error: 'unknown', status: 404 };
  const { me } = hit;
  if (!invited(me)) return { error: 'not_open', status: 403 };
  const m = lottery.mode();
  if (!m || !lottery.allowed(me.id)) return { error: 'lottery_off', status: 404 };
  // B: who opened DCCC's link or copied the bank details (first time only).
  if (body.lottery === 'click') {
    if (m === 'B' && !me.clicked) {
      me.clicked = true;
      try { await patch(me, { props: { 'DCCC saite atvērta': { date: { start: new Date().toISOString() } } }, local: { clicked: true } }); } catch (e) { me.clicked = false; console.error('zsv click', e.message); }
    }
    return { ok: true };
  }
  if (!lottery.open()) return { error: 'lottery_closed', status: 409 };
  const amount = lottery.euros(body.amount);
  if (!amount) return { error: 'amount', status: 400 };
  if (body.lottery === 'pay' && m === 'A') {
    const order = `${orderFor(me.id)}-${crypto.randomBytes(5).toString('hex')}`;
    const { link, ref } = await lottery.pay({ amount, order, base: isMock() ? '/ziemassvetki' : BASE, lang: body.lang });
    // Kept on the guest row, so the numbers can be given even if the guest closes the bank page before coming back.
    if (ref) {
      const pays = [...me.pays, ref].slice(-25);
      try { await patch(me, { props: { 'DCCC maksājumi': rt(pays.join(' ')) }, local: { pays } }); } catch (e) { console.error('zsv pays', e.message); }
    }
    return { pay: link };
  }
  if (body.lottery === 'paid' && m === 'B') {
    if (!/^[a-f0-9]{8,32}$/.test(body.ref || '')) return { error: 'ref', status: 400 };
    return state(body.k, await lottery.issue({ guest: me.id, name: me.name, amount, kind: lottery.KIND.self, ref: `${orderFor(me.id)}:${body.ref}` }));
  }
  return { error: 'action', status: 400 };
}

// A: the bank sent the guest back, or called api/everypay. The payment itself is always read from EveryPay.
// Numbers are given even after closing time: the money has been taken.
async function paid(ref) {
  if (!/^[A-Za-z0-9_-]{10,128}$/.test(ref)) return { error: 'ref', status: 400 };
  const p = await lottery.payment(ref);
  const walk = /^Ziedojums-DCCC-w-[a-f0-9]{8}-([A-Za-z0-9_-]{2,120})$/.exec((p && p.order_reference) || '');
  const order = /^(Ziedojums-DCCC-[a-f0-9]{12})-/.exec((p && p.order_reference) || '');
  if (!order && !walk) return { error: 'unknown', status: 404 };
  const st = p.payment_state;
  if (st !== 'settled') return { payment: ['failed', 'abandoned', 'voided'].includes(st) ? 'failed' : 'pending' };
  if (walk) {
    const name = Buffer.from(walk[1], 'base64url').toString('utf8').trim().slice(0, 60) || 'QR';
    return { payment: 'settled', numbers: await lottery.issue({ guest: '', name, amount: Number(p.initial_amount), kind: lottery.KIND.card, ref }) };
  }
  const me = (await loadRows()).find((r) => orderFor(r.id) === order[1]);
  if (!me) return { error: 'unknown', status: 404 };
  const numbers = await lottery.issue({ guest: me.id, name: me.name, amount: Number(p.initial_amount), kind: lottery.KIND.card, ref });
  return { payment: 'settled', numbers };
}

// QR at the party (kanep.es/izloze): anyone there can pay without their invitation link. The name travels in the order
// reference, so numbers are given from what EveryPay says, also when the bank calls back instead of the guest.
const walkName = (s) => {
  let n = typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  while (Buffer.byteLength(n) > 60) n = n.slice(0, -1);
  return n.length >= 2 ? n : '';
};
async function walkState() {
  if (lottery.mode() !== 'A') return { error: 'lottery_off', status: 404 };
  const v = await lottery.view('', []);
  if (!v) return { error: 'upstream', status: 502 };
  return { walk: { ...v, mine: [] } };
}
async function walkPay(body) {
  if (lottery.mode() !== 'A') return { error: 'lottery_off', status: 404 };
  if (!lottery.open()) return { error: 'lottery_closed', status: 409 };
  const amount = lottery.euros(body.amount);
  const name = walkName(body.name);
  if (!amount) return { error: 'amount', status: 400 };
  if (!name) return { error: 'name', status: 400 };
  const order = `Ziedojums-DCCC-w-${crypto.randomBytes(4).toString('hex')}-${Buffer.from(name).toString('base64url')}`;
  const { link, ref } = await lottery.pay({ amount, order, base: isMock() ? '/izloze' : 'https://kanep.es/izloze', lang: body.lang });
  console.log('zsv walk-in payment', ref, amount);
  return { pay: link };
}

async function desk(body) {
  if (!lottery.mode() || !same(body.desk, isMock() ? 'galds' : env('ZSV_DESK_CODE'))) return { error: 'unknown', status: 404 };
  // Opening the table view first gives numbers for payments whose guests never came back from the bank.
  if (body.action === 'state') try { await lottery.catchUp((await loadRows(true)).filter((r) => r.pays.length)); } catch (e) { console.error('zsv catchUp', e.message); }
  return lottery.desk(body);
}

// Reminder text lives on the Notion page "Ielūguma teksti", section "10. Atgādinājums viesiem" (editable until sending).
// Everything before the "Temats:" line is a note for editors; the rest is the letter. Placeholders: {vārds}, {saite}.
const TEXTS_PAGE = '4225c317-1a4a-81c7-b0b0-e195ac3cf682';
async function remindText(section = 10) {
  let blocks = []; let cursor;
  do {
    const j = await notion('GET', `/blocks/${TEXTS_PAGE}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    blocks = blocks.concat(j.results || []); cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  const text = (b) => ((b[b.type] && b[b.type].rich_text) || []).map((t) => t.plain_text).join('');
  const start = blocks.findIndex((b) => b.type.startsWith('heading') && text(b).trim().startsWith(`${section}.`));
  if (start < 0) return null;
  const end = blocks.findIndex((b, i) => i > start && b.type.startsWith('heading'));
  const paras = blocks.slice(start + 1, end < 0 ? blocks.length : end).map(text);
  const t = paras.findIndex((x) => /^Temats:/.test(x.trim()));
  if (t < 0) return null;
  const subject = paras[t].trim().replace(/^Temats:\s*/, '');
  const body = paras.slice(t + 1).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  return subject && body.includes('{saite}') ? { subject, body } : null;
}

// ---- admin --------------------------------------------------------------------

async function admin(body) {
  if (!same(body.admin, isMock() ? 'admin' : env('ZSV_ADMIN_KEY'))) return { error: 'unknown', status: 404 };
  const rows = await loadRows(true);
  const base = body.base || 'https://kanep.es/ziemassvetki';
  if (body.action === 'links') {
    const group = body.group === 'team' ? 'team' : body.group === 'guest' ? 'guest' : null;
    return { links: rows.filter((r) => !group || r.group === group).map((r) => ({ id: r.id, name: r.name, group: r.group, invite: r.invite, link: `${base}?k=${tokenFor(r.id)}` })) };
  }
  if (body.action === 'savelinks') {
    // Writes the personal link into the Saite column of guest rows that lack it, 15 rows per call (function time limit).
    const todo = rows.filter((r) => r.group === 'guest' && r.invite !== 'Neaicinām' && r.link !== `${base}?k=${tokenFor(r.id)}`);
    const batch = todo.slice(0, 15);
    for (const r of batch) await patch(r, { props: { Saite: { url: `${base}?k=${tokenFor(r.id)}` } }, local: { link: `${base}?k=${tokenFor(r.id)}` } });
    return { saved: batch.length, remaining: todo.length - batch.length };
  }
  // Guests who were mailed but have not answered: the list for the 9.12 reminder (read-only).
  if (body.action === 'silent') {
    const out = rows.filter((r) => r.group === 'guest' && r.invite === 'Nosūtīts' && !r.rsvp && /@/.test(r.email));
    return { text: isMock() || body.noText ? null : await remindText(), silent: out.map((r) => ({ id: r.id, name: r.name, call: r.call, email: r.email, link: `${base}?k=${tokenFor(r.id)}` })) };
  }
  // Ziedojums DCCC: the letter (Notion "Ielūguma teksti", section 11) and everyone who answered "yes" and has an email (read-only).
  if (body.action === 'lotmail') {
    const testing = !!(process.env.ZSV_LOTTERY_ONLY || '').trim();
    const yes = rows.filter((r) => invited(r) && r.rsvp === 'yes');
    const to = yes.filter((r) => /@/.test(r.email));
    return {
      text: isMock() ? null : await remindText(11), total: yes.length, noEmail: yes.filter((r) => !/@/.test(r.email)).map((r) => r.name),
      to: to.map((r) => ({ id: r.id, name: r.name, call: r.call, group: r.group, email: r.email, link: `${base}?k=${tokenFor(r.id)}#izloze`, linkEn: `${base}?k=${tokenFor(r.id)}&lang=en#izloze`, tester: testing && lottery.allowed(r.id) })),
      testing, // while ZSV_LOTTERY_ONLY is set the mailer writes only to the testers
    };
  }
  // Numbers for everyone who paid but never came back from the bank; run before the draw (the table view does it too).
  if (body.action === 'lotsync') {
    const people = rows.filter((r) => r.pays.length);
    return { started: people.reduce((n, r) => n + r.pays.length, 0), given: lottery.mode() ? await lottery.catchUp(people) : 0 };
  }
  if (body.action === 'outbox') {
    // Guests approved in Notion (Ielūgums = Apstiprināts) with an email: the Apps Script mailer in Kaspars's Gmail sends
    // them their invitation, then calls 'sent'. Team rows are not mailed here (team gets the team text another way).
    const out = rows.filter((r) => r.group === 'guest' && r.invite === 'Apstiprināts' && /@/.test(r.email));
    for (const r of out) {
      const link = `${base}?k=${tokenFor(r.id)}`;
      if (r.link !== link) await patch(r, { props: { Saite: { url: link } }, local: { link } });
    }
    return { outbox: out.map((r) => ({ id: r.id, name: r.name, call: r.call, email: r.email, link: `${base}?k=${tokenFor(r.id)}` })) };
  }
  if (body.action === 'sent') {
    const ids = Array.isArray(body.ids) ? body.ids : [];
    let done = 0;
    for (const r of rows.filter((x) => ids.includes(x.id) && x.invite === 'Apstiprināts')) {
      await patch(r, { props: { 'Ielūgums': { select: { name: 'Nosūtīts' } } }, local: { invite: 'Nosūtīts' } });
      done += 1;
    }
    return { sent: done };
  }
  if (body.action === 'status') {
    const open = rows.filter(invited);
    const by = (g) => { const x = open.filter((r) => r.group === g); return { invited: x.length, yes: x.filter((r) => r.rsvp === 'yes').length, maybe: x.filter((r) => r.rsvp === 'maybe').length, no: x.filter((r) => r.rsvp === 'no').length, silent: x.filter((r) => !r.rsvp).length }; };
    return { team: by('team'), guest: by('guest'), santa: { joined: rows.filter((r) => r.group === 'team' && r.santa && r.rsvp === 'yes').length, drawn: rows.filter((r) => r.seal).length, seen: rows.filter((r) => r.seal && r.seen).length, notSeen: drawDone(rows) ? rows.filter((r) => r.seal && !r.seen).map((r) => r.name) : [], waiting: drawDone(rows) ? lateWaiting(rows).map((r) => r.name) : [] }, party: partyView(rows) };
  }
  // The draw: 1) tick "Vecīša izlozē" for everyone in, 2) seal each person's recipient into their row.
  // Safe to run again if it stops half way: once any envelope exists, the ticked set is final and only missing envelopes are written.
  if (body.action === 'draw') {
    const sealed = rows.filter((r) => r.seal);
    if (sealed.length && !rows.some((r) => r.inDraw && !r.seal)) return { error: 'already_drawn', status: 409 };
    if (!sealed.length) {
      const inn = rows.filter((r) => r.group === 'team' && ((invited(r) && r.santa && r.rsvp === 'yes') || r.inDraw));
      if (inn.length < 3) return { error: 'too_few', status: 400, count: inn.length };
      if (body.confirm !== true) return { dryRun: true, count: inn.length, names: inn.map((r) => r.name).sort((a, b) => a.localeCompare(b, 'lv')) };
      for (const r of inn) if (!r.inDraw) await patch(r, { props: { 'Vecīša izlozē': { checkbox: true } }, local: { inDraw: true } });
    } else if (body.confirm !== true) return { error: 'resume_needs_confirm', status: 400 };
    const cycle = santaCycle(rows);
    const next = (i) => cycle[(i + 1) % cycle.length];
    // If something was changed by hand between runs, stop rather than give anyone a second giver.
    const clash = cycle.find((r, i) => r.seal && (unseal(r) || {}).t !== next(i).id);
    if (clash) return { error: 'cycle_changed', status: 409, who: clash.name };
    let wrote = 0;
    for (let i = 0; i < cycle.length; i++) {
      if (cycle[i].seal) continue;
      const seal = sealFor(cycle[i], next(i));
      await patch(cycle[i], { props: { 'Vecīša aploksne': rt(seal) }, local: { seal } });
      wrote += 1;
    }
    return { drawn: cycle.length, wrote };
  }
  // Who gives to whom. Only for Kaspars: when someone has lost their name. With body.who, just the matching people.
  if (body.action === 'pairs') {
    const q = typeof body.who === 'string' ? body.who.toLowerCase() : '';
    const pairs = rows.filter((r) => r.seal).map((r) => { const o = unseal(r); return { from: r.name, to: o ? o.n : '?', rsvp: r.rsvp }; })
      .filter((p) => !q || p.from.toLowerCase().includes(q) || p.to.toLowerCase().includes(q))
      .sort((a, b) => a.from.localeCompare(b.from, 'lv'));
    return { pairs, waiting: lateWaiting(rows).map((r) => r.name), pending: rows.filter((r) => r.inDraw && !r.seal).map((r) => r.name) };
  }
  // By hand, for a lone late joiner: give them a recipient. Refuses anyone who already has one.
  if (body.action === 'seal') {
    const from = rows.find((r) => r.id === body.from && r.group === 'team');
    const to = rows.find((r) => r.id === body.to && r.group === 'team');
    if (!from || !to || from.id === to.id) return { error: 'who', status: 400 };
    if (from.seal) return { error: 'has_envelope', status: 409 };
    if (body.confirm !== true) return { dryRun: true, from: from.name, to: to.name };
    const seal = sealFor(from, to);
    await patch(from, { props: { 'Vecīša aploksne': rt(seal), 'Slepenais vecītis': { checkbox: true } }, local: { seal, santa: true } });
    return { sealed: from.name };
  }
  return { error: 'action', status: 400 };
}

module.exports = { state, teamList, claim, answer, admin, play, paid, desk, walkState, walkPay, _tokenFor: tokenFor, _santaCycle: santaCycle, _remindText: remindText };
