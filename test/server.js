// místní zkušební server: stránky + stejné funkce nad místní databází
const http = require('http'), fs = require('fs'), path = require('path'), { Pool } = require('/tmp/np/node_modules/pg');
const db = new Pool({ host: '/tmp', port: 5499, user: 'postgres' }), root = path.join(__dirname, '..');
const T = { js: 'text/javascript', css: 'text/css', html: 'text/html', svg: 'image/svg+xml', woff2: 'font/woff2' };
http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'); let b = ''; for await (const c of q) b += c;
  const j = (s, o) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o ?? null)); };
  if (u.pathname === '/config.js') { r.writeHead(200, { 'content-type': T.js }); return r.end("window.CFG={url:location.origin,key:'k'}"); }
  if (u.pathname.startsWith('/auth/v1/token')) return JSON.parse(b).password === 'spatne-heslo' ? j(400, { error_code: 'invalid_credentials' }) : j(200, { access_token: 'adm', refresh_token: 'r', expires_in: 3600 });
  if (u.pathname.startsWith('/rest/v1/rpc/')) {
    const a = JSON.parse(b), f = u.pathname.split('/').pop().replace(/\W/g, ''), adm = q.headers.authorization === 'Bearer adm', c = await db.connect();
    try {
      await c.query('begin'); await c.query(`set local role ${adm ? 'authenticated' : 'anon'}`);
      if (adm) await c.query("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true)");
      const k = Object.keys(a), v = k.map(n => n === 'p_legs' ? JSON.stringify(a[n]) : a[n]);
      const s = await c.query(`select to_jsonb(public.${f}(${k.map((n, i) => `${n} => $${i + 1}`).join(',')})) x`, v); await c.query('commit'); j(200, s.rows[0].x === '' ? null : s.rows[0].x);
    } catch (e) { await c.query('rollback'); j(400, { code: e.code, message: e.message }); if (e.code !== 'P0001') console.log(f, e.message); } finally { c.release(); } return;
  }
  let p = path.join(root, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
  fs.readFile(p, (e, d) => e ? j(404) : (r.writeHead(200, { 'content-type': T[p.split('.').pop()] || 'text/plain' }), r.end(d)));
}).listen(8301);
