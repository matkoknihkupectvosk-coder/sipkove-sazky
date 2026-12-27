const ui = { tab: 'game', match: null, player: null, winAmt: 100, legs: {}, comboAmt: 100, min: '', sec: '', flashAmt: 50, flashOff: null, err: '', busy: false };
let S = null, token = store.get('sipky_host');
const app = $('#app'), sheet = $('#sheet'), dlg = $('#dlg');
const run = live(() => token, on);

const btnp = (a, v, on, t, cls = 'chip') => `<button class="${cls}" data-a="${a}" data-v="${esc(v)}" aria-pressed="${!!on}">${t}</button>`;
function stake(id, val, max = Infinity) {
  const c = Math.min(S.me.credits, max);
  return `<div class="stake"><input type="number" inputmode="numeric" id="${id}" data-amt="${id}" value="${esc(val)}" min="10" max="${c}" aria-label="Počet kreditů"><div class="coins">${[50, 100, 250].filter(n => n <= c).map(n => `<button class="coin" data-a="amt" data-v="${id}:${n}" aria-label="Vsadit ${n}">${n}</button>`).join('')}${c >= 10 ? `<button class="coin all" data-a="amt" data-v="${id}:${c}">${max < S.me.credits ? 'Max' : 'Vše'}</button>` : ''}</div></div>`;
}
function on(s) {
  const old = S; S = s; if (s.me) s.matches.forEach(m => loadPosters(token, m.theme));
  if (token && !s.me) { token = null; store.set('sipky_host', null); }
  if (old?.me && s.me) {
    const was = Object.fromEntries(old.bets.map(b => [b.id, b.status]));
    const done = s.bets.filter(b => was[b.id] === 'open' && b.status !== 'open');
    done.filter(b => b.kind === 'flash').forEach(b => b.status === 'won' ? toast(`Vyšlo to! Získáváte ${kr(b.payout)}.`, true) : toast(b.status === 'void' ? `Bleskovka zrušena, ${kr(b.amount)} zpět.` : 'Bleskovka nevyšla.'));
    s.matches.forEach(m => { const o = old.matches.find(q => q.id === m.id); if (o && o.status !== 'cancelled' && m.status === 'cancelled') toast('Zápas je zrušený, sázky jsou zpět.'); });
    const f = s.matches.find(m => m.flash && !m.flash.result && Date.parse(m.flash.ends_at) > now())?.flash;
    if (f && !old.matches.some(m => m.flash?.id === f.id)) navigator.vibrate?.(150);
  }
  if (!s.matches.some(m => m.id === ui.match)) { ui.match = s.matches[0]?.id; resetDraft(); }
  else if (['finished', 'cancelled'].includes(cur().status) && ['open', 'live'].includes(s.matches[0].status) && !old?.matches.some(m => m.id === s.matches[0].id)) { ui.match = s.matches[0].id; resetDraft(); }
  draw();
  // vítěz se ukáže i tomu, kdo měl konec hry se zhasnutým mobilem nebo si stránku obnovil
  if (s.me) {
    const w = s.matches.filter(m => winner(m) && !seen().includes(m.id) && now() - Date.parse(m.ended_at) < 6 * 3600e3 && (s.bets.some(b => b.match_id === m.id) || old?.matches.some(q => q.id === m.id && q.status === 'live'))).sort((a, b) => Date.parse(b.ended_at) - Date.parse(a.ended_at));
    if (w.length) { store.set('sipky_videl', JSON.stringify([...seen(), ...w.map(m => m.id)].slice(-30))); result(w[0]); }
  }
}
const cur = () => S.matches.find(m => m.id === ui.match);
function resetDraft() { ui.player = null; ui.legs = {}; ui.min = ui.sec = ''; }
const mine = (m, kind) => S.bets.filter(b => b.match_id === m.id && b.kind === kind);

const seen = () => JSON.parse(store.get('sipky_videl') || '[]');
function result(m) {
  store.set('sipky_videl', JSON.stringify([...seen(), m.id].slice(-30)));
  showWin(m, () => {
    const b = S.bets.filter(q => q.match_id === m.id && q.status !== 'void'), d = b.reduce((a, q) => a + q.payout - q.amount, 0);
    return b.length ? `<p class="num" style="font-size:54px;color:${d >= 0 ? 'var(--green)' : 'var(--red)'}">${d > 0 ? '+' : ''}${nf(d)}</p><p class="soft">Vaše bilance v kreditech</p>` : '';
  });
}

