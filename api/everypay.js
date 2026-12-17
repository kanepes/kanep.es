'use strict';
/**
 * EveryPay callback → Notion "🎁 Ziedojumi" (setup: klkc-biedriba, projects/ziedojumi-online/README.md).
 * The callback only says "this payment changed". Nothing in it is trusted: the payment is read back from EveryPay with
 * our own credentials, so a made-up call cannot create a row. Safe to repeat: one row per payment, found by "EveryPay ID".
 * Env: EVERYPAY_API_USERNAME, EVERYPAY_API_SECRET, DONATIONS_NOTION_TOKEN, DONATIONS_DB (database id)
 */
const EVERYPAY = 'https://pay.every-pay.eu/api/v4';
const NOTION = 'https://api.notion.com/v1';
const CAUSES = { eixidnui8j: 'Sofa Sessions', 'SOFA SESSIONS': 'Sofa Sessions', sekfpgc2sf: 'Biedrība vispārēji' }; // LinkPay tokens
const STATUS = {
  settled: 'Veiksmīgs', failed: 'Atcelts', abandoned: 'Atcelts', voided: 'Atcelts',
  refunded: 'Atmaksāts', charged_back: 'Atmaksāts', chargebacked: 'Atmaksāts',
}; // anything else is still in progress: 'Gaida'
const WALLETS = { apple_pay: 'Apple Pay', google_pay: 'Google Pay' };

function reference(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = Object.fromEntries(new URLSearchParams(body)); }
  }
  const ref = (req.query && req.query.payment_reference) || (body && body.payment_reference);
  return typeof ref === 'string' && /^[A-Za-z0-9_-]{20,128}$/.test(ref) ? ref : null;
}

/** The only EveryPay-specific part. Swedbank replaces EveryPay with Swedbank Pay during 2027: then rewrite this function. */
async function readPayment(ref) {
  const { EVERYPAY_API_USERNAME: user, EVERYPAY_API_SECRET: secret } = process.env;
  const res = await fetch(`${EVERYPAY}/payments/${ref}?api_username=${encodeURIComponent(user)}`, {
    headers: { Authorization: 'Basic ' + Buffer.from(`${user}:${secret}`).toString('base64') },
    signal: AbortSignal.timeout(8000),
  });
  if ([400, 404, 422].includes(res.status)) return null; // no such payment
  if (!res.ok) throw new Error(`EveryPay ${res.status}`);
  const p = await res.json();
  const token = String(p.order_reference || '').split('/')[0];
  return {
    ref,
    amount: Number(p.initial_amount),
    at: p.transaction_time || p.payment_created_at,
    cause: CAUSES[token] || 'Cits projekts',
    status: STATUS[p.payment_state] || 'Gaida',
    method: p.ob_details ? 'Bankas pārskaitījums' : WALLETS[p.cc_details && p.cc_details.wallet_source] || (p.cc_details ? 'Visa/Mastercard' : null),
  };
}

async function notion(method, path, body) {
  const res = await fetch(NOTION + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.DONATIONS_NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Notion ${res.status}: ${json.message || ''}`);
  return json;
}

async function save(p) {
  const db = process.env.DONATIONS_DB;
  const found = await notion('POST', `/databases/${db}/query`, { filter: { property: 'EveryPay ID', rich_text: { equals: p.ref } }, page_size: 1 });
  const properties = { Statuss: { select: { name: p.status } }, Summa: { number: p.amount }, Datums: { date: { start: p.at } } };
  if (p.method) properties.Metode = { select: { name: p.method } };
  if (found.results.length) return notion('PATCH', `/pages/${found.results[0].id}`, { properties }); // fees and notes stay as they are
  properties.Atsauce = { title: [{ text: { content: `${p.cause} ${new Date(p.at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Riga' })}` } }] };
  properties['EveryPay ID'] = { rich_text: [{ text: { content: p.ref } }] };
  properties['Mērķis'] = { select: { name: p.cause } };
  return notion('POST', '/pages', { parent: { database_id: db }, properties });
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const ref = reference(req);
  if (!ref) return res.status(400).json({ error: 'payment_reference' });
  if (['EVERYPAY_API_USERNAME', 'EVERYPAY_API_SECRET', 'DONATIONS_NOTION_TOKEN', 'DONATIONS_DB'].some((k) => !process.env[k])) {
    return res.status(503).json({ error: 'not_configured' });
  }
  try {
    const payment = await readPayment(ref);
    if (!payment) return res.status(404).json({ error: 'unknown_payment' });
    await save(payment);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('everypay', e.message); // a non-200 answer makes EveryPay send the callback again
    return res.status(502).json({ error: 'upstream' });
  }
};
