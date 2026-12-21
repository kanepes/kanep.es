#!/usr/bin/env python3
"""Builds a self-contained design preview of src/ziemassvetki.html for review as a claude.ai Artifact.

The preview is the real page with an in-page stand-in for /api/zsv (made-up people, nothing is saved) and a small
bar on top for switching between views. Usage: python3 scripts/zsv-preview.py <output.html> [izloze]
With "izloze": the copy for reviewing the DCCC raffle, opens on it (variants A and B).
"""
import base64, re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'src' / 'ziemassvetki.html').read_text(encoding='utf-8')
LOT = len(sys.argv) > 2 and sys.argv[2] == 'izloze'
photo = 'data:image/jpeg;base64,' + base64.b64encode((root / 'public' / 'assets' / 'zsv-sniegaviri.jpg').read_bytes()).decode()
font = base64.b64encode((root / 'public' / 'assets' / 'fonts' / 'BravoRG.woff2').read_bytes()).decode()

def once(text, old, new):
    assert text.count(old) == 1, old[:70]
    return text.replace(old, new)

style = re.search(r'<style>(.*?)</style>', src, re.S).group(1)
body = re.search(r'<body>(.*?)<script>', src, re.S).group(1)
js = re.search(r'<script>(.*?)</script>', src, re.S).group(1)
fonts_link = re.search(r'<link href="https://fonts.googleapis.com[^>]*>', src).group(0)

# --- styles: inline the KKC typeface, follow the Artifact page contract (explicit background, side gutters) ---
style = re.sub(r'@font-face \{[^}]*\}', '@font-face { font-family:"BravoRG"; src:url("data:font/woff2;base64,%s") format("woff2"); font-display:swap; }' % font, style, count=1)
style = once(style, 'html { background:var(--board); }', ':root { color-scheme:dark; }\n  html { background:var(--board); }')
style = once(style, 'line-height:1.5; min-height:100vh; overflow-x:hidden;', 'line-height:1.5; overflow-x:hidden; background-color:var(--board);')
style = once(style, 'body::before { content:""; position:fixed; inset:-10%; z-index:-1;', 'body::before { content:""; position:fixed; inset:-10%; z-index:0;')
style = once(style, '.wrap { max-width:600px; margin:0 auto; padding:14px 12px 64px; }',
             '.wrap { position:relative; z-index:1; max-width:600px; margin:0 auto; padding-block:14px 64px; padding-left:max(16px, env(safe-area-inset-left, 0px)); padding-right:max(16px, env(safe-area-inset-right, 0px)); }')
style = once(style, '.wrap { max-width:1120px; padding:22px 24px 72px; }',
             '.wrap { max-width:1120px; padding-block:22px 72px; padding-left:max(24px, env(safe-area-inset-left, 0px)); padding-right:max(24px, env(safe-area-inset-right, 0px)); }')
style += """
  /* review bar: not part of the design */
  .review { border:1.5px dashed rgba(237,232,223,.4); border-radius:14px; padding:12px 14px 14px; margin:0 0 18px; color:var(--chalk); }
  .review p { margin:0 0 10px; font-size:14px; line-height:1.45; color:var(--dim); max-width:70ch; }
  .review p b { color:var(--chalk); }
  .scenes { display:flex; flex-wrap:wrap; gap:6px; }
  .scenes button { background:none; border:1px solid var(--line); color:var(--chalk); border-radius:999px; padding:8px 12px 7px; cursor:pointer; }
  .scenes button[aria-pressed="true"] { background:var(--cream); color:var(--ink); border-color:var(--cream); }
  .mail { background:#fff; color:#1f1f1f; border-radius:12px; padding:20px 18px 24px; max-width:640px; margin:0 auto; font:15.5px/1.55 Arial, Helvetica, sans-serif; overflow-wrap:anywhere; }
  .mail p { margin:0 0 14px; } .mail a, .maillink { color:#0b57d0; text-decoration:underline; background:none; border:0; padding:0; font:inherit; text-align:left; cursor:pointer; overflow-wrap:anywhere; }
  .mail dl { display:grid; grid-template-columns:auto minmax(0, 1fr); gap:3px 12px; margin:0 0 18px; padding:0 0 14px; border-bottom:1px solid #ddd; font-size:14px; } .mail dt { color:#666; } .mail dd { margin:0; } .mail hr { border:0; border-top:1px solid #ddd; margin:20px 0; }
  .scenes button:focus-visible, .lang button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
"""

