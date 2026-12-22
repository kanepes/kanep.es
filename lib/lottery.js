'use strict';
/**
 * Izloze DCCC (KKC Ziemassvētki, 22.12.2026): 10 € = one number, every further 10 € = one more.
 * One row in the Notion tickets DB = one number. The number is Notion's own auto-increment ID, so two people paying at
 * the same moment can never get the same one. Deleting a row leaves a gap; a number is never reused.
 *
 * Env (Vercel only):
 *   ZSV_LOTTERY        A = money through the association (EveryPay) · B = straight to DCCC · anything else = off (default)
 *   ZSV_TICKETS_DB     tickets database: Vārds (title), Numurs (ID), Summa (number), Veids (select), Maksājums (text), Viesis (relation)
 *   ZSV_LOTTERY_UNTIL  when the page stops giving numbers (the jar is being filled)
 *   ZSV_LOTTERY_ONLY   while testing: guest row IDs (comma-separated) that see the section; empty = everyone
 *   ZSV_DCCC_LINK, ZSV_DCCC_BANK   B only: donation link; bank details, lines separated by "|"
 *   ZSV_DESK_CODE      code of the table view (?galds=…): cash, numbers for a +1, whose number is it
 */
const everypay = require('./everypay');

const PRICE = 10;
const MAX = 300; // per payment; more is one more payment
const KIND = { self: 'Tieši DCCC', card: 'EveryPay', cash: 'Skaidrā naudā' };

