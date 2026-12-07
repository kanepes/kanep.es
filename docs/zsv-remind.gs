/**
 * Ziemassvētki 2026 — one reminder to guests who were mailed but have not answered (plan C, 9.12.2026).
 * Paste into the Apps Script project "Ziemassvētki 2026 ielūgumi" next to autoInvite (uses zsvAdmin_ from zsv-autoinvite.gs).
 *
 * 1. Run remindDryRun → the log shows how many and the first names. Nothing is sent.
 * 2. Kaspars approves the count and the text, then runs remindSilent once. Sent from kaspars@ (the script owner).
 * Each person gets at most one reminder: sent Notion IDs are kept in Script properties (ZSV_REMINDED).
 * The list comes live from kanep.es (action "silent"): Grupa Viesi, Ielūgums Nosūtīts, no RSVP, has an email.
 */
var REMIND_SUBJECT = 'Atgādinājums: Ziemassvētki Kaņepē 22.12 / Reminder: Christmas at Kaņepe';

function remindBody_(g) {
  return [
    g.call + ', sveiciens no Kaņepes!',
    '',
    'Pirms pāris nedēļām aizsūtījām ielūgumu uz Kaņepes Ziemassvētkiem otrdien, 22. decembrī, no 19:00 Skolas ielā 15. Vēl nezinām, vai tiksi.',
    'Lūdzu, pasaki līdz 16. decembrim savā personīgajā lapā (ar to pašu saiti vari arī atbildi mainīt):',
    g.link,
    'Tur var pieteikt arī +1 un, ja gribi, pieteikties stundai aiz bāra, vakariņu gatavošanai vai priekšnesumam. Ja netiec, arī to pasaki: tas palīdz plānot.',
    '',
    '---',
    '',
    'A couple of weeks ago we sent you an invitation to Christmas at Kaņepe on Tuesday, 22 December, from 19:00 at Skolas iela 15. We have not heard from you yet.',
    'Please let us know by 16 December on your personal page (the same link also lets you change your answer):',
    g.link,
    'You can add a +1 there and, if you like, sign up for an hour behind the bar, cooking dinner or a performance. If you cannot come, please say so too: it helps us plan.',
    '',
    'Kaspars',
    'Kaņepes Kultūras centrs',
  ].join('\n');
}

function remindList_() {
  const done = JSON.parse(PropertiesService.getScriptProperties().getProperty('ZSV_REMINDED') || '[]');
  return { done: done, todo: (zsvAdmin_('silent').silent || []).filter(function (g) { return done.indexOf(g.id) < 0; }) };
}

function remindDryRun() {
  const l = remindList_();
  Logger.log('Would send ' + l.todo.length + ' reminders (already reminded: ' + l.done.length + ').');
  Logger.log(l.todo.slice(0, 10).map(function (g) { return g.name; }).join(', '));
  if (l.todo.length) Logger.log('Example:\n' + remindBody_(l.todo[0]));
}

function remindSilent() {
  const l = remindList_();
  const props = PropertiesService.getScriptProperties();
  let sent = 0;
  l.todo.forEach(function (g) {
    try {
      GmailApp.sendEmail(g.email, REMIND_SUBJECT, remindBody_(g), { name: 'Kaspars / Kaņepes Kultūras centrs' });
      l.done.push(g.id); sent += 1;
      props.setProperty('ZSV_REMINDED', JSON.stringify(l.done));
    } catch (e) {
      Logger.log('Failed ' + g.name + ': ' + e);
    }
  });
  Logger.log('Sent ' + sent + ' of ' + l.todo.length + ' reminders.');
}