# --- body: add the review bar ---
review = """
  <div class="review" role="region" aria-label="Maketa skati">
    <p><b>Makets komentēšanai.</b> Cilvēki ir izdomāti, un nekas netiek saglabāts. Pārslēdz skatus, izmēģini talonu un atstāj komentāru pie vietas, kas jāmaina.</p>
    <div class="scenes">
LOTBTNS      <button type="button" class="mono" id="sc-team" data-scene="team">Komanda</button>
      <button type="button" class="mono" id="sc-guest" data-scene="guest">Viesis</button>
      <button type="button" class="mono" id="sc-done" data-scene="done">Pēc atbildes</button>
      <button type="button" class="mono" id="sc-pick" data-scene="pick">Vārda izvēle</button>
      <button type="button" class="mono" id="sc-santa" data-scene="santa">Vecītis izlozēts</button>
      <button type="button" class="mono" id="sc-late" data-scene="late">Pārdomāja pēc izlozes</button>
      <button type="button" class="mono" id="sc-wait" data-scene="wait">Gaida pāri</button>
    </div>
  </div>
"""
lot_buttons = '''      <button type="button" class="mono" id="sc-mail" data-scene="mail">1. E-pasts</button>
      <button type="button" class="mono" id="sc-lota" data-scene="lota">2. Atverot saiti</button>
      <button type="button" class="mono" id="sc-lotdone" data-scene="lotdone">3. Pēc ziedojuma</button>
      <button type="button" class="mono" id="sc-lotend" data-scene="lotend">Pēc 20:25</button>
      <button type="button" class="mono" id="sc-desk" data-scene="desk">Galds ieejā</button>
'''
review = review.replace('LOTBTNS', lot_buttons if LOT else '')
if LOT:
    review = re.sub(r'<p><b>.*?</p>', '<p><b>Makets.</b> Cilvēki un summas ir izdomātas, nekas netiek apmaksāts. Zem šī rāmja lapa ir tāda, kādu to redzēs viesis.</p>', review, flags=re.S)
    review = re.sub(r'\n      <button[^\n]*data-scene="(team|guest|done|pick|santa|late|wait)"[^\n]*', '', review)
body = once(body, '<div class="wrap">', '<div class="wrap">' + review)
body = once(body, '<button type="button" class="mono" data-lang="lv"', '<button type="button" class="mono" id="lang-lv" data-lang="lv"')
body = once(body, '<button type="button" class="mono" data-lang="en"', '<button type="button" class="mono" id="lang-en" data-lang="en"')

