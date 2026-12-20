// Telas e logos do Constante e do RepSpin (#1893, 20/12), na receita de telas-v4.mjs, mas com puppeteer no Linux.
// - Constante: a tela de dentro do aparelho das imagens da App Store (1284x2778), sem a moldura, com barra de status desenhada.
// - RepSpin: o site no celular (topo e a seção dos músculos), com barra de status desenhada.
// Saída: src/assets/v4/telas/<nome>-{330,390,540,780}.webp e src/assets/v4/logos/{constante,repspin}.webp (112 px).
// uso: PUPPETEER=<pasta com node_modules/puppeteer-core> node ferramentas/telas-1893.mjs <pasta com os PNGs da App Store e os ícones>
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(path.join(process.env.PUPPETEER || '.', 'package.json'));
const puppeteer = require('puppeteer-core');

const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(R, 'src/assets/v4/telas');
const LOGOS = path.join(R, 'src/assets/v4/logos');
const BRUTO = process.argv[2];
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const conv = await b.newPage();
await conv.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
const png = (buf) => 'data:image/png;base64,' + Buffer.from(buf).toString('base64');
const arq = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');

// mesmo filtro de telas-v4.mjs: nada de preço, "lifetime", loja etc. no texto visível de uma captura de site
const PROIBIDO = /R\$|US?\$|€|\bPIX\b|premium|grátis|gratuito|\bfree\b|price|preço|vital[ií]ci|lifetime|Play Store|Google Play|App Store|\bAPK\b|steam|garantia|guarantee|depoimento|testimonial|Divin[oó]polis/i;
async function trava(p, nome) {
  const t = await p.evaluate(() => [...document.querySelectorAll('body *')].filter((x) => {
    const q = x.getBoundingClientRect();
    return x.checkVisibility() && q.width && q.bottom > 0 && q.top < innerHeight && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  }).map((x) => [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ')).join(' | '));
  const m = t.match(PROIBIDO);
  if (m) throw new Error(nome + ': termo proibido na tela: ' + m[0]);
  return t;
}

// salva a tela (390x844 em qualquer densidade) em 780, 540, 390 e 330 de largura
async function salvar(src, nome) {
  for (const w of [780, 540, 390, 330]) {
    const d = await conv.evaluate(async (src, w) => {
      const i = new Image(); i.src = src; await i.decode();
      const h = Math.round(w * 844 / 390), c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      const ch = Math.min(i.height, i.width * 844 / 390);
      x.drawImage(i, 0, 0, i.width, ch, 0, 0, w, Math.round(ch * w / i.width));
      return c.toDataURL('image/webp', w >= 780 ? 0.9 : 0.85);
    }, src, w);
    fs.writeFileSync(path.join(OUT, `${nome}-${w}.webp`), Buffer.from(d.split(',')[1], 'base64'));
  }
  console.log('ok', nome);
}

const ICONES = (cor) => `<svg width="18" height="12" viewBox="0 0 18 12" fill="${cor}"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
<svg width="16" height="12" viewBox="0 0 16 12" fill="${cor}"><path d="M8 2.6c2.3 0 4.4.9 6 2.4l1.3-1.4A10.6 10.6 0 0 0 8 .7 10.6 10.6 0 0 0 .7 3.6L2 5c1.6-1.5 3.7-2.4 6-2.4Zm0 3.8c1.3 0 2.5.5 3.4 1.3l1.3-1.4A6.7 6.7 0 0 0 8 4.5c-1.8 0-3.5.7-4.7 1.8l1.3 1.4c.9-.8 2.1-1.3 3.4-1.3Zm0 3.8c.5 0 .9.2 1.3.5L8 12 6.7 10.7c.4-.3.8-.5 1.3-.5Z"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="${cor}" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.5" fill="${cor}"/><path d="M25 4.5v4a2.2 2.2 0 0 0 0-4Z" fill="${cor}" opacity=".45"/></svg>`;
// fundoPe/pe: faixa de baixo noutra cor (a barra de abas branca do Constante vai de borda a borda)
async function compor(src, { fundo, tinta, topo = 50, base = 0, ajuste = 'largura', fundoPe, pe = 0 }) {
  if (fundo === 'auto') fundo = await conv.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const c = document.createElement('canvas'); c.width = 4; c.height = 4; c.getContext('2d').drawImage(i, 6, 6, 4, 4, 0, 0, 4, 4);
    const d = c.getContext('2d').getImageData(1, 1, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`;
  }, src);
  const corpo = fundoPe ? `linear-gradient(to bottom,${fundo} ${pe}px,#e6e9ef ${pe}px,#e6e9ef ${pe + 1}px,${fundoPe} ${pe + 1}px)` : fundo;
  const html = `<html><head><style>
  body{margin:0;width:390px;height:844px;overflow:hidden;background:${corpo}}
  .sb{position:absolute;inset:0 0 auto;height:${topo}px;display:flex;align-items:center;justify-content:space-between;padding:6px 30px 0 46px;box-sizing:border-box;background:${fundo};color:${tinta};z-index:2}
  .h{font:600 17px/1 'Inter','Liberation Sans',Arial,sans-serif;letter-spacing:-.01em}.r{display:flex;align-items:center;gap:6px}
  .ilha{position:absolute;left:50%;top:11px;width:122px;height:35px;margin-left:-61px;border-radius:20px;background:#000;z-index:3}
  .ilha::after{content:"";position:absolute;right:13px;top:11px;width:13px;height:13px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#2b3a55,#0a0d14 70%)}
  img{position:absolute;top:${topo}px;left:50%;transform:translateX(-50%);${ajuste === 'largura' ? 'width:390px' : `height:${844 - topo - base}px`}}
  .home{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:${tinta};opacity:.85;z-index:3}
  </style></head><body><div class="sb"><span class="h">9:41</span><span class="r">${ICONES(tinta)}</span></div><div class="ilha"></div><img src="${src}"><div class="home"></div></body></html>`;
  await conv.setContent(html); await conv.evaluate(() => document.images[0].decode());
  return png(await conv.screenshot());
}

// Constante: recorta a tela do aparelho (x 134-1150, y 583-2778) e pinta os cantos arredondados da moldura
// (raio ~100 px) com a cor da tela em cima e o branco da barra de abas embaixo
async function telaConstante(f) {
  return conv.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const X = 134, Y = 583, W = 1016, H = 2778 - 583, Rr = 100;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(i, X, Y, W, H, 0, 0, W, H);
    const canto = (cx, cy, qx, qy, cor) => {
      x.save(); x.beginPath(); x.rect(qx, qy, Rr, Rr); x.arc(cx, cy, Rr, 0, Math.PI * 2, true); x.clip('evenodd');
      x.fillStyle = cor; x.fillRect(qx, qy, Rr, Rr); x.restore();
    };
    canto(Rr, Rr, 0, 0, 'rgb(246,248,252)'); canto(W - Rr, Rr, W - Rr, 0, 'rgb(246,248,252)');
    canto(Rr, H - Rr, 0, H - Rr, '#fff'); canto(W - Rr, H - Rr, W - Rr, H - Rr, '#fff');
    return c.toDataURL('image/png');
  }, arq(f));
}
for (const [f, nome] of [['cst-01-hoje.png', 'constante-hoje'], ['cst-02-trilha.png', 'constante-trilha']]) {
  const t = await telaConstante(path.join(BRUTO, f));
  // altura útil 844-50-14 = 780; a barra de abas começa em 2048/2195 da tela
  const topo = 50, base = 14, pe = Math.round(topo + 2048 * (844 - topo - base) / 2195);
  await salvar(await compor(t, { fundo: 'rgb(246,248,252)', tinta: '#111', topo, base, ajuste: 'altura', fundoPe: '#fff', pe }), nome);
}

// RepSpin: o site no celular, topo da home e a seção "Pick a muscle"
{
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 794, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto('https://repspin.com/', { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));
  await trava(p, 'repspin-inicio');
  await salvar(await compor(png(await p.screenshot()), { fundo: 'auto', tinta: '#111' }), 'repspin-inicio');
  const y = await p.evaluate(() => {
    const h = [...document.querySelectorAll('h2,h3')].find((e) => /pick a muscle/i.test(e.textContent));
    if (!h) return null;
    // o rótulo acima do título logo abaixo do cabeçalho preso ao topo, com um respiro
    const r = h.previousElementSibling || h, cab = document.querySelector('header');
    return r.getBoundingClientRect().top + scrollY - (cab ? cab.getBoundingClientRect().height : 0) - 28;
  });
  if (y == null) throw new Error('repspin-musculos: seção "Pick a muscle" não encontrada');
  await p.evaluate((y) => scrollTo(0, y), y);
  await new Promise((r) => setTimeout(r, 2500));
  await trava(p, 'repspin-musculos');
  await salvar(await compor(png(await p.screenshot()), { fundo: 'auto', tinta: '#111' }), 'repspin-musculos');
  await p.close();
}

// logos: 112 px (o card mostra 56, a etiqueta 44/36), cantos arredondados pelo CSS
for (const [f, nome] of [['constante-icone.png', 'constante'], ['repspin-icone-512.png', 'repspin']]) {
  const d = await conv.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = 112;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, 112, 112);
    return c.toDataURL('image/webp', 0.9);
  }, arq(path.join(BRUTO, f)));
  fs.writeFileSync(path.join(LOGOS, nome + '.webp'), Buffer.from(d.split(',')[1], 'base64'));
  console.log('ok logo', nome);
}
await b.close();
