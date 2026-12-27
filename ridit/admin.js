const app = $('#app'), dlg = $('#dlg');
const HOME = new URL('../', location.href).href.split(/[?#]/)[0], HERE = location.href.split(/[?#]/)[0];
const DEF = () => ({ theme: '', title: '', points: '301', custom: '', limit: '10', fee: '10', names: ['', ''], props: ['Trefí někdo střed?', 'Skončí nějaká šipka na zemi?', ''] });
const ui = { mode: 'in', msg: '', err: '', busy: false, match: null, create: false, form: DEF(), who: 0, secs: 20, q: '', email: '' };
let S = null, session = JSON.parse(store.get('sipky_spravce') || 'null');

// ---------- přihlášení ----------
async function auth(path, body, token, method = 'POST') {
  let r; try { r = await fetch(CFG.url + '/auth/v1/' + path, { method, headers: { apikey: CFG.key, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('Nejde se připojit. Zkontrolujte internet.'), { net: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const c = j.error_code || j.code || '';
  throw Object.assign(new Error({ invalid_credentials: 'E-mail nebo heslo nesedí.', email_not_confirmed: 'Nejdřív potvrďte e-mail odkazem, který Vám přišel.', weak_password: 'Heslo je moc slabé, dejte aspoň 8 znaků.', over_email_send_rate_limit: 'E-mailů už odešlo moc. Zkuste to za hodinu.', user_already_exists: 'Účet už existuje, přihlaste se.', same_password: 'Nové heslo musí být jiné než staré.' }[c] || 'Přihlášení se nepovedlo. Zkuste to znovu.'), { status: r.status });
}
function keep(s) { session = s && { a: s.access_token, r: s.refresh_token, e: Date.now() + (s.expires_in || 3600) * 1000 }; store.set('sipky_spravce', session ? JSON.stringify(session) : null); }
let fresh;
bearer = async () => {
  if (!session) return null;
  if (session.e - Date.now() < 60000) await (fresh ||= auth('token?grant_type=refresh_token', { refresh_token: session.r }).then(keep).catch(e => { if (!e.net) keep(null); else throw e; }).finally(() => { fresh = null; }));
  return session?.a;
};
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('access_token')) { keep({ access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token'), expires_in: +hash.get('expires_in') }); if (hash.get('type') === 'recovery') ui.mode = 'new'; }
if (hash.get('error')) ui.err = 'Odkaz z e-mailu už neplatí. Nechte si poslat nový.';
if (location.hash) history.replaceState(null, '', HERE);

const run = live(() => null, s => {
  S = s; if (s.admin) loadPosters(null, 'bratri');
  if (!S.matches.some(m => m.id === ui.match)) ui.match = S.matches[0]?.id;
  draw();
});

function login() {
  const M = { in: ['Přihlášení správce', 'Přihlásit'], up: ['Nastavit heslo poprvé', 'Vytvořit účet správce'], lost: ['Zapomenuté heslo', 'Poslat odkaz'], new: ['Nové heslo', 'Uložit heslo'] }[ui.mode];
  const pw = ui.mode !== 'lost', em = ui.mode !== 'new';
  return `<main class="join">${board({ players: [{ pool: 1 }, { pool: 1 }], status: 'open', points: '' })}<h1>Řízení sázek</h1><form class="paper stack" data-form="login"><h3>${M[0]}</h3>${em ? `<label class="f">E-mail<input type="email" id="email" data-u="email" value="${esc(ui.email)}" autocomplete="username" required></label>` : ''}${pw ? `<label class="f">Heslo<input type="password" id="pass" minlength="8" autocomplete="${ui.mode === 'in' ? 'current-password' : 'new-password'}" required></label>` : ''}${ui.err ? `<p class="err">${esc(ui.err)}</p>` : ''}${ui.msg ? `<p><b>${esc(ui.msg)}</b></p>` : ''}<button class="btn big">${M[1]}</button><div class="row wrap">${ui.mode !== 'in' ? '<button type="button" class="btn ghost mini" data-a="mode" data-v="in">Už mám heslo</button>' : '<button type="button" class="btn ghost mini" data-a="mode" data-v="up">Jsem tu poprvé</button><button type="button" class="btn ghost mini" data-a="mode" data-v="lost">Zapomenuté heslo</button>'}</div></form><p><a href="../" style="color:var(--gold)">Přejít na stránku pro hosty</a></p></main>`;
}
function draw() {
  if (!session || ui.mode === 'new') return paint(app, login());
  if (!S) return paint(app, '<main class="join"><p>Načítám…</p></main>');
  if (!S.admin) return paint(app, '<main class="join"><h2>Tenhle účet hru řídit nemůže</h2><p>Odhlaste se a použijte e-mail správce.</p><button class="btn" data-a="out">Odhlásit</button></main>');
  const m = S.matches.find(q => q.id === ui.match), creating = ui.create || !m;
  paint(app, `<header class="top"><b>Řízení sázek</b><div class="row"><span class="num cred" title="Podíl kasina ze všech sázek">${nf(S.casino)} <small>pokladna kasina</small></span><button class="btn ghost mini" data-a="out">Odhlásit</button></div></header>
  <main class="adm"><section class="stack"><button class="btn big" data-a="new">Založit hru</button>${S.matches.map(q => `<button class="mbtn" data-a="match" data-v="${q.id}" aria-pressed="${!creating && q.id === ui.match}"><b>${esc(q.title)}</b><span class="soft small">Hra na ${q.points}. ${STATUS[q.status]}.</span></button>`).join('')}${S.matches.length || S.board.length ? '<button class="btn mini" data-a="reset" style="margin-top:14px;background:var(--sisal)">Začít nový večer</button>' : ''}</section>
  <section class="main">${creating ? form() : control(m)}</section>
  <section class="stack paper"><h3>Pozvěte hosty</h3><div class="qr"><img src="../qr.svg" alt="QR kód se stránkou pro hosty"></div><button class="btn ghost" data-a="copy">Zkopírovat odkaz</button><h3 style="margin-top:12px">Hosté (${S.board.length})</h3><div class="list">${S.board.map(g => `<div class="row between"><span class="grow" style="overflow-wrap:anywhere">${esc(g.name)}<br><span class="soft small">${kr(g.credits)}${g.staked ? `, ve hře ${nf(g.staked)}` : ''}</span></span><button class="btn ghost mini" data-a="kick" data-v="${g.id}" aria-label="Odebrat: ${esc(g.name)}">Odebrat</button></div>`).join('') || '<p class="soft">Zatím nikdo. Nechte hosty naskenovat kód.</p>'}</div></section></main>`);
}
function form() {
  const f = ui.form, P = ['301', '401', '501', '701', 'jine'];
  return `<form class="paper stack" data-form="create" style="gap:20px"><h2>Nová šipková stávka</h2>
  <div class="stack" style="gap:7px"><b>Vzhled hry</b><div class="chips"><button type="button" class="chip" data-a="theme" data-v="" aria-pressed="${!f.theme}">Terč</button><button type="button" class="chip" data-a="theme" data-v="bratri" aria-pressed="${f.theme === 'bratri'}">Souboj bratrů</button></div>${f.theme ? `<div class="pform">${poster({ theme: f.theme, status: 'open', points: f.points === 'jine' ? f.custom : f.points, players: f.names.map((n, i) => ({ name: n || `${i + 1}. bratr` })) })}<div class="stack"><p class="soft small">Jméno musí sedět k fotce: první hráč je vlevo, druhý vpravo.</p><button type="button" class="btn ghost" data-a="swap">Prohodit jména</button></div></div>` : ''}</div>
  <div class="stack" style="gap:7px"><b>Na kolik bodů se hraje?</b><div class="chips">${P.map(p => `<button type="button" class="chip" data-a="points" data-v="${p}" aria-pressed="${f.points === p}">${p === 'jine' ? 'Jiný počet' : p}</button>`).join('')}</div>${f.points === 'jine' ? `<input type="number" id="custom" data-f="custom" min="2" max="10001" placeholder="Třeba 170" aria-label="Počet bodů" value="${esc(f.custom)}" required>` : ''}</div>
  <div class="stack" style="gap:7px"><div class="row between"><b>Kolik hráčů? ${f.names.length}</b><div class="row"><button type="button" class="btn ghost mini" data-a="less" ${f.names.length <= 2 ? 'disabled' : ''} aria-label="Ubrat hráče">−</button><button type="button" class="btn ghost mini" data-a="more" ${f.names.length >= (f.theme ? 2 : 8) ? 'disabled' : ''} aria-label="Přidat hráče">+</button></div></div>
  <div class="names">${f.names.map((n, i) => `<div class="row"><i style="width:12px;align-self:stretch;border-radius:3px;background:${COLORS[i]}"></i><input type="text" id="n${i}" data-n="${i}" maxlength="24" placeholder="Jméno ${i + 1}. hráče" aria-label="Jméno ${i + 1}. hráče" value="${esc(n)}" required></div>`).join('')}</div></div>
  <div class="names"><label class="f">Podíl kasina v %<input type="number" id="fee" data-f="fee" min="0" max="30" value="${esc(f.fee)}" required></label><label class="f">Tip na délku: hranice v minutách<input type="number" id="limit" data-f="limit" min="1" max="240" value="${esc(f.limit)}" required></label></div>
  <div class="stack" style="gap:7px"><b>Otázky pro kombo tiket</b><p class="soft small">Odpověď je ano, nebo ne. Prázdné se nepoužijí.</p>${f.props.map((q, i) => `<input type="text" id="q${i}" data-q="${i}" maxlength="80" placeholder="Další otázka" aria-label="Otázka ${i + 1}" value="${esc(q)}">`).join('')}</div>
  <label class="f">Název hry (nepovinný)<input type="text" id="title" data-f="title" maxlength="60" placeholder="Když ho nevyplníte, použijí se jména hráčů" value="${esc(f.title)}"></label>
  <div class="row wrap"><button class="btn big" style="width:auto;flex:1">Založit a přijímat sázky</button>${S.matches.length ? '<button type="button" class="btn ghost" data-a="back">Zpět</button>' : ''}</div></form>`;
}
function control(m) {
  const pools = `<div class="stack">${m.players.map((p, i) => `<div class="pl" style="--c:${COLORS[i]}"><strong>${esc(p.name)}</strong><span>${m.winner === p.id ? 'Vítěz. ' : ''}Vsazeno ${kr(p.pool)}<b class="num">${x(oddsWin(m, p))}</b></span></div>`).join('')}</div>`;
  const head = `<div><h2 style="font-size:44px;overflow-wrap:anywhere">${esc(m.title)}</h2><p class="soft">Hra na ${m.points}. ${STATUS[m.status]}. Kasino bere ${m.fee} %. Tiketů ${m.combos}, proroctví ${m.prophets}.</p></div>`;
  if (m.status === 'open') return `<div class="stack paper" style="gap:22px">${head}<div class="duo">${hero(m)}${pools}</div>${m.players.length === 2 ? `<button class="btn ghost" data-a="look" data-v="${m.theme ? '' : 'bratri'}">${m.theme ? 'Vrátit terč místo plakátu' : 'Použít plakát Souboj bratrů'}</button>` : ''}<button class="btn big" data-a="start">Uzavřít sázky a začít hrát</button><button class="btn ghost" data-a="cancel">Zrušit hru a vrátit sázky</button></div>`;
  if (m.status !== 'live') return `<div class="stack paper" style="gap:22px">${winner(m) ? `<div><h2 style="font-size:44px">Vyhrává ${esc(winner(m).name)}</h2><p class="soft">${esc(m.title)}, hra na ${m.points} za ${mmss(m.secs)}.</p></div>` : head}<div class="duo">${hero(m)}${pools}</div>${m.prophet_won ? `<p>Jackpot proroka bere <b>${esc(m.prophet_won)}</b>.</p>` : ''}<button class="btn big" data-a="again">Odveta se stejnými hráči</button></div>`;
  const f = m.flash && !m.flash.result ? m.flash : null, w = m.players[ui.who] ? m.players[ui.who].name : m.players[0].name;
  const Q = [`${w}: trefí teď střed?`, `${w}: hodí teď přes 60?`, `${w}: mine terč aspoň jednou?`, `${w}: trefí dvacítku?`, `${w}: hodí teď pod 20?`, `${w}: spadne mu šipka?`];
  const over = f && Date.parse(f.ends_at) <= now();
  if (f && !over) { clearTimeout(ui.t); ui.t = setTimeout(draw, Date.parse(f.ends_at) - now() + 100); }
  const fl = f ? `<div class="call stack"><div class="row between"><h2>${esc(f.question)}</h2>${over ? '' : `<b class="num" style="font-size:52px" data-until="${f.ends_at}"></b>`}</div>${over ? '' : `<div class="bar"><i data-bar="${f.ends_at}"></i></div>`}<p>Vsadilo ${f.count} hostů. Na Ano leží ${nf(f.yes)}, na Ne ${nf(f.no)}.</p><div class="yn"><button class="btn green" data-a="res" data-v="yes">Ano</button><button class="btn red" data-a="res" data-v="no">Ne</button></div><button class="btn ghost" data-a="res" data-v="void">Zrušit a vrátit kredity</button></div>`
    : `<div class="stack"><div class="chips">${m.players.map((p, i) => `<button class="chip" data-a="who" data-v="${i}" aria-pressed="${ui.who === i}">${esc(p.name)}</button>`).join('')}</div><div class="names">${Q.map(q => `<button class="btn ghost" style="text-align:left" data-a="flash" data-v="${esc(q)}">${esc(q.slice(w.length + 2).replace(/^./, c => c.toUpperCase()))}</button>`).join('')}</div><form class="row" data-form="flash"><input type="text" id="fq" data-u="q" maxlength="100" placeholder="Vlastní otázka na ano, nebo ne" aria-label="Vlastní otázka" value="${esc(ui.q)}" required><button class="btn">Spustit</button></form><div class="chips">${[15, 20, 30, 45].map(n => `<button class="chip" data-a="secs" data-v="${n}" aria-pressed="${ui.secs === n}">${n} s</button>`).join('')}</div></div>`;
  return `<div class="stack paper" style="gap:24px"><div class="row between wrap">${head}<b class="num clock" data-since="${m.started_at}"></b></div><div class="stack"><h3>Bleskovka</h3>${fl}</div>
  ${m.props.length ? `<div class="stack box"><h3>Stalo se během hry?</h3>${m.props.map(r => `<div class="row between"><span class="grow">${esc(r.question)}</span><button class="${r.result ? 'btn green mini' : 'btn ghost mini'}" data-a="prop" data-v="${r.id}" aria-pressed="${!!r.result}">${r.result ? 'Ano, stalo se' : 'Označit, že ano'}</button></div>`).join('')}<p class="soft small">Co do konce neoznačíte, platí jako Ne.</p></div>` : ''}
  <div class="stack box"><h3>Konec hry: kdo vyhrál?</h3><div class="wins">${m.players.map((p, i) => `<button class="btn" style="--c:${COLORS[i]}" data-a="win" data-v="${p.id}">${esc(p.name)}</button>`).join('')}</div></div><button class="btn ghost" data-a="cancel">Zrušit hru a vrátit sázky</button></div>`;
}
function ask(html, yes, cls = '') {
  return new Promise(ok => { dlg._win = null; dlg.innerHTML = `<form method="dialog" class="stack">${html}<div class="row wrap"><button class="btn ${cls}" value="1">${esc(yes)}</button><button class="btn ghost" value="" formnovalidate>Zpět</button></div></form>`; dlg.returnValue = ''; dlg.onclose = () => ok(dlg.returnValue === '1'); dlg.showModal(); });
}
async function act(fn, args, ok) {
  if (ui.busy) return; ui.busy = true;
  try { const r = await rpc(fn, args); if (ok) toast(ok); return r ?? true; } catch (e) { toast(e.message); } finally { ui.busy = false; await run(true); }
}
const cur = () => S.matches.find(m => m.id === ui.match);
const fire = q => act('admin_flash', { p_match: ui.match, p_question: q, p_secs: ui.secs }, 'Bleskovka běží.');
const A = {
  close: () => dlg.close(), mode: v => { ui.mode = v; ui.err = ui.msg = ''; draw(); }, out: () => { keep(null); S = null; ui.mode = 'in'; draw(); },
  new: () => { ui.create = true; draw(); }, back: () => { ui.create = false; draw(); }, match: v => { ui.create = false; ui.match = v; ui.who = 0; draw(); },
  theme: v => { ui.form.theme = v; if (v) ui.form.names.length = 2; draw(); }, swap: () => { ui.form.names.reverse(); draw(); },
  look: async v => { await act('admin_theme', { p_match: ui.match, p_theme: v || null }); },
  points: v => { ui.form.points = v; draw(); }, more: () => { ui.form.names.push(''); draw(); }, less: () => { ui.form.names.pop(); draw(); },
  who: v => { ui.who = +v; draw(); }, secs: v => { ui.secs = +v; draw(); },
  copy: async () => { try { await navigator.clipboard.writeText(HOME); toast('Odkaz zkopírován.'); } catch { toast(HOME); } },
  start: () => act('admin_start', { p_match: ui.match }, 'Hra začala.'), flash: fire, res: v => act('admin_flash_resolve', { p_flash: cur().flash.id, p_result: v }, v === 'void' ? 'Kredity jsou zpět.' : 'Vyplaceno.'),
  prop: v => act('admin_prop', { p_prop: v, p_result: !cur().props.find(r => r.id === v).result }),
  again: () => { const m = cur(), std = ['301', '401', '501', '701'].includes(String(m.points)); const q = m.props.map(r => r.question); while (q.length < 3) q.push(''); ui.form = { theme: m.theme || '', title: '', points: std ? String(m.points) : 'jine', custom: std ? '' : String(m.points), limit: String(m.limit_min), fee: String(m.fee), names: m.players.map(p => p.name), props: q }; ui.create = true; draw(); },
  async win(v) {
    const m = cur(), s = Math.floor((now() - Date.parse(m.started_at)) / 1000), id = m.id;
    if (await ask(`<h2>Vyhrává ${esc(m.players.find(p => p.id === v).name)}?</h2><p>Sázky se hned vyplatí a nejde to vrátit. Když jste hodiny vypnuli pozdě, opravte délku.</p><div class="row"><label class="f grow">Minuty<input type="number" id="dm" min="0" max="999" value="${Math.floor(s / 60)}" required></label><label class="f grow">Sekundy<input type="number" id="ds" min="0" max="59" value="${s % 60}" required></label></div>`, 'Ukončit a vyplatit'))
      if (await act('admin_finish', { p_match: id, p_winner: v, p_secs: Math.floor(+$('#dm').value) * 60 + Math.floor(+$('#ds').value) }, 'Vyplaceno.')) { const f = S.matches.find(q => q.id === id); if (winner(f)) showWin(f); }
  },
  async cancel() { const id = ui.match; if (await ask('<h2>Zrušit hru?</h2><p>Čekající sázky se vrátí hostům.</p>', 'Zrušit hru', 'red')) act('admin_cancel', { p_match: id }, 'Hra je zrušená.'); },
  async kick(v) { const g = S.board.find(q => q.id === v); if (await ask(`<h2>Odebrat hosta?</h2><p>${esc(g.name)} přijde o kredity i sázky.</p>`, 'Odebrat', 'red')) act('admin_remove_guest', { p_guest: v }); },
  async reset() { if (await ask('<h2>Začít nový večer?</h2><p>Smažou se všechny hry, sázky i pokladna kasina. Hosté zůstanou a dostanou znovu 1 000 kreditů. Vrátit to nejde.</p>', 'Smazat a začít znovu', 'red')) act('admin_reset', {}, 'Všichni mají 1 000 kreditů.'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v); });
document.addEventListener('input', e => { const d = e.target.dataset, v = e.target.value; if (d.f) ui.form[d.f] = v; if (d.n) { ui.form.names[d.n] = v; const b = document.querySelectorAll('.pform .pband b')[d.n]; if (b) b.textContent = v || `${+d.n + 1}. bratr`; } if (d.q) ui.form.props[d.q] = v; if (d.u) ui[d.u] = v; });
document.addEventListener('submit', async e => {
  const k = e.target.dataset.form; if (!k) return; e.preventDefault(); if (ui.busy) return;
  if (k === 'create') {
    const f = ui.form, id = await act('admin_create_match', { p_title: f.title, p_points: +(f.points === 'jine' ? f.custom : f.points), p_limit: +f.limit, p_fee: +f.fee, p_players: f.names, p_props: f.props }, 'Hra je založená, hosté můžou sázet.');
    if (id && f.theme) await act('admin_theme', { p_match: id, p_theme: f.theme });
    if (id) { ui.match = id; ui.create = false; ui.who = 0; ui.form = DEF(); draw(); scrollTo(0, 0); }
  } else if (k === 'flash') { const q = ui.q; if (await fire(q)) { ui.q = ''; draw(); } }
  else {
    const email = ui.email.trim(), password = $('#pass')?.value; ui.err = ui.msg = ''; ui.busy = true;
    try {
      if (ui.mode === 'in') { keep(await auth('token?grant_type=password', { email, password })); await run(true); }
      else if (ui.mode === 'up') { const r = await auth('signup?redirect_to=' + encodeURIComponent(HERE), { email, password }); if (r.access_token) { keep(r); await run(true); } else { ui.mode = 'in'; ui.msg = 'Poslali jsme Vám e-mail. Klepněte na odkaz v něm a pak se tu přihlaste.'; } }
      else if (ui.mode === 'lost') { await auth('recover?redirect_to=' + encodeURIComponent(HERE), { email }); ui.msg = 'Odkaz na nové heslo je na cestě do e-mailu.'; }
      else { await auth('user', { password }, await bearer(), 'PUT'); ui.mode = 'in'; toast('Heslo je uložené.'); await run(true); }
    } catch (q) { ui.err = q.message; }
    ui.busy = false; draw();
  }
});
draw(); run();
