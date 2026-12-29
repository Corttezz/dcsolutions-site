// Worker do dcsolutions.app e do skills.dcsolutions.app: www -> apex, cabeçalhos de segurança e cache dos assets estáticos.
import { CSP, CSP_COMPRA } from './csp.js';
import { rotaSkills } from './skills.js';
import { KITS } from './skills-dados.js';

export { Pedidos } from './pedidos.js';

const SEG = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};
// compra e pedido: sem nada de terceiros (o cartão é digitado aqui)
const SEG_COMPRA = { ...SEG, 'Content-Security-Policy': CSP_COMPRA };
const COMPRA = /^\/(skills\/)?comprar\//;

// Loja dos kits (#2299): endereço próprio, com os caminhos curtos. O aviso do Asaas (/api/skills/asaas) e os links de pedido
// (/skills/pedido/...) respondem nos dois endereços, sem redirecionamento.
const HOST_LOJA = 'skills.dcsolutions.app';
const LOJA = 'https://' + HOST_LOJA;
// página do catálogo ('' é o início), com ou sem barra e .html; null se não for
function paginaDaLoja(p) {
  const s = p.replace(/(\.html|\/)$/, '').slice(1);
  const m = /^(comprar\/)?([a-z]+)$/.exec(s);
  if (s === '' || s === 'condicoes' || s === 'gratis/ata-de-reuniao' || /^guias(\/[a-z-]+)?$/.test(s) || (m && Object.hasOwn(KITS, m[2]))) return s;
  return null;
}

// o Safari do iPhone só toca vídeo se o servidor atender pedido parcial (Range -> 206), e os assets da Cloudflare devolvem inteiro
async function parcial(req, res) {
  res.headers.set('Accept-Ranges', 'bytes');
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if (!m || (!m[1] && !m[2])) return res;
  const bytes = await res.arrayBuffer();
  const n = bytes.byteLength;
  const ini = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2]));
  const fim = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
  const h = new Headers(res.headers);
  if (ini > fim) {
    h.set('Content-Range', `bytes */${n}`);
    h.delete('Content-Length');
    return new Response(null, { status: 416, headers: h });
  }
  h.set('Content-Range', `bytes ${ini}-${fim}/${n}`);
  h.set('Content-Length', String(fim - ini + 1));
  return new Response(bytes.slice(ini, fim + 1), { status: 206, headers: h });
}

