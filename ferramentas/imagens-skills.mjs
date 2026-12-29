// Imagens montadas a partir da entrega das fotos: banner do início e capas do card na home em inglês.
// As fotos de cada kit (src/assets/v4/skills/fotos) vêm prontas da entrega das skills; aqui nada as altera.
// uso: PUPPETEER=<pasta com puppeteer-core> node ferramentas/imagens-skills.mjs
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(RAIZ, 'src/assets/v4/skills');
const puppeteer = createRequire(path.join(process.env.PUPPETEER || RAIZ, 'x.js'))('puppeteer-core');
const catalogo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/skills/catalogo.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const fonte = (arq, familia, peso) => `@font-face{font-family:${familia};font-weight:${peso};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(RAIZ, 'src/assets/fonts', arq)).toString('base64')}) format('woff2')}`;
const FONTES = fonte('barlow-400.woff2', 'B', 400) + fonte('barlow-600.woff2', 'B', 600) + fonte('barlow-cond-700.woff2', 'BC', 700);

const ANIL = '#1f2d4d';
const CSS = `${FONTES}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:B;color:#1b1b1b;overflow:hidden}
.t{position:relative;width:100vw;height:100vh;overflow:hidden;background:var(--c);color:var(--t)}
.t.claro{background:#fff;color:#1b1b1b}
.a{position:absolute}
h1,h2,.bc{font-family:BC;font-weight:700;line-height:.95;text-wrap:balance}
.papel{position:absolute;background:#fff;color:#1b1b1b;box-shadow:0 3px 0 #0003}
.papel p{line-height:1.35}
.lin{display:flex;justify-content:space-between;gap:24px;padding:11px 0}
.recibo .lin{padding:5px 0}
.bolha{border-radius:22px;padding:24px 28px;font-size:34px;line-height:1.32;color:#1b1b1b}
.conversa .bolha{font-size:41px}
.risco{text-decoration:line-through;text-decoration-thickness:5px;text-decoration-color:#d8432b}
b{font-weight:600}
`;
const tela = (cor, tinta, corpo, claro) => `<!doctype html><meta charset="utf-8"><style>${CSS}</style><div class="t${claro ? ' claro' : ''}" style="--c:${cor};--t:${tinta}">${corpo}</div>`;

// cor chapada do kit, sem brilho nem degradê; tinta escura só onde a cor é clara
const claro = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };
const livro = (k, x, y, w, h, t) => `<div class="a" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${k.cor};color:${claro(k.cor) ? '#1b1b1b' : '#fff'};box-shadow:0 0 0 3px #fff;padding:${t * 0.55}px ${t * 0.5}px"><p class="bc" style="font-size:${t}px">${esc(k.nome)}</p><p style="margin-top:${t * 0.3}px;font-size:${t * 0.5}px;line-height:1.25">${k.skills.length} skills</p></div>`;

const recibo = (x, y, w, giro) => `<div class="papel recibo" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${giro}deg);padding:34px 46px 40px;font-size:34px">
<p class="bc" style="font-size:52px;margin-bottom:18px">Luminária a R$ 99,90</p>
${[['Produto', '38,00'], ['Comissão e imposto (18%)', '17,98'], ['Custo fixo da venda', '6,50'], ['Frete para receber', '3,00'], ['Embalagem', '2,50']].map(([n, v]) => `<div class="lin"><span>${n}</span><span>${v}</span></div>`).join('')}
<div class="lin" style="border-top:4px solid #1b1b1b;margin-top:10px;padding-top:12px;align-items:baseline"><b style="font-size:40px">Sobra para você</b><span class="bc" style="font-size:78px;color:#1f3fd6;white-space:nowrap">R$ 31,92</span></div></div>`;

