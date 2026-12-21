/**
 * Ziemassvētki 2026 — the DCCC donation letter to everyone who answered "yes" (21.–22.12.2026).
 * Lives in the Apps Script project "Ziemassvētki 2026 ielūgumi" next to autoInvite (uses zsvAdmin_ and FROM_NAME).
 *
 * Text: Notion page "Ielūguma teksti", section 11, read at send time. The list comes live from kanep.es (action "lotmail").
 * Each person gets the letter once (sent Notion IDs are kept in Script properties, ZSV_DCCC_SENT), so running it again is safe.
 *
 * dcccDryRun — logs the count, who has no email and one filled-in example. Sends nothing.
 * dcccTest   — sends only to the testers listed in ZSV_LOTTERY_ONLY (Vercel); not counted as sent.
 * dcccSend   — the real send. Refuses to run while ZSV_LOTTERY_ONLY is still set.
 */
function dcccData_() {
  const r = zsvAdmin_('lotmail');
  if (!r.text || !r.text.subject || r.text.body.indexOf('{saite}') < 0 || r.text.body.indexOf('{saite_en}') < 0) throw new Error('Letter not found in Notion (section 11: "Temats:", {saite}, {saite_en})');
  const done = JSON.parse(PropertiesService.getScriptProperties().getProperty('ZSV_DCCC_SENT') || '[]');
  return { text: r.text, testing: r.testing, total: r.total, noEmail: r.noEmail || [], all: r.to || [], done: done, todo: (r.to || []).filter(function (g) { return done.indexOf(g.id) < 0; }) };
}

function dcccBody_(text, g) {
  return text.body.split('{vārds}').join(g.call || g.name).split('{saite_en}').join(g.linkEn).split('{saite}').join(g.link);
}

function dcccDryRun() {
  const d = dcccData_();
  Logger.log('RSVP yes: ' + d.total + ', with email: ' + d.all.length + ', still to send: ' + d.todo.length + ', testing: ' + d.testing);
  Logger.log('No email: ' + d.noEmail.join(', '));
  if (d.all.length) Logger.log('Subject: ' + d.text.subject + '\n\n' + dcccBody_(d.text, d.all[0]).replace(/k=[a-f0-9]+/g, 'k=…'));
}

function dcccTest() {
  const d = dcccData_();
  const testers = d.all.filter(function (g) { return g.tester; });
  if (!d.testing || !testers.length || testers.length > 5) throw new Error('No testers set (ZSV_LOTTERY_ONLY)');
  testers.forEach(function (g) {
    GmailApp.sendEmail(g.email, d.text.subject, dcccBody_(d.text, g), { name: FROM_NAME });
    Logger.log('Test sent: ' + g.name);
  });
}

function dcccSend() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error('Already running');
  try {
    const d = dcccData_();
    if (d.testing) throw new Error('The page is still in test mode (ZSV_LOTTERY_ONLY). Nothing sent.');
    const props = PropertiesService.getScriptProperties();
    let sent = 0;
    d.todo.forEach(function (g) {
      try {
        GmailApp.sendEmail(g.email, d.text.subject, dcccBody_(d.text, g), { name: FROM_NAME });
        d.done.push(g.id); sent += 1;
        props.setProperty('ZSV_DCCC_SENT', JSON.stringify(d.done));
      } catch (e) {
        Logger.log('Failed ' + g.name + ': ' + e);
      }
    });
    Logger.log('Sent ' + sent + ' of ' + d.todo.length + '.');
  } finally {
    lock.releaseLock();
  }
}
