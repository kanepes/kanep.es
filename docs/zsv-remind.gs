/**
 * Ziemassvētki 2026 — one reminder to guests who were mailed but have not answered (plan C, 9.12.2026).
 * Lives in the Apps Script project "Ziemassvētki 2026 ielūgumi" next to autoInvite (uses zsvAdmin_ from zsv-autoinvite.gs).
 *
 * Text: Notion page "Ielūguma teksti", section "10. Atgādinājums viesiem" — read at send time, so edits there count
 * until the moment it runs. The list comes live from kanep.es (action "silent"): Grupa Viesi, Ielūgums Nosūtīts,
 * no RSVP, has an email. Sent from kaspars@ (the script owner). Each person gets at most one reminder
 * (sent Notion IDs are kept in Script properties, ZSV_REMINDED).
 *
 * remindDryRun   — logs the count, first names and one filled-in example. Sends nothing.
 * scheduleRemind — one-off trigger: remindSilent runs on 9.12.2026 at 10:00 (Riga), then removes its trigger.
 * cancelRemind   — removes that trigger.
 */
function remindData_() {
  const done = JSON.parse(PropertiesService.getScriptProperties().getProperty('ZSV_REMINDED') || '[]');
  const r = zsvAdmin_('silent');
  if (!r.text || !r.text.subject || r.text.body.indexOf('{saite}') < 0) throw new Error('Reminder text not found in Notion (section 10, "Temats:" line, {saite})');
  return { text: r.text, done: done, todo: (r.silent || []).filter(function (g) { return done.indexOf(g.id) < 0; }) };
}

function remindBody_(text, g) {
  return text.body.split('{vārds}').join(g.call || g.name).split('{saite}').join(g.link);
}

function remindDryRun() {
  const d = remindData_();
  Logger.log('Would send ' + d.todo.length + ' reminders (already reminded: ' + d.done.length + ').');
  Logger.log(d.todo.slice(0, 10).map(function (g) { return g.name; }).join(', '));
  if (d.todo.length) Logger.log('Subject: ' + d.text.subject + '\n\n' + remindBody_(d.text, d.todo[0]));
}

function remindSilent() {
  cancelRemind();
  const d = remindData_();
  const props = PropertiesService.getScriptProperties();
  let sent = 0;
  d.todo.forEach(function (g) {
    try {
      GmailApp.sendEmail(g.email, d.text.subject, remindBody_(d.text, g), { name: 'Kaspars / Kaņepes Kultūras centrs' });
      d.done.push(g.id); sent += 1;
      props.setProperty('ZSV_REMINDED', JSON.stringify(d.done));
    } catch (e) {
      Logger.log('Failed ' + g.name + ': ' + e);
    }
  });
  Logger.log('Sent ' + sent + ' of ' + d.todo.length + ' reminders.');
}

function scheduleRemind() {
  cancelRemind();
  ScriptApp.newTrigger('remindSilent').timeBased().at(new Date('2026-12-09T10:00:00+02:00')).create();
  Logger.log('remindSilent scheduled for 2026-12-09 10:00 Riga.');
}

function cancelRemind() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'remindSilent') ScriptApp.deleteTrigger(t);
  });
}
