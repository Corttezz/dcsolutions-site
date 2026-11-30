// Painel DC Solutions: servidor sem dependências (Node 24). Lê só a cópia do agent-data.db.
import http from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { createHmac, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';
import { DB, PRODUTOS, withDb, periodo, inicio, produto, ads, criativos, saude, midiaDetalhe, trafego, perfilVendas, alertas, operacao } from './dados.mjs';
import { mcpHandler } from './mcp.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(DIR, 'public');
const PORT = Number(process.env.PORT || 3000);
const CRIATIVOS = '/srv/agentes/shared/orquestracao/trafego-central/criativos';
const AUTH = JSON.parse(readFileSync(path.join(DIR, 'auth.json'), 'utf8'));
const SECRET = readFileSync(path.join(DIR, 'secret'), 'utf8').trim();
const COOKIE = 'dcs_painel';
const TTL = 30 * 24 * 3600;

// ---------- auth ----------
const sign = (v) => createHmac('sha256', SECRET).update(v).digest('hex');
function makeSession() { const exp = Math.floor(Date.now() / 1000) + TTL; const v = `${exp}.${randomBytes(8).toString('hex')}`; return `${v}.${sign(v)}`; }
function validSession(req) {
  const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!m) return false;
  const tok = m.slice(COOKIE.length + 1); const i = tok.lastIndexOf('.');
  if (i < 0) return false;
  const v = tok.slice(0, i), s = tok.slice(i + 1);
  const ok = sign(v); if (s.length !== ok.length || !timingSafeEqual(Buffer.from(s), Buffer.from(ok))) return false;
  return Number(v.split('.')[0]) > Date.now() / 1000;
}
const fails = new Map();
function checkLogin(user, pw, ip) {
  const f = fails.get(ip) || { n: 0, t: 0 };
  if (Date.now() - f.t > 60000) { f.n = 0; }
  if (f.n >= 6) return 'limite';
  const h = scryptSync(String(pw || ''), AUTH.salt, 64);
  const good = timingSafeEqual(h, Buffer.from(AUTH.hash, 'hex')) && String(user || '').trim().toLowerCase() === AUTH.user;
  if (!good) { f.n++; f.t = Date.now(); fails.set(ip, f); return 'erro'; }
  fails.delete(ip); return 'ok';
}

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const SEC = {
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'strict-transport-security': 'max-age=31536000',
};
const send = (res, code, body, type = 'application/json; charset=utf-8', extra = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...SEC, ...extra }); res.end(body); };
const json = (res, o, code = 200) => send(res, code, JSON.stringify(o));
function file(res, f, cache) {
  if (!existsSync(f) || !statSync(f).isFile()) return send(res, 404, '{"erro":"nao encontrado"}');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': cache || 'no-cache', ...SEC });
  createReadStream(f).pipe(res);
}
const PUBLICO = new Set(['/login', '/login.css', '/login.js', '/favicon.svg', '/icon.svg']);

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
    const logado = validSession(req);
    if (u.pathname === '/api/login' && req.method === 'POST') {
      let b = ''; for await (const c of req) { b += c; if (b.length > 4096) break; }
      let d = {}; try { d = JSON.parse(b); } catch {}
      const r = checkLogin(d.usuario, d.senha, ip);
      if (r === 'ok') return send(res, 200, '{"ok":true}', undefined, { 'set-cookie': `${COOKIE}=${makeSession()}; Path=/; Max-Age=${TTL}; HttpOnly; Secure; SameSite=Lax` });
      return json(res, { erro: r === 'limite' ? 'Muitas tentativas. Espere um minuto.' : 'Usuário ou senha incorretos.' }, r === 'limite' ? 429 : 401);
    }
    if (u.pathname === '/api/logout') return send(res, 200, '{"ok":true}', undefined, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
    if (u.pathname === '/mcp') return mcpHandler(req, res, send);
    if (u.pathname === '/saude-app') return json(res, { ok: true });
    if (!logado) {
      if (u.pathname.startsWith('/api/')) return json(res, { erro: 'sem sessão' }, 401);
      if (PUBLICO.has(u.pathname)) return file(res, path.join(PUB, u.pathname === '/login' ? 'login.html' : u.pathname.slice(1)));
      res.writeHead(302, { location: '/login', ...SEC }); return res.end();
    }
    if (u.pathname === '/login') { res.writeHead(302, { location: '/', ...SEC }); return res.end(); }
    if (u.pathname.startsWith('/api/')) {
      const P = periodo(u);
      const out = withDb((db) => {
        switch (u.pathname) {
          case '/api/inicio': return inicio(db, P);
          case '/api/produto': { const p = u.searchParams.get('p'); if (!PRODUTOS.includes(p)) return null; return produto(db, P, p); }
          case '/api/ads': return ads(db, P);
          case '/api/criativos': return criativos(db, P);
          case '/api/saude': return saude(db);
          case '/api/midia': return midiaDetalhe(db, P);
          case '/api/trafego': return trafego(db, P);
          case '/api/vendas': return perfilVendas(db, P);
          case '/api/operacao': return operacao(db, P);
          case '/api/alertas': return alertas(db, P.ate);
          default: return null;
        }
      });
      return out ? json(res, out) : json(res, { erro: 'nao encontrado' }, 404);
    }
    if (u.pathname.startsWith('/criativos/')) return file(res, path.join(CRIATIVOS, path.basename(u.pathname)), 'private, max-age=3600');
    let rel = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    if (!/^[\w.\-/]+$/.test(rel) || rel.includes('..')) return send(res, 400, '{}');
    if (!existsSync(path.join(PUB, rel))) rel = 'index.html'; // rotas do app (hash) caem no shell
    return file(res, path.join(PUB, rel));
  } catch (e) {
    console.error(new Date().toISOString(), e.message);
    json(res, { erro: 'falha interna' }, 500);
  }
}).listen(PORT, '127.0.0.1', () => console.log('painel no ar na porta', PORT));
