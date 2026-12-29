// Monta dist/: inline de CSS/JS/partes, hashes da CSP e o módulo de cabeçalhos do Worker.
// uso: node ferramentas/build.mjs
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { lerPosts, paginaPost, paginaIndice, INDEXNOW_KEY } from './blog.mjs';
import { lerKits, totais, gravarDados, definirCartao, fatosCard, paginasSkills, urlsSkills, llmsSkills, llmsLoja, LOJA, GUIAS, GRATIS, GRATIS_ARQUIVO } from './skills.mjs';

const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = path.join(R, 'src');
const D = path.join(R, 'dist');
// esvazia sem apagar a pasta (o wrangler dev segura a pasta aberta no Windows)
fs.mkdirSync(D, { recursive: true });
for (const f of fs.readdirSync(D)) fs.rmSync(path.join(D, f), { recursive: true, force: true });

const ler = (f) => fs.readFileSync(path.join(S, f), 'utf8');
const minCss = (f) => ler(f)
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s*\n\s*/g, '')
  .replace(/\s*([{};,])\s*/g, '$1')
  .replace(/;}/g, '}');
const css = minCss('css/site.css');
const marca = ler('assets/marca.svg').trim().replace('<svg ', '<svg aria-hidden="true" ');
// marca da v3: logo B "Anel" (aprovado pelo Daniel em 08/11), em currentColor para servir no claro e no escuro
const marcaV3 = '<svg class="anel" viewBox="0 0 48 48" aria-hidden="true"><path d="M37 13.1A17 17 0 1 0 37 34.9" fill="none" stroke="currentColor" stroke-width="6"/><path d="M16.5 15.5H23A8.5 8.5 0 0 1 23 32.5H16.5Z" fill="currentColor"/></svg>';
const topo = ler('partes/topo.html').replaceAll('{{MARCA}}', marca);
const rodape = ler('partes/rodape.html').replaceAll('{{MARCA}}', marca);
const cab = ler('js/cabeca.js').trim();
const corpo = ler('js/site.js').trim();
const jsonld = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'DC Solutions',
  legalName: 'DC SOLUTIONS LTDA',
  taxID: '63.680.570/0001-90',
  url: 'https://dcsolutions.app/',
  logo: 'https://dcsolutions.app/assets/v4/marca/icone-512.png',
  email: 'contato@dcsolutions.app',
  // regra de 18/11 (#161): nenhum endereço postal no site; ficam razão social, CNPJ e e-mail
  address: { '@type': 'PostalAddress', addressCountry: 'BR' },
  brand: [
    { '@type': 'Brand', name: 'IQNorth', url: 'https://iqnorth.com/' },
    { '@type': 'Brand', name: 'Fytform', url: 'https://fytform.com/' },
    { '@type': 'Brand', name: 'H2HScout', url: 'https://h2hscout.com/' },
    { '@type': 'Brand', name: 'Grimoire' },
  ],
});