// cabeçalhos, cache, pedido parcial do vídeo, charset e gzip: igual nos dois endereços
async function finalizar(req, p, r, status) {
  const res = new Response(r.body, { status, headers: r.headers });
  for (const [k, v] of Object.entries(COMPRA.test(p) ? SEG_COMPRA : SEG)) res.headers.set(k, v);
  if (p.startsWith('/assets/')) res.headers.set('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
  else if (/\.(svg|png|xml|txt)$/.test(p)) res.headers.set('Cache-Control', 'public, max-age=86400');
  else res.headers.set('Cache-Control', 'public, max-age=0, must-revalidate, no-transform');
  if (p.endsWith('.mp4') && res.status === 200) return parcial(req, res);
  // SEO DC-12 (13/11): charset no Content-Type do HTML.
  const ct = res.headers.get('Content-Type') || '';
  const html = ct.startsWith('text/html');
  if (html && !/charset/i.test(ct)) res.headers.set('Content-Type', 'text/html; charset=utf-8');
  // /llms.txt e demais .txt: charset também no texto puro (13/11)
  if (ct.startsWith('text/plain') && !/charset/i.test(ct)) res.headers.set('Content-Type', 'text/plain; charset=utf-8');
  // SEO DC-3 (13/11): o no-transform (que impede a Cloudflare de injetar o beacon) também impede a compressão na borda,
  // então o próprio Worker comprime o HTML em gzip quando o navegador aceita.
  // A Cloudflare troca o Accept-Encoding que chega ao Worker; o pedido original do navegador fica em cf.clientAcceptEncoding.
  const ae = req.cf && 'clientAcceptEncoding' in req.cf ? req.cf.clientAcceptEncoding || '' : req.headers.get('Accept-Encoding') || '';
  if (html && res.body && !res.headers.has('Content-Encoding') && /\bgzip\b/i.test(ae)) {
    const h = new Headers(res.headers);
    h.set('Content-Encoding', 'gzip');
    h.delete('Content-Length');
    h.append('Vary', 'Accept-Encoding');
    return new Response(res.body.pipeThrough(new CompressionStream('gzip')), { status: res.status, headers: h, encodeBody: 'manual' });
  }
  return res;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const redir = (destino) => {
      const res = new Response(null, { status: 301, headers: { Location: destino, 'Cache-Control': 'public, max-age=3600' } });
      for (const [k, v] of Object.entries(SEG)) res.headers.set(k, v);
      return res;
    };
    if (url.hostname === 'www.dcsolutions.app') {
      url.hostname = 'dcsolutions.app';
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    const p = url.pathname;
    // SEO DC-7 (13/11): /index.html e barras repetidas vão direto ao caminho limpo, em 1 salto permanente.
    // (Location montada à mão: new URL('//', url) viraria endereço sem esquema.)
    const limpo = p.replace(/\/{2,}/g, '/').replace(/\/index\.html$/, '/');
    if (limpo !== p) return redir(url.origin + limpo + url.search);
    // Blog (13/11): /blog -> /blog/; /blog/<slug>/ e /blog/<slug>.html -> /blog/<slug> (endereço canônico do post).
    if (p === '/blog') return redir(url.origin + '/blog/' + url.search);
    const post = /^\/blog\/([a-z0-9-]+)(\/|\.html)$/.exec(p);
    if (post) return redir(url.origin + '/blog/' + post[1] + url.search);
    // Kits de skills (#2163): criação do pedido, página do pedido e download. A casca da página do pedido não abre direto.
    const skills = await rotaSkills(req, env, url, SEG_COMPRA);
    if (skills) return skills;
    // o que o navegador pode buscar dentro da loja, e de onde vem
    if (url.hostname === HOST_LOJA) {
      if (p === '/privacy' || p === '/terms' || p === '/about') return redir('https://dcsolutions.app' + p + url.search);
      if (p === '/skills' || p.startsWith('/skills/') || p === '/skills.html') {
        const s = paginaDaLoja(p.replace(/^\/skills/, '') || '/');
        if (s !== null) return redir(LOJA + '/' + s + url.search);
      }
      // o .txt de 32 letras é a chave pública do IndexNow
      const arquivo = p.startsWith('/assets/') || /^\/([\w.-]+\.(ico|png|svg|webmanifest)|[a-f0-9]{32}\.txt)$/.test(p);
      const s = paginaDaLoja(p);
      const skillGratis = p === '/gratis/ata-de-reuniao/SKILL.md';
      let alvo = null;
      if (arquivo) alvo = p;
      else if (skillGratis) alvo = '/skills' + p;
      else if (p === '/robots.txt') alvo = '/skills/_robots.txt';
      else if (p === '/llms.txt') alvo = '/skills/_llms.txt';
      else if (p === '/sitemap.xml') alvo = '/skills/_sitemap.xml';
      else if (s !== null) {
        if (p !== '/' + s) return redir(LOJA + '/' + s + url.search);
        alvo = s ? '/skills/' + s : '/skills';
      }
      let r = alvo ? await env.ASSETS.fetch(new Request(new URL(alvo, url), req)) : null;
      let status = r?.status;
      if (!r || r.status === 404) {
        r = await env.ASSETS.fetch(new Request(new URL('/skills/_404', url), req));
        status = 404;
      }
      const res = await finalizar(req, p, r, status);
      if (skillGratis && status === 200) {
        res.headers.set('Content-Type', 'text/markdown; charset=utf-8');
        res.headers.set('Content-Disposition', 'attachment; filename="SKILL.md"');
      }
      return res;
    }
    // os endereços antigos do catálogo mudaram para a loja
    if (url.hostname === 'dcsolutions.app' && (p === '/skills' || p.startsWith('/skills/') || p === '/skills.html')) {
      const s = paginaDaLoja(p.replace(/^\/skills/, '') || '/');
      if (s !== null) return redir(LOJA + '/' + s + url.search);
    }
    const casca = /^\/skills\/_/.test(p);

    // Vitrine v2 atrás da flag VITRINE_V2 ('1' liga). Desligada: / segue igual e /vitrine-v2.html dá 404.
    const ligada = env.VITRINE_V2 === '1';
    // Vitrine v3 (revisão 08/11) atrás da flag VITRINE_V3 ('1' liga; tem prioridade sobre a v2).
    // Ligada: /, /en, /privacidade, /termos e as páginas 404 vêm da v3. Desligada: tudo igual e as páginas *-v3 dão 404.
    const v3 = env.VITRINE_V3 === '1';
    const V3 = { '/': '/vitrine-v3', '/en': '/vitrine-v3-en', '/en/': '/vitrine-v3-en', '/privacidade': '/privacidade-v3', '/termos': '/termos-v3' };
    const paginaV3 = /^\/(vitrine-v3(-en)?|privacidade-v3|termos-v3|404-v3)(\.html)?$/.test(p);
    // Vitrine v4 (08/11, só inglês) atrás da flag VITRINE_V4 ('1' liga; tem prioridade sobre a v3).
    // Ligada: / , /privacy, /terms e a 404 vêm da v4; /en, /privacidade e /termos dão 301; as páginas antigas em português dão 404.
    // Desligada ('0' = rollback para a v3): tudo como antes, as páginas *-v4 dão 404 e o sitemap volta ao da v3.
    const v4 = env.VITRINE_V4 === '1';
    const V4 = { '/': '/vitrine-v4', '/privacy': '/privacy-v4', '/terms': '/terms-v4', '/about': '/about-v4', '/press': '/press-v4' };
    // SEO DC-5 (13/11): /privacy/ e /terms/ dão 301 para a versão sem barra (antes respondiam 200 com o mesmo conteúdo).
    const R301 = { '/privacy/': '/privacy', '/terms/': '/terms', '/about/': '/about', '/press/': '/press', '/about.html': '/about', '/press.html': '/press', '/en': '/','/en/': '/', '/privacidade': '/privacy', '/privacidade/': '/privacy', '/privacidade.html': '/privacy', '/termos': '/terms', '/termos/': '/terms', '/termos.html': '/terms' };
    const paginaV4 = /^\/(vitrine-v4|privacy-v4|terms-v4|about-v4|press-v4|404-v4)(\.html)?$/.test(p);
    const antigaPt = /^\/(vitrine-v2|vitrine-v3(-en)?|privacidade-v3|termos-v3|404-v3|404|sitemap-v3)(\.(html|xml))?$/.test(p);
    if (v4 && R301[p]) return redir(url.origin + R301[p] + url.search);
    let alvo = req;
    let status;
    if (casca) status = 404;
    else if (v4 && V4[p]) alvo = new Request(new URL(V4[p], url), req);
    else if (v4 && antigaPt) status = 404;
    else if (paginaV4 && !v4) { alvo = new Request(new URL('/404', url), req); status = 404; }
    else if (p === '/sitemap.xml' && !v4) alvo = new Request(new URL('/sitemap-v3.xml', url), req);
    else if (v3 && V3[p]) alvo = new Request(new URL(V3[p], url), req);
    else if (p === '/' && ligada) alvo = new Request(new URL('/vitrine-v2', url), req);
    else if (((p === '/vitrine-v2' || p === '/vitrine-v2.html') && !ligada) || (paginaV3 && !v3)) {
      alvo = new Request(new URL('/404', url), req);
      status = 404;
    }
    let r = status === 404 && v4 ? null : await env.ASSETS.fetch(alvo);
    if (v4 && (status === 404 || r.status === 404)) {
      r = await env.ASSETS.fetch(new Request(new URL('/404-v4', url), req));
      status = 404;
    } else if (v3 && (r.status === 404 || status === 404)) {
      r = await env.ASSETS.fetch(new Request(new URL('/404-v3', url), req));
      status = 404;
    }
    return finalizar(req, p, r, status ?? r.status);
  },
};
