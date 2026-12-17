'use strict';
// Shared by api/everypay.js and api/sofa-report.js. Notion ids are not secret; the token is (DONATIONS_NOTION_TOKEN, Vercel only).
const IDS = {
  donations: '831d0f6d-95d6-419c-9101-68d571d2d9c3', // 🎁 Ziedojumi
  program: '1495c317-1a4a-8055-a1a8-e256da53a513', // PROGRAM
  page: '4395c317-1a4a-81fc-b62e-dca490ef3b27', // Sofa Sessions ziedojumi
};

async function notion(method, path, body) {
  const res = await fetch('https://api.notion.com/v1' + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.DONATIONS_NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Notion ${res.status}: ${json.message || ''}`);
  return json;
}

/** Every result of a paged query (POST) or block list (GET). */
async function all(method, path, body) {
  const out = [];
  for (let cursor; ;) {
    const page = method === 'GET'
      ? await notion('GET', `${path}?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`)
      : await notion('POST', path, { ...body, page_size: 100, ...(cursor && { start_cursor: cursor }) });
    out.push(...page.results);
    if (!page.has_more) return out;
    cursor = page.next_cursor;
  }
}

const rigaDay = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Riga' });

module.exports = { IDS, notion, all, rigaDay };
