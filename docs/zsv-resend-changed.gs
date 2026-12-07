/**
 * Ziemassvētki 2026 — resend the invitation when a guest's email was changed in Notion (decided 07.12.2026).
 * Lives in the Apps Script project "Ziemassvētki 2026 ielūgumi" (uses SHEET_ID, sendAll, zsvAdmin_).
 *
 * Who: guests already mailed (Ielūgums Nosūtīts) who have not answered (kanep.es action "silent").
 * When the email in Notion differs from column C of the Sheet, the row gets the new address, columns F/G are cleared
 * and sendAll sends the same invitation from kaspars@. Klaudija (or anyone) only edits E-pasts in Notion.
 *
 * resendChangedDryRun — logs who would get it. Sends nothing.
 * installResendChanged — every 10 min (separate trigger from autoInvite). removeResendChanged — stops it.
 */
function resendChanged_(dry) {
  const list = zsvAdmin_('silent', { noText: true }).silent || [];
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  const changed = [];
  try {
    const data = sh.getDataRange().getValues();
    list.forEach(function (g) {
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][4]) !== g.id) continue;
        const old = String(data[i][2]).toLowerCase().trim();
        if (data[i][5] && old !== g.email.toLowerCase().trim()) {
          changed.push(g.name + ': ' + old + ' -> ' + g.email);
          if (!dry) sh.getRange(i + 1, 3, 1, 5).setValues([[g.email, g.link, g.id, '', '']]);
        }
        break;
      }
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();                     // sendAll takes the same lock itself
  }
  Logger.log((dry ? 'Would resend ' : 'Resending ') + changed.length + (changed.length ? ': ' + changed.join('; ') : ''));
  if (!dry && changed.length) sendAll();
}

function resendChanged() { resendChanged_(false); }
function resendChangedDryRun() { resendChanged_(true); }

function installResendChanged() {
  removeResendChanged();
  ScriptApp.newTrigger('resendChanged').timeBased().everyMinutes(10).create();
}

function removeResendChanged() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'resendChanged') ScriptApp.deleteTrigger(t);
  });
}
