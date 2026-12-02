/**
 * Ziemassvētki 2026 — automatic guest invitations from Kaspars's Gmail.
 * Paste into the Apps Script project "Ziemassvētki 2026 ielūgumi" (bound to the guest Sheet), next to sendAll.
 *
 * Flow: Klaudija (Slack #3-ziemassvetki) adds a guest in Notion with Ielūgums = Apstiprināts and an email.
 * Every 10 min autoInvite() asks kanep.es for that "outbox", appends each new person to the Sheet, sends the same
 * LV+EN invitation as sendAll (it calls sendAll), then tells kanep.es which rows went out (Notion → Nosūtīts).
 *
 * One-time setup (Kaspars, in the editor):
 *   1. Project Settings → Script properties → add ZSV_ADMIN_KEY (value from ~/.config/kkc/.env).
 *   2. Run installAutoInvite once (authorise UrlFetch).
 * Stop: run removeAutoInvite. Remove after 22.12.2026.
 */
var ZSV_API = 'https://kanep.es/api/zsv';

function zsvAdmin_(action, extra) {
  const key = PropertiesService.getScriptProperties().getProperty('ZSV_ADMIN_KEY');
  if (!key) throw new Error('ZSV_ADMIN_KEY missing in Script properties');
  const res = UrlFetchApp.fetch(ZSV_API, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify(Object.assign({ admin: key, action: action }, extra || {})),
  });
  if (res.getResponseCode() !== 200) throw new Error('kanep.es ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText());
}

function autoInvite() {
  const out = zsvAdmin_('outbox').outbox || [];
  if (!out.length) return;
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  let fresh = [], already = [];
  try {
    const data = sh.getDataRange().getValues();
    const known = {};
    data.slice(1).forEach(function (r) {
      if (r[4]) known[String(r[4])] = r;                       // E: Notion ID
      if (r[2]) known[String(r[2]).toLowerCase().trim()] = r;   // C: email
    });
    out.forEach(function (g) {
      const hit = known[g.id] || known[g.email.toLowerCase().trim()];
      if (!hit) fresh.push(g);
      else if (hit[5]) already.push(g.id);                      // F filled = mailed before → only fix Notion
    });
    fresh.forEach(function (g) { sh.appendRow([g.name, g.call, g.email, g.link, g.id, '', '']); });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();                                         // sendAll takes the same lock itself
  }
  if (fresh.length) sendAll();                                  // sends every row whose column F is empty
  const after = sh.getDataRange().getValues();
  const sentIds = already.concat(fresh.filter(function (g) {
    return after.some(function (r) { return String(r[4]) === g.id && r[5]; });
  }).map(function (g) { return g.id; }));
  if (sentIds.length) zsvAdmin_('sent', { ids: sentIds });
}

function installAutoInvite() {
  removeAutoInvite();
  ScriptApp.newTrigger('autoInvite').timeBased().everyMinutes(10).create();
  autoInvite();
}

function removeAutoInvite() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'autoInvite') ScriptApp.deleteTrigger(t);
  });
}