# --- script: replace the network with made-up data ---
mock = r"""
  var SLOTS = ['19:00', '20:00', '21:00', '22:00', '23:00', '00:00'], CAP = 2, DB = [], LOT = null;
  function seed() {
    var mk = function (i, name, group, x) {
      var r = { id: 'mock-' + i, name: name, call: name.split(' ')[0], group: group, rsvp: null, plus: '', parts: [], shift: null, act: '', santa: false, inDraw: false, wish: '', note: '', show: false, claimed: false, answered: false };
      for (var k in x || {}) r[k] = x[k];
      return r;
    };
    return [
      mk(1, 'Anna Paraugs', 'team', { rsvp: 'yes', show: true, santa: true, wish: 'kaut kas ēdams', answered: true, claimed: true }),
      mk(2, 'Jānis Piemērs', 'team', { rsvp: 'yes', show: true, santa: true, wish: 'grāmata vai plate', parts: ['bar'], shift: '20:00', plus: 'Elza', answered: true, claimed: true }),
      mk(3, 'Līga Testa', 'team', { rsvp: 'yes', show: true, santa: true, answered: true, claimed: true }),
      mk(4, 'Pēteris Jaunais', 'team'), mk(8, 'Rasa Rīta', 'team'), mk(9, 'Toms Tehniķis', 'team'), mk(10, 'Zane Bāra', 'team'), mk(11, 'Ilga Tīrā', 'team'),
      mk(5, 'Marta Viešņa', 'guest', { rsvp: 'yes', show: true, parts: ['bar', 'act'], shift: '20:00', act: 'DJ sets, 45 min', answered: true }),
      mk(6, 'DJ Kaimiņš', 'guest', { call: 'DJ Kaimiņš', rsvp: 'maybe', show: true, parts: ['cook'], answered: true }),
      mk(7, 'Oto Gaidāmais', 'guest')
    ];
  }
  function viewOf(me) {
    var going = DB.filter(function (r) { return r.rsvp === 'yes'; });
    var bar = {}; SLOTS.forEach(function (s) { bar[s] = 0; });
    DB.forEach(function (r) { if (r.rsvp && r.rsvp !== 'no' && r.parts.indexOf('bar') >= 0 && r.shift) bar[r.shift] += 1; });
    var count = function (k) { return DB.filter(function (r) { return r.rsvp && r.rsvp !== 'no' && r.parts.indexOf(k) >= 0; }).length; };
    var santa = null;
    if (me.group === 'team') {
      var cycle = DB.filter(function (r) { return r.inDraw; }), mine = null;
      if (cycle.indexOf(me) >= 0) mine = cycle[(cycle.indexOf(me) + 1) % cycle.length];
      else if (me.to) mine = DB.filter(function (r) { return r.id === me.to; })[0];
      if (!cycle.length) santa = { state: 'open', count: DB.filter(function (r) { return r.group === 'team' && r.santa && r.rsvp === 'yes'; }).length };
      else if (mine) santa = { state: 'drawn', to: { name: mine.name, wish: mine.wish }, away: me.rsvp === 'no' };
      else santa = { state: me.santa && me.rsvp === 'yes' ? 'waiting' : 'late', lateOpen: true };
    }
    return {
      me: { call: me.call, group: me.group, rsvp: me.rsvp, plus: me.plus, parts: me.parts, shift: me.shift, act: me.act, santa: me.santa, wish: me.wish, note: me.note, show: me.answered ? me.show : true, answered: me.answered, plusAllowed: true },
      party: { yes: going.length + going.filter(function (r) { return r.plus; }).length, maybe: DB.filter(function (r) { return r.rsvp === 'maybe'; }).length,
        who: going.filter(function (r) { return r.show; }).map(function (r) { return { n: r.call, g: r.group }; }), bar: bar, cap: CAP, acts: count('act'), cooks: count('cook') },
      santa: santa, slots: SLOTS,
      lottery: LOT && { mode: LOT.mode, open: LOT.open, price: 10, max: 300, mine: LOT.mine, total: LOT.total, count: LOT.count,
        dccc: { link: 'https://example.org/', bank: ['Saņēmējs: (precizē DCCC)', 'IBAN: UA00 0000 0000 0000', 'SWIFT: XXXXXXXX'] } }
    };
  }
  function give(a) { var out = []; for (var i = 0; i < Math.floor(a / 10); i++) out.push(++LOT.count); LOT.total += a; return out; }
  function route(method, b) {
    if (b.desk) {
      if (b.action === 'find') return b.no >= 1 && b.no <= LOT.count ? { found: { no: b.no, name: ['Anna Paraugs', 'Jānis Piemērs', 'Marta Viešņa'][b.no % 3] } } : { error: 'no_ticket' };
      var given = null;
      if (b.action === 'sell') { if (!b.name || !(b.amount >= 10 && b.amount <= 300)) return { error: 'amount' }; given = { name: b.name, amount: b.amount, numbers: give(b.amount) }; if (b.kind === 'cash') LOT.cash += b.amount; }
      return { desk: { mode: LOT.mode, total: LOT.total, count: LOT.count, cash: LOT.cash, last: LOT.count }, given: given };
    }
    if (b.lottery === 'click') return {};
    if (b.lottery) { LOT.mine = LOT.mine.concat(give(b.amount)); return viewOf(DB.filter(function (r) { return r.id === b.k; })[0]); } // A: as if the guest had just come back from the bank
    var find = function (id) { return DB.filter(function (r) { return r.id === id; })[0]; };
    if (method === 'GET' && b.t) return { team: DB.filter(function (r) { return r.group === 'team' && !r.claimed; }).map(function (r) { return { p: r.id, n: r.name }; }) };
    if (method === 'GET') { var who = find(b.k); return who ? viewOf(who) : { error: 'unknown' }; }
    if (b.pick) { var p = find(b.pick); if (!p || p.claimed) return { error: 'taken' }; p.claimed = true; return { k: p.id }; }
    var me = find(b.k); if (!me) return { error: 'unknown' };
    var coming = b.rsvp !== 'no', parts = coming ? b.parts : [];
    var shift = parts.indexOf('bar') >= 0 ? b.shift : null;
    me.rsvp = b.rsvp; me.parts = parts; me.shift = shift; me.act = parts.indexOf('act') >= 0 ? b.act : ''; me.plus = coming ? b.plus : '';
    var inMe = me.inDraw || !!me.to;
    me.santa = me.group === 'team' && (inMe || (b.rsvp === 'yes' && !!b.santa)); me.wish = me.santa ? b.wish : ''; me.note = b.note; me.show = !!b.show; me.answered = true;
    var w = DB.filter(function (r) { return r.group === 'team' && r.rsvp === 'yes' && r.santa && !r.inDraw && !r.to; });
    if (DB.some(function (r) { return r.inDraw; }) && w.length >= 2) w.forEach(function (r, i) { r.to = w[(i + 1) % w.length].id; });
    return viewOf(me);
  }
  function api(method, body) {
    return new Promise(function (done) { setTimeout(function () { done(route(method, body)); }, 160); });
  }
"""
js = re.sub(r"  function api\(method, body\) \{.*?\n  \}\n", lambda m: mock, js, count=1, flags=re.S)
assert 'function route(' in js
js = once(js, "var qs = new URLSearchParams(location.search);", "var qs = new URLSearchParams('');")
js = once(js, "store.get('zsv_k') || ''", "''")
js = once(js, "src: '/assets/zsv-sniegaviri.jpg'", "src: '%s'" % photo)
js = once(js, "location.hash === '#izloze'", "false")
js, n = re.subn(r"history\.replaceState\(null, '', location\.pathname \+ .*?\)\); ", "", js, count=1)
assert n == 1
js = once(js, "var link = location.origin + location.pathname + '?k=' + S.k;", "var link = 'https://kanep.es/zsv?k=a1b2c3d4e5f6a7';")
scenes = r"""
  var SCENES = { team: 'mock-4', guest: 'mock-7', done: 'mock-2', pick: '', santa: 'mock-1', late: 'mock-4', wait: 'mock-8', mail: '', lota: 'mock-5', lotdone: 'mock-5', lotend: 'mock-5', desk: '' };
  function scene(name) {
    DB = seed();
    if (name === 'santa' || name === 'late' || name === 'wait') DB.forEach(function (r) { if (r.group === 'team' && r.santa) r.inDraw = true; });
    // Rasa changed her mind after the draw and waits for a pair; in "late", Pēteris joining pairs them.
    if (name === 'late' || name === 'wait') DB.forEach(function (r) { if (r.id === 'mock-8') { r.rsvp = 'yes'; r.santa = true; r.answered = true; r.claimed = true; } });
    LOT = /^lot|desk/.test(name) ? { mode: 'A', open: name !== 'lotend', mine: name === 'lotdone' || name === 'lotend' ? [12, 13, 31] : [], total: 470, count: 47, cash: 60 } : null;
    S.desk = name === 'desk' ? 'galds' : ''; S.given = null; S.lotNote = ''; S.toLot = false;
    S.k = SCENES[name]; S.team = name === 'pick' ? 'komanda' : ''; S.fresh = false; S.editing = false; S.err = ''; S.dealt = false; S.view = 'loading';
    document.querySelectorAll('.scenes button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-scene') === name)); });
    if (name === 'mail') return mail();
    start();
  }
MAILFN  document.querySelectorAll('.scenes button').forEach(function (b) { b.addEventListener('click', function () { scene(b.getAttribute('data-scene')); }); });
  chrome();
  scene(START);
})();
"""
MAIL = r"""
  function mail() {
    var J = 'https://send.monobank.ua/jar/AEwiwdL3CH', I = 'https://www.instagram.com/p/DhIrFzqiJEf/';
    var P = function (s) { return el('p', { text: s }); }, A = function (h) { return el('a', { href: h, target: '_blank', rel: 'noopener', text: h }); };
    var go = function (txt) { return el('p', {}, [txt, el('br'), el('button', { type: 'button', class: 'maillink', text: 'https://kanep.es/zsv?k=a1b2c3d4e5f6a7#izloze', on: { click: function () { scene('lota'); scrollTo(0, document.querySelector('.review').offsetHeight + 20); } } })]); };
    app.textContent = ''; app.className = '';
    app.appendChild(el('article', { class: 'mail' }, [
      el('dl', {}, [el('dt', { text: 'No' }), el('dd', { text: 'Kaspars Kondratjuks' }), el('dt', { text: 'Kam' }), el('dd', { text: 'Marta (tikai tie, kas atbildējuši “nākšu”)' }), el('dt', { text: 'Temats' }), el('dd', { text: 'Drīz tiekamies! Un ziedojums DCCC atbalstam' })]),
      P('Sveiki, Marta!'),
      P('Vai viss gatavs pasākumam? Tas jau ir drīz, ļoti tevi gaidīsim, un izskatās, ka būs jautra ballīte.'),
      P('Bet, kamēr plānojām savu pasākumu, diemžēl saņēmām bēdīgas ziņas no kolēģiem.')
    ].concat(T.lv.lot.p.map(P), [
      P('Katrs, kurš piedalās loterijā, var laimēt īpašas balvas no Rūsas, Austras un KKC. 10 € = viens numurs jeb viena iespēja laimēt. Jo vairāk ziedo, jo vairāk iespēju: par 20 € divas, par 50 € piecas.'),
      go('Piedalīties var līdz 22.12. plkst. 20:25, izloze plkst. 20:30:'),
      el('p', {}, ['Nevēlies piedalīties loterijā, bet gribi noziedot? Tieši DCCC krājkontā:', el('br'), A(J)]),
      el('p', {}, ['DCCC ieraksts par ziedojumu vākšanu:', el('br'), A(I)]),
      P('Kaspars no KKC komandas'), el('hr'),
      P('Hi Marta!'),
      P('Are you ready for the party? It is almost here, we can’t wait to see you, and it looks like it will be a fun one.'),
      P('But while we were planning our party, we sadly received bad news from our colleagues.')
    ], T.en.lot.p.map(P), [
      P('Everyone who takes part in the lottery has a chance to win special prizes from Rūsa, Austra and KKC. €10 = one number, or one chance to win. The more you donate, the more chances you have: two for €20, five for €50.'),
      go('You can take part until 22 December, 20:25. The draw is at 20:30:'),
      el('p', {}, ['Don’t want to join the lottery, just donate? Directly to the DCCC fundraiser:', el('br'), A(J)]),
      el('p', {}, ['DCCC post about the fundraiser:', el('br'), A(I)]),
      P('Kaspars from the KKC team')
    ])));
  }
"""
scenes = scenes.replace('MAILFN', MAIL if LOT else '  function mail() {}\n')
js = once(js, "  window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });\n", "")
js = once(js, "  chrome();\n  start();\n})();\n", scenes.replace('START', "'lota'" if LOT else "'team'"))

head = '<title>Izloze DCCC — ielūguma lapas makets</title>\n<meta name="claude:search" content="Makets izlozes sadaļai Ziemassvētku ielūguma lapā: E-pasts viesim, ziedojuma bloks lapas augšā, numuri pēc maksājuma un galda skats ieejā. Skatus pārslēdz ar pogām augšā. Tumšs ziņojumu dēlis ar papīra kartītēm; dati izdomāti.">' if LOT else '<title>Ziemassvētku ielūguma makets</title>'
out = """<!DOCTYPE html>
<html lang="lv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
%s
<meta name="claude:viewport-fit-sides" content="cover">
%s
<style>%s</style></head><body>
%s<script>%s</script></body></html>
""" % (head, fonts_link.replace('<link href', '<link rel="stylesheet" href').replace(' rel="stylesheet">', '>'), style, body, js)
pathlib.Path(sys.argv[1]).write_text(out, encoding='utf-8')
print('wrote', sys.argv[1], len(out), 'bytes')