// [fonte, saída, rodapé próprio opcional, v3]. vitrine-v2.html é servida pelo Worker só com VITRINE_V2=1.
// v3 (revisão 08/11): CSS, topo, rodapé e marca próprios, servida pelo Worker só com VITRINE_V3=1.
// O 4º campo é a língua da v3 ('pt' ou 'en'); 'legado' reaproveita o corpo das páginas legais com a cabeça da v3.
const PAGINAS = [
  ['index.html', 'index.html'],
  ['index-v2.html', 'vitrine-v2.html', 'partes/rodape-v2.html'],
  ['index-v3.html', 'vitrine-v3.html', 'partes/rodape-v3.html', 'pt'],
  ['index-v3-en.html', 'vitrine-v3-en.html', 'partes/rodape-v3-en.html', 'en'],
  ['privacidade/index.html', 'privacidade-v3.html', 'partes/rodape-v3.html', 'pt', 'legado'],
  ['termos/index.html', 'termos-v3.html', 'partes/rodape-v3.html', 'pt', 'legado'],
  ['404-v3.html', '404-v3.html', 'partes/rodape-v3.html', 'pt'],
  // v4 (08/11): só inglês, servida pelo Worker só com VITRINE_V4=1 (tem prioridade sobre a v3)
  ['index-v4.html', 'vitrine-v4.html', 'partes/rodape-v4.html', 'v4'],
  ['privacy-v4.html', 'privacy-v4.html', 'partes/rodape-v4.html', 'v4'],
  ['terms-v4.html', 'terms-v4.html', 'partes/rodape-v4.html', 'v4'],
  // /about e /press (13/11): textos do SEO & Growth, no layout das páginas legais
  ['about-v4.html', 'about-v4.html', 'partes/rodape-v4.html', 'v4'],
  ['press-v4.html', 'press-v4.html', 'partes/rodape-v4.html', 'v4'],
  ['404-v4.html', '404-v4.html', 'partes/rodape-v4.html', 'v4'],
  ['privacidade/index.html', 'privacidade.html'],
  ['termos/index.html', 'termos.html'],
  ['404.html', '404.html'],
];
// Blog (13/11): content/posts/*.md -> blog/<slug>.html e blog/index.html, no visual da v4 (ver ferramentas/blog.mjs).
// POSTS_DIR troca a pasta só para testar o pipeline no local (nunca publique com ela).
const POSTS_DIR = process.env.POSTS_DIR || path.join(R, 'content', 'posts');
const ROTAS = new Set(['/', '/privacy', '/terms', '/about', '/press', '/blog/', ...[...ler('index-v4.html').matchAll(/\sid="([a-z0-9-]+)"/g)].map((m) => '/#' + m[1])]);
const POSTS = lerPosts(POSTS_DIR, ROTAS, S);
for (const p of POSTS) PAGINAS.push([{ html: paginaPost(p) }, `blog/${p.slug}.html`, 'partes/rodape-v4.html', 'v4']);
PAGINAS.push([{ html: paginaIndice(POSTS) }, 'blog/index.html', 'partes/rodape-v4.html', 'v4']);
const cssV3 = minCss('css/v3.css');
const cssV4 = cssV3 + minCss('css/v4.css');
// Kits de skills (#2163). A chave COMPRA_SKILLS do wrangler.jsonc decide se as páginas saem com o botão de compra
// (a variável de ambiente troca só para o preview local).
const VARS = JSON.parse(fs.readFileSync(path.join(R, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '')).vars || {};
const COMPRA = (process.env.COMPRA_SKILLS ?? VARS.COMPRA_SKILLS) === '1';
// EMAIL_SKILLS desligado: nenhuma página promete recibo nem kit por e-mail
const EMAIL = (process.env.EMAIL_SKILLS ?? VARS.EMAIL_SKILLS) === '1';
// CARTAO_SKILLS: cartão na página de compra. Sem a compra ligada não existe.
const CARTAO = (process.env.CARTAO_SKILLS ?? VARS.CARTAO_SKILLS) === '1' && COMPRA;
definirCartao(CARTAO);
const KITS = lerKits(R);
gravarDados(R, KITS, COMPRA, EMAIL);
PAGINAS.push(...paginasSkills(KITS, COMPRA, EMAIL));
const cssSkills = cssV4 + minCss('css/skills.css');
// frases que mudam com a chave (o FAQ visível e o JSON-LD têm de dizer o mesmo)
const FATOS_SK = fatosCard(lerKits(R));
const SK = totais(KITS);
const QTD = `${SK.kits} kits, ${SK.skills} skills`;
const FAQ_VENDA = COMPRA
  ? 'Yes, one thing: skill kits (' + QTD + '), PDF files in Portuguese with ready-made instructions for any AI chat assistant, at skills.dcsolutions.app. Payment is by ' + (CARTAO ? 'Pix or credit card' : 'Pix') + ', with a refund within 7 days by email. The other products are sold on their own websites, with their own terms.'
  : 'Not at the moment. This site shows our skill kits (' + QTD + ', PDF files in Portuguese, at skills.dcsolutions.app), but purchase here is not open yet. The other products are sold on their own websites, with their own terms.';
const TERMOS_VENDA = COMPRA
  ? 'The skill kits are sold here: PDF files in Portuguese with instructions for any AI chat assistant, paid once by ' + (CARTAO ? 'Pix or credit card' : 'Pix') + ' and downloaded on the order page. You can cancel within 7 days and get your money back by writing to <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>.'
  : 'The skill kits are shown here, and purchase is not open yet. When it opens, they are PDF files in Portuguese with instructions for any AI chat assistant, with a 7-day refund by email at <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>.';
const ABOUT_VENDA = 'It does not sell services. ' + (COMPRA
  ? 'The only thing sold on this website is our <a href="' + LOJA + '/" hreflang="pt-BR">skill kits</a>, PDF files in Portuguese paid by ' + (CARTAO ? 'Pix or credit card' : 'Pix') + '.'
  : 'This website also shows our <a href="' + LOJA + '/" hreflang="pt-BR">skill kits</a>, PDF files in Portuguese; purchase here is not open yet.') + ' The other products have their own websites, terms of use and privacy policies.';
const PRIVACIDADE_EMAIL = EMAIL
  ? 'Your email address is also used to send you the receipt and the order link, through Resend, our email service.'
  : 'Your email address is also used to find your purchase and to answer you about it.';
const PRIVACIDADE_CARTAO = 'If you pay by card, we also ask for the card number, expiry date, security code and name on the card, plus the cardholder’s postal code, address number and phone number. They pass through our server only to reach Asaas, together with your IP address, and we do not store or log them; to limit repeated attempts we keep a keyed code of the IP address for up to 1 hour. ';
const RODAPE_KITS = KITS.map((k) => `<li><a href="${LOJA}/${k.slug}">${k.nome}</a></li>`).join('');
// JSON-LD da v3: logo novo, as 5 marcas (PartiuGringa e Grimoire sem URL) e quem faz (só o nome, sem links)
const jsonldV3 = JSON.stringify({
  ...JSON.parse(jsonld),
  logo: 'https://dcsolutions.app/assets/v4/marca/icone-512.png',
  founder: { '@type': 'Person', name: 'Daniel Cortez' },
  brand: [
    { '@type': 'Brand', name: 'IQNorth', url: 'https://iqnorth.com/' },
    { '@type': 'Brand', name: 'Fytform', url: 'https://fytform.com/' },
    { '@type': 'Brand', name: 'H2HScout', url: 'https://h2hscout.com/' },
    { '@type': 'Brand', name: 'Grimoire' },
    { '@type': 'Brand', name: 'PartiuGringa' },
  ],
});
// JSON-LD da v4: só o país no endereço, IQNorth em inglês e PartiuGringa no ar (09/11)
const jsonldV4 = JSON.stringify({
  ...JSON.parse(jsonldV3),
  url: 'https://dcsolutions.app/',
  address: { '@type': 'PostalAddress', addressCountry: 'BR' },
  brand: JSON.parse(jsonldV3).brand.map((m) => (m.name === 'IQNorth' ? { ...m, url: 'https://iqnorth.com/en/' } : m.name === 'PartiuGringa' ? { ...m, url: 'https://partiugringa.com/' } : m)),
});
// SEO DC-1/DC-2 (13/11): @id da organização, URL do jogo e bloco WebSite. Nome do jogo: Runemoire desde 13/11 (logo novo
// aprovado); "Grimoire" fica em alternateName por um tempo, para quem busca o nome antigo e bloco WebSite. sameAs fica de fora: a empresa não tem perfil oficial próprio.
const jsonldV4b = JSON.stringify({
  '@context': 'https://schema.org',
  '@id': 'https://dcsolutions.app/#organization',
  ...JSON.parse(jsonldV4),
  // #1893 (20/12): RepSpin e Constante (sem site próprio, vai o link da App Store)
  brand: [
    ...JSON.parse(jsonldV4).brand.map((m) => (m.name === 'Grimoire' ? { ...m, name: 'Runemoire', alternateName: 'Grimoire', url: 'https://runemoire.com/' } : m)),
    { '@type': 'Brand', name: 'RepSpin', url: 'https://repspin.com/' },
    { '@type': 'Brand', name: 'Constante', url: 'https://apps.apple.com/br/app/constante-f%C3%A9-todo-dia/id6846564243' },
  ],
});
const jsonldSite = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'DC Solutions',
  url: 'https://dcsolutions.app/',
  inLanguage: 'en',
  publisher: { '@id': 'https://dcsolutions.app/#organization' },
});
const PRELOAD_V3 = ['barlow-400', 'barlow-600', 'barlow-cond-700', 'barlow-cond-600']
  .map((f) => `<link rel="preload" href="/assets/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n');
const ICONES_V3 = [
  // ícone com acabamento (13/11): só ICO (16 da v3, 32 e 48 novos), sem SVG, para o navegador não desenhar o acabamento em 16 px
  '<link rel="icon" href="/assets/v4/marca/favicon.ico" sizes="16x16 32x32 48x48">',
  '<link rel="apple-touch-icon" href="/assets/v4/marca/apple-touch-icon.png">',
  '<link rel="manifest" href="/site.webmanifest">',
].join('\n');
const cabecaLegadoV3 = (s) => {
  const trocas = [
    ['<meta name="theme-color" content="#0c0c0d">', '<meta name="theme-color" content="#1f2d4d">'],
    ['<link rel="icon" href="/favicon.svg" type="image/svg+xml">', ICONES_V3],
    ['<link rel="preload" href="/assets/fonts/sans.woff2" as="font" type="font/woff2" crossorigin>', PRELOAD_V3],
  ];
  for (const [a, b] of trocas) { if (!s.includes(a)) throw new Error('cabeça legada mudou: ' + a); s = s.replace(a, b); }
  return s;
};
// Clarity COM cookies (decisão do Daniel, 13/11, repassada pelo SEO & Growth; substitui a opção A sem cookies):
// em todas as páginas v4, _clck/_clsk no domínio para ligar as páginas da mesma visita. O script só é pedido depois do load.
// Nunca chamar identify/set com dado pessoal.
// GTM GTM-M9LX88XV (GOOGLE-1, 15/11, pedido do Daniel via SEO & Growth): Consent Mode v2 com default ANTES do GTM.
// O site não tem banner: UE/EEE/UK/CH ficam sempre denied; o resto do mundo, granted. Nada pessoal no dataLayer.
const GTM = "<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',region:['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','IS','LI','NO','GB','CH']});gtag('consent','default',{ad_storage:'granted',analytics_storage:'granted',ad_user_data:'granted',ad_personalization:'granted'});(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-M9LX88XV');</script>";
const GTM_NOSCRIPT = '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-M9LX88XV" height="0" width="0" title="Google Tag Manager" hidden></iframe></noscript>';
const CLARITY = '<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};c.addEventListener("load",function(){t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);});})(window,document,"clarity","script","zd7s4jl9z8");</script>';
for (const [src, dst, rod, v3, legado] of PAGINAS) {
  const m = v3 ? marcaV3 : marca;
  // 'pt4' (kits, em português) e 'priv' (compra e pedido, sem analytics) usam o visual da v4
  const pt = v3 === 'pt4' || v3 === 'priv';
  const topoV3 = v3 && ler(pt ? 'partes/topo-pt.html' : v3 === 'v4' ? 'partes/topo-v4.html' : v3 === 'en' ? 'partes/topo-v3-en.html' : 'partes/topo-v3.html').replaceAll('{{MARCA}}', m);
  const nome = typeof src === 'object' ? dst : src;
  let s = (typeof src === 'object' ? src.html : legado ? cabecaLegadoV3(ler(src)) : ler(src))
    .replaceAll('{{TOPO}}', v3 ? topoV3 : topo)
    .replaceAll('{{RODAPE}}', rod ? ler(rod).replaceAll('{{MARCA}}', m).replace('<!--KITS-->', () => RODAPE_KITS) : rodape)
    .replaceAll('{{PRELOAD_V3}}', PRELOAD_V3)
    .replaceAll('{{ICONES_V3}}', ICONES_V3)
    .replaceAll('{{CSS}}', pt ? cssSkills : v3 === 'v4' ? cssV4 : v3 ? cssV3 : css)
    .replaceAll('{{FAQ_VENDA}}', FAQ_VENDA)
    .replace(/\{\{(SK_[A-Z]+)\}\}/g, (_, n) => FATOS_SK[n])
    .replaceAll('{{TERMOS_VENDA}}', TERMOS_VENDA)
    .replaceAll('{{ABOUT_VENDA}}', ABOUT_VENDA)
    .replaceAll('{{KITS_EMAIL}}', PRIVACIDADE_EMAIL)
    .replaceAll('{{KITS_COBRANCA}}', CARTAO ? 'charge you by Pix or credit card' : 'issue the Pix charge')
    .replaceAll('{{KITS_CARTAO}}', CARTAO ? PRIVACIDADE_CARTAO : '')
    .replaceAll('{{KITS_STATUS}}', COMPRA ? 'Live' : 'Not on sale yet')
    .replaceAll('{{CABECA_JS}}', cab)
    .replaceAll('{{CORPO_JS}}', corpo)
    .replaceAll('{{JSONLD_V3}}', jsonldV3)
    .replaceAll('{{JSONLD_V4}}', jsonldV4b)
    .replaceAll('{{JSONLD_SITE}}', jsonldSite)
    .replaceAll('{{JSONLD}}', jsonld);
  if (/\{\{[A-Z_]+\}\}/.test(s)) throw new Error('marcador sobrando em ' + nome);
  if (/ style="/.test(s)) throw new Error('style inline em ' + nome + ' (a CSP bloqueia)');
  if (v3 === 'v4' || v3 === 'pt4') { if (!s.includes('</head>')) throw new Error('sem </head> em ' + nome); s = s.replace('</head>', GTM + CLARITY + '</head>'); if (!/<body[^>]*>/.test(s)) throw new Error('sem <body> em ' + nome); s = s.replace(/<body[^>]*>/, (m) => m + GTM_NOSCRIPT); }
  // o blog não passa pelo aperto de espaços: ele comeria o espaço entre um link e o negrito do texto do post
  if (!dst.startsWith('blog/')) s = s.replace(/>\s+</g, '><');
  fs.mkdirSync(path.dirname(path.join(D, dst)), { recursive: true });
  fs.writeFileSync(path.join(D, dst), s);
}

// hashes da CSP a partir dos arquivos FINAIS
const h = (s) => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";
const scr = new Set();
const scrCompra = new Set(); // só os scripts das páginas de compra e pedido ('priv')
const sty = new Set();
for (const [, f, , tipo] of PAGINAS) {
  const s = fs.readFileSync(path.join(D, f), 'utf8');
  for (const m of s.matchAll(/<script>([\s\S]*?)<\/script>/g)) { scr.add(h(m[1])); if (tipo === 'priv') scrCompra.add(h(m[1])); }
  for (const m of s.matchAll(/<style>([\s\S]*?)<\/style>/g)) sty.add(h(m[1]));
}

fs.cpSync(path.join(S, 'assets'), path.join(D, 'assets'), { recursive: true });
fs.rmSync(path.join(D, 'assets/marca.svg'));
fs.copyFileSync(path.join(S, 'assets/v4/marca/icon.svg'), path.join(D, 'favicon.svg')); // ícone com acabamento (13/11); o marca.svg laranja é só do cabeçalho da v2
// /favicon.ico e /apple-touch-icon.png (pedidos automáticos dos navegadores e do iOS): o ícone com acabamento (13/11)
fs.copyFileSync(path.join(S, 'assets/v4/marca/favicon.ico'), path.join(D, 'favicon.ico'));
const G = path.join(R, 'gerado');
fs.copyFileSync(path.join(S, 'assets/v4/marca/apple-touch-icon.png'), path.join(D, 'apple-touch-icon.png'));
if (fs.existsSync(path.join(G, 'og.jpg'))) fs.copyFileSync(path.join(G, 'og.jpg'), path.join(D, 'assets/og.jpg'));
// /llms.txt (13/11): resumo da empresa e dos produtos para assistentes de IA; só fato que já está na vitrine. Fora do sitemap.
// Seção "## Blog" gerada dos posts (13/11): cada post novo entra sozinho no mesmo deploy; sem post, não há seção.
const llmsBlog = POSTS.length
  ? '\n## Blog\n\n- [Blog](https://dcsolutions.app/blog/): Articles from DC Solutions on how we plan, build, launch and look after small digital products.\n' +
    [...POSTS].sort((a, b) => (b.data > a.data ? 1 : -1)).map((p) => `- [${p.titulo}](https://dcsolutions.app/blog/${p.slug}): ${p.descricao}\n`).join('')
  : '';
const llmsKits = llmsSkills(KITS, COMPRA);
fs.writeFileSync(path.join(D, 'llms.txt'), fs.readFileSync(path.join(S, 'llms.txt'), 'utf8').trimEnd() + '\n' + llmsKits + llmsBlog);
fs.writeFileSync(path.join(D, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://dcsolutions.app/sitemap.xml\n');
// /app-ads.txt (12/12, #1665): linha do AdMob do app Constante; texto puro, sem redirect.
fs.writeFileSync(path.join(D, 'app-ads.txt'), fs.readFileSync(path.join(S, 'app-ads.txt'), 'utf8'));
// sitemap.xml é o da v4; o Worker serve sitemap-v3.xml no lugar dele com VITRINE_V4 desligada
const sitemap = (us, lm = {}) => '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  us.map((u) => `<url><loc>https://dcsolutions.app/${u}</loc>${lm[u] ? `<lastmod>${lm[u]}</lastmod>` : ''}</url>`).join('') + '</urlset>\n';
fs.writeFileSync(path.join(D, 'skills/_llms.txt'), llmsLoja(KITS, COMPRA));
fs.mkdirSync(path.join(D, 'skills', GRATIS), { recursive: true });
fs.copyFileSync(path.join(R, GRATIS_ARQUIVO), path.join(D, 'skills', GRATIS, 'SKILL.md'));
// a loja tem sitemap e robots próprios (o Worker serve no endereço dela)
fs.writeFileSync(path.join(D, 'skills/_sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  urlsSkills(KITS).map((u) => `<url><loc>${LOJA}/${u}</loc><lastmod>${u === 'condicoes' ? '2026-12-28' : u.startsWith('guias') ? GUIAS.data : '2026-12-29'}</lastmod></url>`).join('') + '</urlset>\n');
fs.writeFileSync(path.join(D, 'skills/_robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${LOJA}/sitemap.xml\n`);
// lastmod (SEO DC-11): data real da última mudança de cada página. ATUALIZE ao publicar mudança na página.
const LASTMOD_V4 = { '': '2026-12-28', privacy: '2026-12-28', terms: '2026-12-28', about: '2026-12-28', press: '2026-11-13' };
// blog: cada post com lastmod (atualizado ou data); o índice /blog/ só entra quando houver post (sem post ele tem noindex)
const blogUrls = POSTS.map((p) => `blog/${p.slug}`);
for (const p of POSTS) LASTMOD_V4[`blog/${p.slug}`] = p.atualizado || p.data;
if (POSTS.length) LASTMOD_V4['blog/'] = POSTS.map((p) => p.atualizado || p.data).sort().pop();
fs.writeFileSync(path.join(D, 'sitemap.xml'), sitemap(['', 'privacy', 'terms', 'about', 'press', ...(POSTS.length ? ['blog/', ...blogUrls] : [])], LASTMOD_V4));
// IndexNow: a chave é pública por definição (o arquivo na raiz prova que o site é nosso); o ping é ferramentas/indexnow.mjs
fs.writeFileSync(path.join(D, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);
// manifest (SEO DC-13), com os ícones da marca Anel
fs.writeFileSync(path.join(D, 'site.webmanifest'), JSON.stringify({
  name: 'DC Solutions', short_name: 'DC Solutions', start_url: '/', display: 'browser',
  background_color: '#f1f2ee', theme_color: '#1f2d4d',
  icons: [
    { src: '/assets/v4/marca/icone-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/assets/v4/marca/icone-512.png', sizes: '512x512', type: 'image/png' },
  ],
}) + '\n');
fs.writeFileSync(path.join(D, 'sitemap-v3.xml'), sitemap(['', 'en', 'privacidade', 'termos']));
// OG da v4: a imagem em inglês da v3 (sem cidade), num endereço novo por causa do cache de 30 dias
fs.mkdirSync(path.join(D, 'assets/v4'), { recursive: true });
fs.copyFileSync(path.join(S, 'assets/v3/og-en.jpg'), path.join(D, 'assets/v4/og.jpg'));

const csp = [
  "default-src 'none'",
  // Google Ads (AW-18576616166, no GTM desde 15/11): googleadservices, googleads.g.doubleclick, ad.doubleclick, www.google.com (rmkt/ccm),
  // td.doubleclick (frame) e o Google do país do visitante (1p-user-list) nos países mais prováveis; nos outros, só a lista de remarketing falha
  `script-src ${[...scr].join(' ')} https://*.clarity.ms https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com`,
  `style-src ${[...sty].join(' ')}`,
  "img-src 'self' data: https://*.clarity.ms https://c.bing.com https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.g.doubleclick.net https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://ad.doubleclick.net https://www.google.com.br https://www.google.co.uk https://www.google.de https://www.google.fr https://www.google.es https://www.google.it https://www.google.pt https://www.google.nl https://www.google.pl https://www.google.ca https://www.google.com.mx https://www.google.com.ar https://www.google.cl https://www.google.com.co https://www.google.com.pe https://www.google.co.in https://www.google.com.au https://www.google.co.jp https://www.google.com.tr https://www.google.co.id",
  "font-src 'self'",
  "media-src 'self'", // vídeo de demonstração em /skills/animacao
  "connect-src 'self' https://*.clarity.ms https://c.bing.com https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.g.doubleclick.net https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://ad.doubleclick.net",
  "frame-src https://www.googletagmanager.com https://td.doubleclick.net",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');
// Compra e pedido (onde o cartão é digitado): nenhum script, imagem, conexão ou quadro de terceiros.
const cspCompra = [
  "default-src 'none'",
  `script-src ${[...scrCompra].join(' ')}`,
  `style-src ${[...sty].join(' ')}`,
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');
fs.mkdirSync(path.join(R, 'worker'), { recursive: true });
fs.writeFileSync(path.join(R, 'worker', 'csp.js'), '// gerado por ferramentas/build.mjs\nexport const CSP = ' + JSON.stringify(csp) + ';\nexport const CSP_COMPRA = ' + JSON.stringify(cspCompra) + ';\n');
console.log('dist ok; scripts', scr.size, 'styles', sty.size);
