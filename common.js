const $ = (s, e = document) => e.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#d23c31', '#2f74c9', '#d99a24', '#8f4c93', '#1f9c8b', '#dd6f2d', '#c85a86', '#75868f'];
const nf = n => Number(n).toLocaleString('cs-CZ');
const kr = n => nf(n) + ' ' + (n == 1 ? 'kredit' : n >= 2 && n <= 4 ? 'kredity' : 'kreditů');
const x = o => (Math.floor(o * 100) / 100).toFixed(2).replace('.', ',') + '×';
const mmss = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return this[k] ?? null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { this[k] = v; } } };
let skew = 0; const now = () => Date.now() + skew;
let bearer = async () => null;

async function rpc(fn, args = {}) {
  const t = await bearer();
  const h = { apikey: CFG.key, 'Content-Type': 'application/json' };
  if (t) h.Authorization = 'Bearer ' + t;
  let r;
  try { r = await fetch(CFG.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args), signal: AbortSignal.timeout(12000) }); }
  catch { throw Object.assign(new Error('Nejde se připojit. Zkontrolujte internet a zkuste to znovu.'), { net: true }); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.code === 'P0001' ? j.message : 'Tohle se nepovedlo. Zkuste to prosím znovu.'), { status: r.status });
  return j;
}
function toast(t, win) {
  let b = $('#toasts'); if (!b) { b = document.createElement('div'); b.id = 'toasts'; b.setAttribute('aria-live', 'polite'); document.body.append(b); }
  b.querySelectorAll('.toast:not(.win)').forEach(t => t.remove());
  const e = document.createElement('div'); e.className = 'toast' + (win ? ' win' : ''); e.textContent = t; b.append(e); setTimeout(() => e.remove(), 4500);
}
function net(ok) { let e = $('#net'); if (ok) return e?.remove(); if (!e) { e = document.createElement('div'); e.id = 'net'; e.textContent = 'Bez připojení, zkouším to znovu'; document.body.append(e); } }

// kurzy: stejný výpočet jako v databázi
const cut = m => (100 - m.fee) / 100;
const oddsWin = (m, p) => Math.max(1, m.players.reduce((a, q) => a + 100 + q.pool, 0) * cut(m) / (100 + p.pool));
const oddsFlash = (m, side) => { const f = m.flash; return Math.max(1, (100 + f.yes + f.no) * cut(m) / (50 + f[side])); };