module.exports = ({ notion, isMock, env }) => {
  const mode = () => { const m = (process.env.ZSV_LOTTERY || '').toUpperCase(); return m === 'A' || m === 'B' ? m : ''; };
  const open = () => Date.now() < Date.parse(process.env.ZSV_LOTTERY_UNTIL || '2026-12-22T20:25:00+02:00');
  const plainId = (s) => String(s).replace(/-/g, '').trim().toLowerCase();
  /** During the test only the listed people see the section and can pay. */
  const allowed = (guest) => { const only = (process.env.ZSV_LOTTERY_ONLY || '').split(',').map(plainId).filter(Boolean); return !only.length || only.includes(plainId(guest)); };
  const euros = (v) => { const n = Number(v); return Number.isInteger(n) && n >= PRICE && n <= MAX ? n : null; };

  let cache = { at: 0, list: null };
  const mock = { list: [], next: 1, orders: new Map() };
  if (isMock()) for (const [name, n] of [['Anna Paraugs', 2], ['Jānis Piemērs', 1], ['Marta Viešņa', 3]]) for (let i = 0; i < n; i++) mock.list.push({ no: mock.next++, name, sum: PRICE, kind: KIND.self, ref: 'seed' + name, guest: '' });

  const text = (p) => ((p && (p.rich_text || p.title)) || []).map((r) => r.plain_text).join('');
  const toTicket = (page) => {
    const p = page.properties || {};
    return {
      id: page.id, no: p.Numurs && p.Numurs.unique_id ? p.Numurs.unique_id.number : null, name: text(p['Vārds']), sum: (p.Summa && p.Summa.number) || 0,
      kind: p.Veids && p.Veids.select ? p.Veids.select.name : '', ref: text(p['Maksājums']), guest: (((p.Viesis && p.Viesis.relation) || [])[0] || {}).id || '',
    };
  };
  async function query(filter) {
    const out = []; let cursor;
    do {
      const j = await notion('POST', `/databases/${env('ZSV_TICKETS_DB')}/query`, { page_size: 100, ...(filter && { filter }), ...(cursor && { start_cursor: cursor }) });
      out.push(...(j.results || []).map(toTicket));
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    return out;
  }
  async function load(force) {
    if (isMock()) return mock.list;
    if (!force && cache.list && Date.now() - cache.at < 15000) return cache.list;
    cache = { at: Date.now(), list: await query() };
    return cache.list;
  }
  const byRef = async (ref) => (isMock() ? mock.list.filter((x) => x.ref === ref) : query({ property: 'Maksājums', rich_text: { equals: ref } }));

  // Slips handed out by hand for cash (22.12): these numbers are never given online. The row that lands on one becomes the cash row.
  const HELD = (process.env.ZSV_HELD || '44,56').split(',').map(Number).filter(Boolean);
  async function create(x) {
    for (;;) {
      const t = await createRow(x);
      if (!HELD.includes(t.no)) return t;
      const held = { name: `Skaidrā nauda (lapiņa ${t.no})`, sum: PRICE, kind: KIND.cash, ref: `held-${t.no}`, guest: '' };
      if (isMock()) Object.assign(t, held);
      else {
        const rt = (s) => [{ text: { content: s } }];
        await notion('PATCH', `/pages/${t.id}`, { properties: { 'Vārds': { title: rt(held.name) }, Summa: { number: held.sum }, Veids: { select: { name: held.kind } }, 'Maksājums': { rich_text: rt(held.ref) }, Viesis: { relation: [] } } });
      }
      console.log('zsv held number', t.no);
    }
  }
  async function createRow(x) {
    if (isMock()) { const made = { ...x, id: `t${mock.next}`, no: mock.next++ }; mock.list.push(made); return made; }
    const rt = (s) => [{ text: { content: s } }];
    return toTicket(await notion('POST', '/pages', {
      parent: { database_id: env('ZSV_TICKETS_DB') },
      properties: {
        'Vārds': { title: rt(x.name) }, Summa: { number: x.sum }, Veids: { select: { name: x.kind } }, 'Maksājums': { rich_text: rt(x.ref) },
        ...(x.guest && { Viesis: { relation: [{ id: x.guest }] } }),
      },
    }));
  }
  async function drop(x) {
    if (isMock()) { mock.list.splice(mock.list.indexOf(x), 1); return; }
    await notion('PATCH', `/pages/${x.id}`, { archived: true });
  }

  /** Numbers for one payment. Safe to repeat with the same ref: only what is missing gets written. */
  async function issue({ guest, name, amount, kind, ref }) {
    const want = Math.floor(amount / PRICE);
    let have = await byRef(ref);
    const todo = [];
    for (let i = have.length; i < want; i++) todo.push({ guest, name, kind, ref, sum: i === 0 ? amount - PRICE * (want - 1) : PRICE });
    if (todo.length) {
      const made = [];
      for (let i = 0; i < todo.length; i += 3) made.push(...await Promise.all(todo.slice(i, i + 3).map(create)));
      // The return page and the bank's callback may arrive together: whatever is over the paid count goes, lowest numbers stay.
      const seen = new Map([...made, ...await byRef(ref)].map((x) => [x.id, x]));
      have = [...seen.values()].sort((a, b) => a.no - b.no);
      for (const extra of have.slice(want)) await drop(extra);
      have = have.slice(0, want);
    }
    cache.at = 0;
    return have.map((x) => x.no).sort((a, b) => a - b);
  }

  const totals = (list) => ({ total: list.reduce((s, x) => s + x.sum, 0), count: list.length });

  /** What the page shows. A problem here must never take the invitation down with it. */
  async function view(guest, fresh = []) {
    if (!mode() || !allowed(guest)) return null;
    try {
      const list = await load(fresh.length > 0);
      const mine = [...new Set([...list.filter((x) => x.guest === guest).map((x) => x.no), ...fresh])].sort((a, b) => a - b);
      const out = { mode: mode(), open: open(), price: PRICE, max: MAX, mine, ...totals(list) };
      if (mode() === 'B') out.dccc = isMock()
        ? { link: 'https://example.org/dccc', bank: ['Saņēmējs: (precizē DCCC)', 'IBAN: UA00 0000 0000 0000', 'SWIFT: XXXXXXXX'] }
        : { link: process.env.ZSV_DCCC_LINK || '', bank: (process.env.ZSV_DCCC_BANK || '').split('|').map((s) => s.trim()).filter(Boolean) };
      return out;
    } catch (e) {
      console.error('zsv lottery', e.message);
      return null;
    }
  }

  // ---- A: EveryPay ----
  async function pay({ amount, order, base, lang }) {
    if (isMock()) {
      const ref = `mock-${order}`;
      mock.orders.set(ref, { payment_state: 'settled', order_reference: order, initial_amount: amount });
      return { link: `${base}?payment_reference=${ref}`, ref };
    }
    if (!everypay.ready()) throw Object.assign(new Error('EveryPay env missing'), { status: 500 });
    return everypay.createPayment({ amount, order, description: 'Ziedojums DCCC atbalstam', returnUrl: base, locale: lang === 'en' ? 'en' : 'lv' });
  }
  const payment = async (ref) => (isMock() ? mock.orders.get(ref) || null : everypay.ready() ? everypay.fetchPayment(ref) : null);

  // Guests who paid but never came back from the bank: their payment references wait on the guest row (`pays`), and each one
  // without numbers is read back from EveryPay. A payment settled less than a minute ago is left to the return page.
  const dead = new Set(); // will never be paid; remembered per instance only to save calls
  async function catchUp(people) {
    const todo = people.flatMap((g) => g.pays.map((ref) => ({ g, ref }))).filter((x) => !dead.has(x.ref));
    if (!todo.length) return 0;
    const have = new Set((await load(true)).map((x) => x.ref));
    let given = 0;
    const check = async ({ g, ref }) => {
      const p = await payment(ref);
      if (p && ['abandoned', 'voided'].includes(p.payment_state)) dead.add(ref); // a failed card can be tried again on the same payment
      if (!p || p.payment_state !== 'settled') return;
      if (Date.now() - Date.parse(p.transaction_time || p.payment_created_at || 0) < 60000) return;
      given += (await issue({ guest: g.id, name: g.name, amount: Number(p.initial_amount), kind: KIND.card, ref })).length;
    };
    const open = todo.filter((x) => !have.has(x.ref));
    for (let i = 0; i < open.length; i += 5) await Promise.all(open.slice(i, i + 5).map((x) => check(x).catch((e) => console.error('zsv catchUp', e.message))));
    return given;
  }

  // ---- the table ----
  async function desk(body) {
    if (body.action === 'find') {
      const hit = (await load(true)).find((x) => x.no === Number(body.no));
      return hit ? { found: { no: hit.no, name: hit.name, kind: hit.kind } } : { error: 'no_ticket', status: 404 };
    }
    let given = null;
    if (body.action === 'sell') {
      const amount = euros(body.amount);
      const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
      if (!amount || !name || !/^[a-f0-9]{8,32}$/.test(body.ref || '')) return { error: 'amount', status: 400 };
      given = { name, amount, numbers: await issue({ guest: '', name, amount, kind: body.kind === 'self' ? KIND.self : KIND.cash, ref: `galds:${body.ref}` }) };
    }
    const list = await load(true);
    const cash = list.filter((x) => x.kind === KIND.cash).reduce((s, x) => s + x.sum, 0);
    return { desk: { mode: mode(), ...totals(list), cash, last: list.reduce((m, x) => Math.max(m, x.no || 0), 0) }, given };
  }

  return { mode, open, allowed, euros, issue, catchUp, view, pay, payment, desk, KIND };
};