function draw() {
  if (ui.spinning && $('#wheel')) return;
  if (!S) return paint(app, '<div class="join"><p>Načítám…</p></div>');
  if (!S.me) {
    paint(sheet, '');
    return paint(app, `<main class="join">${board({ players: [{ pool: 1 }, { pool: 1 }], status: 'open', points: '' })}<h1>Šipkové sázky</h1><p>Vsaďte si na šipky. Začínáte s 1 000 kredity a hraje se jen o ně, ne o peníze.</p><form class="paper stack" data-form="join"><label class="f">Vaše přezdívka<input type="text" id="nick" maxlength="20" autocomplete="nickname" required></label>${ui.err ? `<p class="err">${esc(ui.err)}</p>` : ''}<button class="btn big" ${ui.busy ? 'disabled' : ''}>Vstoupit do hry</button></form></main>`);
  }
  const m = cur(), t = (k, h) => `<section data-tab="${k}" class="stack ${k === 'game' ? '' : 'paper'} ${ui.tab === k ? 'on' : ''}">${h}</section>`;
  paint(app, `<header class="top"><b>${esc(S.me.name)}</b><span class="num cred">${nf(S.me.credits)} <small>${kr(S.me.credits).split(' ').pop()}</small></span></header><main class="guest">${t('game', rescue() + (m ? game(m) : '<div class="paper empty stack"><h2>Zatím se nehraje</h2><p class="soft">Jakmile správce založí hru, objeví se tady sama.</p></div>'))}${t('bets', bets())}${t('board', rank())}</main><nav class="tabs">${btnp('tab', 'game', ui.tab === 'game', 'Hra', '')}${btnp('tab', 'bets', ui.tab === 'bets', 'Moje sázky', '')}${btnp('tab', 'board', ui.tab === 'board', 'Pořadí', '')}</nav>`);
  flash(); est();
}
function game(m) {
  const pick = S.matches.length > 1 ? `<div class="chips">${S.matches.map(q => btnp('match', q.id, q.id === m.id, esc(q.title) + (q.status === 'live' ? ' (hraje se)' : ''))).join('')}</div>` : '';
  const my = mine(m, 'winner'), open = m.status === 'open';
  const pl = m.players.map((p, i) => {
    const sum = my.filter(b => b.pick.player === p.id).reduce((a, b) => a + b.amount, 0);
    const sub = m.winner === p.id ? 'Vítěz' : sum ? `Vsadili jste ${kr(sum)}` : p.pool ? `Leží tu ${kr(p.pool)}` : 'Zatím nikdo nevsadil';
    return `<button class="pl" style="--c:${COLORS[i]}" data-a="player" data-v="${p.id}" aria-pressed="${open ? ui.player === p.id : sum > 0}" ${open ? '' : 'disabled'}><strong>${esc(p.name)}</strong><span>${sub}<b class="num">${x(oddsWin(m, p))}</b></span></button>`;
  }).join('');
  const ch = m.players.find(p => p.id === ui.player);
  return `${pick}<div class="duo"><div>${hero(m)}</div><div class="paper stack"><div><h2>${m.status === 'open' ? 'Na koho vsadíte?' : winner(m) ? 'Vyhrává ' + esc(winner(m).name) : esc(m.title)}</h2><p class="soft">Hra na ${m.points}. ${STATUS[m.status]}${winner(m) ? ` za ${mmss(m.secs)}` : ''}.</p></div><div class="pls ${m.players.length === 2 ? 'two' : ''}">${pl}</div>${open && ch ? `<div class="stack">${stake('winAmt', ui.winAmt)}<button class="btn big" data-a="betWin" ${ui.busy ? 'disabled' : ''}>Vsadit na: ${esc(ch.name)}</button><p class="soft small" id="winEst"></p></div>` : ''}<p class="soft small">${m.status === 'live' ? 'Sázky na vítěze jsou uzavřené. Čekejte na bleskovky.' : open ? `Vsadit můžete i na víc hráčů. Kurz se mění podle toho, jak sázejí ostatní.${m.fee ? ` Kasino si bere ${m.fee} %.` : ''}` : ''}</p></div></div><div class="side">${combo(m)}${prophet(m)}</div>`;
}
function legsOf(m) {
  return [{ k: 'winner', t: 'Kdo vyhraje?', o: m.players.map(p => [p.id, p.name]), q: .9 * m.players.length }, { k: 'duration', t: 'Jak dlouho se bude hrát?', o: [['under', `Do ${m.limit_min} min`], ['over', 'Déle']], q: 1.8 },
    ...m.props.map(r => ({ k: 'prop', id: r.id, t: r.question, o: [['yes', 'Ano'], ['no', 'Ne']], q: 1.8 }))];
}
function combo(m) {
  const b = mine(m, 'combo')[0];
  if (b) return `<div class="paper tiket stack"><h3>Váš tiket</h3><p>${b.label.split(' + ').map(esc).join('<br>')}</p><p><b>${kr(b.amount)}</b> za kurz <b>${x(b.odds)}</b>. ${{ open: `Když vyjde všechno, získáte ${kr(Math.floor(b.amount * b.odds))}.`, won: `Vyšel! Získali jste ${kr(b.payout)}.`, lost: 'Tentokrát nevyšel.', void: 'Vrácený.' }[b.status]}</p></div>`;
  if (m.status !== 'open') return '';
  const L = legsOf(m), sel = L.filter(l => ui.legs[l.id || l.k]);
  const o = Math.round(sel.reduce((a, l) => a * l.q, 1) * cut(m) * 10 + 1e-9) / 10;
  return `<div class="paper tiket stack"><h3>Kombo tiket</h3><p class="soft">Spojte 2 až 4 tipy. Musí vyjít všechny, jeden tiket na hru.</p>${L.map(l => `<div class="leg"><b>${esc(l.t)}</b><div class="chips">${l.o.map(([v, n]) => btnp('leg', (l.id || l.k) + '|' + v, ui.legs[l.id || l.k] === v, esc(n))).join('')}</div></div>`).join('')}${sel.length >= 2 ? `${sel.length > 4 ? '<p><b>Nejvýš 4 tipy, jeden odeberte.</b></p>' : `<p class="num" style="font-size:36px">Kurz ${x(o)}</p>${stake('comboAmt', ui.comboAmt, 300)}<button class="btn big" data-a="betCombo" ${ui.busy ? 'disabled' : ''}>Podat tiket</button><p class="soft small" id="comboEst" data-o="${o}"></p>`}` : ''}</div>`;
}
function prophet(m) {
  const b = mine(m, 'prophet')[0], jack = 200 + Math.floor(m.prophets * 50 * cut(m));
  if (b) return `<div class="stack paper"><h3>Prorok</h3><p>${esc(b.label)}. ${b.status === 'open' ? `V jackpotu je ${kr(jack)}.` : b.status === 'won' ? `Trefa! Získali jste ${kr(b.payout)}.` : b.status === 'void' ? 'Vklad je zpět.' : `Hrálo se ${mmss(m.secs)}. Nejblíž: ${esc(m.prophet_won)}.`}</p></div>`;
  if (m.status !== 'open') return '';
  return `<div class="stack paper"><h3>Prorok: jackpot ${kr(jack)}</h3><p class="soft">Jak dlouho se bude hrát? Kdo se trefí nejblíž, bere vše. Tip stojí 50 kreditů.</p><div class="row"><label class="f grow">Minuty<input type="number" inputmode="numeric" id="min" data-i="min" min="0" max="240" value="${esc(ui.min)}"></label><label class="f grow">Sekundy<input type="number" inputmode="numeric" id="sec" data-i="sec" min="0" max="59" value="${esc(ui.sec)}"></label></div><button class="btn" data-a="betProphet" ${ui.busy ? 'disabled' : ''}>Tipnout za 50</button></div>`;
}
function rescue() {
  const g = S.me; if (ui.spinning) return `<div class="paper stack"><h3>Kolo štěstí se točí</h3>${wheel()}</div>`;
  if (g.rescue) return `<div class="paper stack"><h3>${esc(g.rescue.task)}</h3><p>Až to splníte, dostanete ${kr(g.rescue.prize)}. Věříme Vám na slovo.</p><button class="btn big" data-a="rescued" ${ui.busy ? 'disabled' : ''}>Splněno</button></div>`;
  if (g.credits >= 10) return '';
  const wait = g.rescue_at && Date.parse(g.rescue_at) + 180000;
  if (wait > now()) { clearTimeout(ui.wt); ui.wt = setTimeout(draw, wait - now() + 500); return `<div class="paper stack"><h3>Zase na dně</h3><p>Kolo štěstí se otevře za <span data-until="${new Date(wait).toISOString()}"></span> s.</p></div>`; }
  return `<div class="paper stack"><h3>Bankrot není konec</h3><p>Roztočte kolo štěstí, splňte úkol a jste zpátky ve hře.</p>${wheel()}<button class="btn big" data-a="spin" ${ui.busy ? 'disabled' : ''}>Roztočit kolo</button></div>`;
}
function wheel() {
  const p = [150, 200, 250, 150, 200, 250, 300, 400], a = i => [(100 * Math.sin(i * Math.PI / 4 - Math.PI / 8)).toFixed(2), (-100 * Math.cos(i * Math.PI / 4 - Math.PI / 8)).toFixed(2)];
  return `<div style="position:relative"><svg viewBox="-12 0 24 18" width="28" style="display:block;margin:0 auto -8px;position:relative;z-index:1"><path d="M-10 0H10L0 18Z" fill="#17120c"/></svg><svg class="wheel" id="wheel" viewBox="-101 -101 202 202" aria-hidden="true">${p.map((v, i) => `<path d="M0 0L${a(i)}A100 100 0 0 1 ${a(i + 1)}Z" fill="${COLORS[i]}" stroke="#17120c"/><text transform="rotate(${i * 45})" y="-68" text-anchor="middle" fill="#fff" style="font:800 25px var(--x)">${v}</text>`).join('')}<circle r="16" fill="#17120c"/></svg></div>`;
}
function bets() {
  if (!S.bets.length) return '<h2>Moje sázky</h2><p class="soft">Ještě jste nevsadili. Vyberte si hráče a zkuste štěstí.</p>';
  return `<h2>Moje sázky</h2><div class="list">${S.bets.map(b => `<div class="row between"><span class="grow">${esc(b.label)}<br><span class="soft small">Vsazeno ${kr(b.amount)}</span></span><b class="num ${b.status === 'won' ? 'won' : 'soft'}" style="font-size:25px">${{ open: 'Čeká', won: '+' + nf(b.payout), lost: 'Nevyšla', void: 'Vrácena' }[b.status]}</b></div>`).join('')}</div>`;
}
function rank() {
  return `<h2>Pořadí</h2><div class="list">${S.board.map((g, i) => `<div class="row ${g.id === S.me.id ? 'me' : ''}"><b class="num" style="font-size:25px;width:30px">${i + 1}</b><span class="grow" style="overflow-wrap:anywhere">${esc(g.name)}${g.staked ? `<br><span class="soft small">Ve hře ${nf(g.staked)}</span>` : ''}</span><b class="num" style="font-size:27px">${nf(g.credits)}</b></div>`).join('')}</div>`;
}
function flash() {
  const m = S.matches.find(q => q.status === 'live' && q.flash && !q.flash.result), f = m?.flash;
  if (!f) return paint(sheet, '');
  const b = S.bets.find(q => q.flash_id === f.id), open = Date.parse(f.ends_at) > now();
  if (open) { clearTimeout(ui.ft); ui.ft = setTimeout(draw, Date.parse(f.ends_at) - now() + 100); }
  else if (!b || ui.flashOff === f.id) return paint(sheet, '');
  const amt = Math.min(ui.flashAmt || 0, S.me.credits);
  paint(sheet, `<div class="sheet ${sheet.firstChild ? '' : 'new'} ${b ? 'wait' : ''}" role="region" aria-label="Bleskovka"><div class="row between"><h2>${esc(f.question)}</h2>${open ? `<b class="num" style="font-size:46px" data-until="${f.ends_at}"></b>` : ''}</div>${open ? `<div class="bar"><i data-bar="${f.ends_at}"></i></div>` : ''}${b ? `<p><b>Vsadili jste ${kr(b.amount)} na ${b.pick.side === 'yes' ? 'Ano' : 'Ne'}.</b> ${open ? '' : 'Čeká se na výsledek.'}</p>${open ? '' : '<button class="btn mini" data-a="flashOff">Schovat</button>'}` : S.me.credits < 10 ? '<p>Nemáte dost kreditů na sázku.</p>' : `<div class="coins">${[20, 50, 100, 250].filter(n => n <= S.me.credits).map(n => btnp('flashAmt', n, amt === n, n, 'coin')).join('')}${btnp('flashAmt', S.me.credits, amt === S.me.credits, 'Vše', 'coin all')}</div><div class="yn"><button class="btn green" data-a="betFlash" data-v="yes" ${ui.busy ? 'disabled' : ''}>Ano<small>kurz ${x(oddsFlash(m, 'yes'))}</small></button><button class="btn red" data-a="betFlash" data-v="no" ${ui.busy ? 'disabled' : ''}>Ne<small>kurz ${x(oddsFlash(m, 'no'))}</small></button></div>`}</div>`);
}
// odhad výhry pod sázkou
function est() {
  const m = S?.matches.length && cur(); if (!m) return;
  const w = $('#winEst'), a = +ui.winAmt || 0, p = m.players.find(q => q.id === ui.player);
  if (w && p) { const tot = m.players.reduce((s, q) => s + 100 + q.pool, 0) + a; w.textContent = a >= 10 ? `Teď by to vyneslo asi ${kr(Math.floor(Math.max(a, a * tot * cut(m) / (100 + p.pool + a))))}.` : ''; }
  const c = $('#comboEst'); if (c) c.textContent = +ui.comboAmt >= 10 ? `Možná výhra ${kr(Math.floor(ui.comboAmt * c.dataset.o))}.` : '';
}
async function act(fn, args, ok) {
  if (ui.busy) return; ui.busy = true; draw();
  try { const r = await rpc(fn, args); if (ok) toast(ok); return r ?? true; } catch (e) { toast(e.message); }
  finally { ui.busy = false; await run(true); draw(); }
}
const A = {
  tab: v => { ui.tab = v; draw(); scrollTo(0, 0); }, match: v => { ui.match = v; resetDraft(); draw(); }, player: v => { ui.player = v; draw(); },
  amt: v => { const [k, n] = v.split(':'); ui[k] = +n; draw(); }, flashAmt: v => { ui.flashAmt = +v; draw(); }, flashOff: () => { ui.flashOff = S.matches.find(m => m.flash && !m.flash.result)?.flash.id; draw(); },
  leg: v => { const [k, o] = v.split('|'); ui.legs[k] === o ? delete ui.legs[k] : ui.legs[k] = o; draw(); }, close: () => dlg.close(),
  betWin: () => act('bet_winner', { p_token: token, p_player: ui.player, p_amount: Math.floor(+ui.winAmt) }, 'Vsazeno.'),
  betCombo: async () => { const m = cur(); const legs = legsOf(m).filter(l => ui.legs[l.id || l.k]).map(l => ({ k: l.k, v: ui.legs[l.id || l.k], ...(l.id ? { id: l.id } : {}) })); await act('bet_combo', { p_token: token, p_match: m.id, p_legs: legs, p_amount: Math.floor(+ui.comboAmt) }, 'Tiket podaný.'); },
  betProphet: () => act('bet_prophet', { p_token: token, p_match: cur().id, p_secs: Math.floor((+ui.min || 0) * 60 + (+ui.sec || 0)) }, 'Proroctví zapsáno.'),
  betFlash: v => { const f = S.matches.find(m => m.flash && !m.flash.result).flash; return act('bet_flash', { p_token: token, p_flash: f.id, p_side: v, p_amount: Math.min(ui.flashAmt, S.me.credits) }); },
  rescued: () => act('rescue_done', { p_token: token }, 'Jste zpátky ve hře!'),
  async spin() {
    if (ui.busy) return; ui.busy = ui.spinning = true; draw();
    try { const r = await rpc('rescue_spin', { p_token: token }); const w = $('#wheel'); document.querySelectorAll('[data-a=spin]').forEach(b => { b.disabled = true; b.textContent = 'Točí se…'; }); w.getBoundingClientRect(); w.style.transform = `rotate(${1800 - r.slot * 45}deg)`; await new Promise(k => setTimeout(k, 3900)); }
    catch (e) { toast(e.message); } finally { ui.busy = ui.spinning = false; await run(true); draw(); }
  }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v); });
document.addEventListener('input', e => { const d = e.target.dataset; if (d.amt) { ui[d.amt] = e.target.value; est(); } if (d.i) ui[d.i] = e.target.value; });
document.addEventListener('submit', async e => {
  e.preventDefault(); if (ui.busy) return; const n = $('#nick').value; ui.busy = true; ui.err = '';
  try { token = (await rpc('join_game', { p_name: n })).token; store.set('sipky_host', token); await run(true); } catch (q) { ui.err = q.message; }
  ui.busy = false; draw(); if (ui.err) $('#nick').value = n;
});
draw(); run();