const soltos = catalogo.filter((k) => !k.kits);
const porId = (id) => catalogo.find((k) => k.id === id);
const criacao = porId('criacao').kits.map(porId);
const semKit = (k) => k.nome.replace(/^Kit /, '');
const linha = (k, x, y, w, h, t, resto = '') => `<div class="a" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${k.cor};color:${claro(k.cor) ? '#1b1b1b' : '#fff'};box-shadow:0 0 0 3px #fff;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 ${t * 0.45}px;white-space:nowrap"><p class="bc" style="font-size:${t}px">${esc(semKit(k))}</p>${resto}</div>`;
// uma coluna por pacote, com os kits dele
const colunas = (x, y, w, vao, alto, t, titulo) => [porId('combo'), porId('criacao')].map((p, c) => {
  const cx = x + c * (w + vao);
  return `<div class="a" style="left:${cx}px;top:${y}px;width:${w}px"><p class="bc" style="font-size:${titulo}px">${esc(p.nome.split(',')[0])}</p><p style="font-size:${titulo * 0.62}px;margin-top:6px">${p.skills.length} skills</p></div>` +
    p.kits.map((id, i) => linha(porId(id), cx, y + titulo * 2.1 + i * (alto + 10), w, alto, t)).join('');
}).join('');
// banner a: todos os kits; banner b: o recibo. o lado esquerdo fica livre para o texto da página
const banners = {
  a: tela(ANIL, '#ffffff', soltos.map((k, i) => livro(k, 864 + (i % 3) * 212, 87 + Math.floor(i / 3) * 202, 200, 190, 34)).join('')),
  b: tela(ANIL, '#ffffff', `<div class="a" style="left:0;top:0;zoom:.6">${recibo(1560, 384, 860, 2)}</div>`),
  // os 5 kits do Pacote Criação, dentro da faixa que o corte do computador mostra
  c: tela(ANIL, '#ffffff', criacao.map((k, i) => livro(k, 864 + (i % 3) * 212, 200 + Math.floor(i / 3) * 190, 200, 178, 34)).join('')),
  // os 2 pacotes, para a página do kit que está nos dois
  d: tela(ANIL, '#ffffff', colunas(866, 196, 300, 24, 52, 28, 40)),
};

const navegador = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const aba = await navegador.newPage();
const foto = async (html, w, h, escala = 1) => {
  await aba.setViewport({ width: w, height: h, deviceScaleFactor: escala });
  await aba.setContent(html, { waitUntil: 'load' });
  await aba.evaluate(() => document.fonts.ready);
  return aba.screenshot({ type: 'webp', quality: 82 });
};
const reduzida = (buf, w, h) => foto(`<style>*{margin:0}img{display:block;width:100vw;height:100vh}</style><img src="data:image/webp;base64,${Buffer.from(buf).toString('base64')}">`, w, h);
const grava = (rel, buf) => fs.writeFileSync(path.join(SAIDA, rel), buf);

for (const [n, html] of Object.entries(banners)) {
  const b = await foto(html, 1536, 768);
  grava(`banner/banner-${n}.webp`, b);
  grava(`banner/banner-${n}.800.webp`, await reduzida(b, 800, 400));
}
// no celular o recibo tem imagem própria, em 4:3, para a letra ficar legível
grava('banner/banner-b.fone.webp', await foto(tela(ANIL, '#ffffff', `<div class="a" style="left:0;top:0;zoom:.86">${recibo(35, 78, 860, 2)}</div>`), 800, 600));
// celular: os 5 kits do Pacote Criação em lista e os 2 pacotes lado a lado, com letra que se lê em 390 px
grava('banner/banner-c.fone.webp', await foto(tela(ANIL, '#ffffff', criacao.map((k, i) => linha(k, 32, 30 + i * 110, 736, 100, 46, `<p style="font-size:34px">${k.skills.length} skills</p>`)).join('')), 800, 600));
grava('banner/banner-d.fone.webp', await foto(tela(ANIL, '#ffffff', colunas(22, 24, 366, 24, 76, 36, 48)), 800, 600));
// as duas capas que aparecem na home em inglês
for (const slug of ['vendedor', 'pacote']) {
  const capa = fs.readFileSync(path.join(SAIDA, `fotos/${slug}/1-capa.webp`));
  grava(`${slug}-capa.webp`, await reduzida(capa, 800, 800));
}
await navegador.close();
console.log('4 banners e 2 capas');