// překreslí obsah, ale nechá kurzor v poli, kde člověk píše
// během stisku tlačítka počká, jinak by se klepnutí ztratilo
let pressed = false, wait = false;
const release = () => { pressed = false; if (wait) { wait = false; draw(); } };
addEventListener('pointerdown', () => { pressed = true; }, true);
addEventListener('click', () => { pressed = false; }, true);
['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => setTimeout(release, 80), true));
function paint(el, html) {
  if (pressed) { wait = true; return; }
  if (el._h === html) return; el._h = html;
  const a = document.activeElement, id = el.contains(a) && a.id, sel = id && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  el.innerHTML = html;
  if (id) { const n = document.getElementById(id); n?.focus({ preventScroll: true }); try { sel && n.setSelectionRange(...sel); } catch {} }
}
// obnovuje stav; nic nepřekresluje, když se nic nezměnilo
function live(token, on, ms = 1500) {
  let v = 0, busy, again;
  const run = async force => {
    if (busy) { again ||= force; return busy; }
    busy = (async () => {
      try {
        const s = await rpc('get_state', { p_token: token(), p_v: force ? 0 : v });
        skew = Date.parse(s.now) - Date.now(); net(true);
        if (!s.same) { v = s.v; on(s); }
      } catch (e) { if (e.net) net(false); else console.error(e); }
    })();
    await busy; busy = null;
    if (again) { again = false; await run(true); }
  };
  setInterval(() => document.hidden || run(), ms);
  document.addEventListener('visibilitychange', () => document.hidden || run());
  return run;
}
setInterval(() => {
  document.querySelectorAll('[data-since]').forEach(e => { e.textContent = mmss((now() - Date.parse(e.dataset.since)) / 1000); });
  document.querySelectorAll('[data-until]').forEach(e => { const s = (Date.parse(e.dataset.until) - now()) / 1000; e.textContent = Math.max(0, Math.ceil(s)); });
  document.querySelectorAll('[data-bar]').forEach(e => { const s = (Date.parse(e.dataset.bar) - now()) / 1000; e.style.transform = `scaleX(${Math.min(1, Math.max(0, s / 20))})`; });
}, 200);

// terč: dvacet dílků rozdělených podle toho, kolik kreditů na kom leží
function board(m) {
  const n = m.players.length, tot = m.players.reduce((a, p) => a + p.pool, 0);
  const want = m.players.map(p => tot ? p.pool / tot * 20 : 20 / n), got = want.map(Math.floor);
  let left = 20 - got.reduce((a, b) => a + b, 0);
  want.map((w, i) => [w - got[i], i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => got[i]++);
  const seg = got.flatMap((c, i) => Array(c).fill(i)), nums = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const pt = (r, a) => [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)];
  const arc = (r1, r2, i, f) => { const a = (i - .5) * Math.PI / 10, b = (i + .5) * Math.PI / 10, [p, q, s, t] = [pt(r2, a), pt(r2, b), pt(r1, b), pt(r1, a)]; return `<path d="M${p}A${r2} ${r2} 0 0 1 ${q}L${s}A${r1} ${r1} 0 0 0 ${t}Z" fill="${f}"/>`; };
  let g = '';
  for (let i = 0; i < 20; i++) {
    const c = m.status === 'cancelled' ? '#777' : m.winner ? (m.players[seg[i]].id === m.winner ? COLORS[seg[i]] : '#5d5647') : COLORS[seg[i]];
    g += arc(30, 80, i, i % 2 ? '#ecdcb4' : '#221b13') + arc(80, 88, i, c) + arc(51, 58, i, c);
    const [tx, ty] = pt(94.5, i * Math.PI / 10); g += `<text x="${tx}" y="${ty}" font-size="9" fill="#ecdcb4">${nums[i]}</text>`;
  }
  const mid = m.status === 'live' ? `<text y="0" font-size="21" fill="#fff" data-since="${m.started_at}">0:00</text>` : m.status === 'finished' ? `<text font-size="21" fill="#fff">${mmss(m.secs)}</text>` : `<text font-size="24" fill="#fff">${esc(m.points)}</text>`;
  return `<svg class="board" viewBox="-101 -101 202 202" role="img" aria-label="Terč ukazuje, jak jsou rozdělené sázky mezi hráče"><circle r="100" fill="#17120c"/><g stroke="#b7ab8b" stroke-width=".7">${g.replace(/<text/g, '<text stroke="none"')}</g><circle r="30" fill="${m.status === 'live' ? '#c8362d' : '#1c6b45'}" stroke="#b7ab8b"/>${mid}</svg>`;
}
// plakát: obrázek z databáze, jména, body a čas se dokreslují živě
const POSTERS = {};
function loadPosters(token, theme) {
  if (!theme || POSTERS[theme]) return;
  POSTERS[theme] = {};
  rpc('get_poster', { p_token: token, p_theme: theme }).then(p => { POSTERS[theme] = p || {}; draw(); const d = $('#dlg'); if (d.open && d._win) d.innerHTML = d._win(); }).catch(() => { delete POSTERS[theme]; });
}
function poster(m, kind = 'main') {
  const src = POSTERS[m.theme]?.[kind], [a, b] = m.players, w = m.players.find(p => p.id === m.winner);
  if (kind !== 'main') return `<div class="poster solo">${src ? `<img src="${src}" alt="">` : ''}<div class="pband one"><b>${esc(w.name)}</b></div></div>`;
  const s = (a.pool || 0) + (b.pool || 0), pc = s ? Math.round(a.pool / s * 100) : 50;
  const mid = m.status === 'live' ? `<b class="pmid live" data-since="${m.started_at}">0:00</b>` : `<b class="pmid">${m.status === 'finished' ? mmss(m.secs) : esc(m.points || '')}</b>`;
  return `<div class="poster" role="img" aria-label="Souboj bratrů: ${esc(a.name)} proti ${esc(b.name)}">${src ? `<img src="${src}" alt="">` : ''}${mid}<div class="pband"><b>${esc(a.name)}</b><b>${esc(b.name)}</b></div>${m.id ? `<div class="pbar"><i style="width:${pc}%"></i></div>` : ''}</div>`;
}
const winner = m => m.status === 'finished' ? m.players.find(p => p.id === m.winner) : null;
const winPoster = m => poster(m, m.players[0].id === m.winner ? 'left' : 'right');
const hero = m => m.theme && m.players.length === 2 ? (winner(m) ? winPoster(m) : poster(m)) : board(m);
// vyhlášení vítěze přes celou obrazovku
function showWin(m, extra = () => '') {
  const d = $('#dlg'); d.close(); d.onclose = null;
  d._win = () => `<div class="stack" style="text-align:center">${m.theme ? winPoster(m) : `<p class="soft">Vyhrává</p><h2 style="font-size:58px">${esc(winner(m).name)}</h2>`}<p>${esc(m.title)}, hra na ${m.points} za ${mmss(m.secs)}</p>${extra()}${m.prophet_won ? `<p>Nejlepší prorok: <b>${esc(m.prophet_won)}</b></p>` : ''}<button class="btn" data-a="close">Zavřít</button></div>`;
  d.innerHTML = d._win(); d.showModal();
}
const STATUS = { open: 'Přijímá sázky', live: 'Hraje se', finished: 'Dohráno', cancelled: 'Zrušeno' };
