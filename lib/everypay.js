'use strict';
/**
 * EveryPay API: read a payment back, start a one-off payment. Everything that changes when Swedbank moves us to
 * Swedbank Pay (2027) is here. Env: EVERYPAY_API_USERNAME, EVERYPAY_API_SECRET, EVERYPAY_ACCOUNT (default EUR3D1).
 */
const crypto = require('crypto');
const API = 'https://pay.every-pay.eu/api/v4';

const ready = () => !!(process.env.EVERYPAY_API_USERNAME && process.env.EVERYPAY_API_SECRET);
const auth = () => 'Basic ' + Buffer.from(`${process.env.EVERYPAY_API_USERNAME}:${process.env.EVERYPAY_API_SECRET}`).toString('base64');

/** The raw payment, or null when EveryPay does not know it. */
async function fetchPayment(ref) {
  const res = await fetch(`${API}/payments/${ref}?api_username=${encodeURIComponent(process.env.EVERYPAY_API_USERNAME)}`, {
    headers: { Authorization: auth() },
    signal: AbortSignal.timeout(8000),
  });
  if ([400, 404, 422].includes(res.status)) return null;
  if (!res.ok) throw new Error(`EveryPay ${res.status}`);
  return res.json();
}

/** Starts a payment: the address of the payment page and EveryPay's own reference. `description` is what the payer's bank shows (bank links only; ASCII, up to 65). */
async function createPayment({ amount, order, description, returnUrl, locale }) {
  const res = await fetch(`${API}/payments/oneoff`, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_username: process.env.EVERYPAY_API_USERNAME,
      account_name: process.env.EVERYPAY_ACCOUNT || 'EUR3D1',
      amount,
      order_reference: order,
      ...(description && { payment_description: description }),
      nonce: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      customer_url: returnUrl,
      locale,
    }),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.payment_link) throw new Error(`EveryPay ${res.status}: ${JSON.stringify(json.error || '').slice(0, 200)}`);
  return { link: json.payment_link, ref: json.payment_reference || '' };
}

module.exports = { ready, fetchPayment, createPayment };
