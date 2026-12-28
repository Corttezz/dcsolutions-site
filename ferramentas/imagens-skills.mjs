// Imagens da loja dos kits (#2299): desenhadas em HTML e fotografadas num Chrome, sem foto de gente.
// Tema de IA: núcleo com as skills ligadas, janela de conversa e cartões de skill. Texto e preço saem do catálogo.
// uso: PUPPETEER=<pasta com puppeteer-core> node ferramentas/imagens-skills.mjs
// SO=pacote/3-conteudo,animacao/5-uso-2 refaz só essas imagens, sem mexer nas outras nem nos banners
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(RAIZ, 'src/assets/v4/skills');
const puppeteer = createRequire(path.join(process.env.PUPPETEER || RAIZ, 'x.js'))('puppeteer-core');
const catalogo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/skills/catalogo.json'), 'utf8'));

const fonte = (arq, familia, peso) => `@font-face{font-family:${familia};font-weight:${peso};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(RAIZ, 'src/assets/fonts', arq)).toString('base64')}) format('woff2')}`;
const FONTES = fonte('barlow-400.woff2', 'B', 400) + fonte('barlow-600.woff2', 'B', 600) + fonte('barlow-cond-700.woff2', 'BC', 700);

const PRODUTOS = {
  vendedor: { id: 'vendedor', cor: '#6C8BFF', curto: 'Vendedor', frase: 'anunciar, responder e lucrar', uso: ['Quanto sobra de verdade em cada venda', 'preco-e-margem'], uso2: ['Saiba quando repor e quanto comprar', 'estoque-e-reposicao'] },
  atendimento: { id: 'whatsapp', cor: '#33D695', curto: 'Atendimento', frase: 'orçar, cobrar e trazer cliente de volta', uso: ['Responda bem, até quando pedem desconto', 'negociacao-sem-prejuizo'], uso2: ['Anotação solta vira orçamento claro', 'orcamento-que-fecha'] },
  emprego: { id: 'emprego', cor: '#FF7A5C', curto: 'Emprego', frase: 'currículo, recrutador e entrevista', uso: ['Um currículo ajustado para cada vaga', 'curriculo-para-vaga'], uso2: ['Treine a entrevista antes do dia', 'treino-de-entrevista'] },
  professor: { id: 'professor', cor: '#FFC940', curto: 'Professor', frase: 'aula, prova, adaptação e parecer', uso: ['Aula planejada minuto a minuto', 0], uso2: ['Prova, correção e parecer com critério', 1] },
  animacao: { id: 'animacao', cor: '#FF66B5', curto: 'Vídeo Animado', frase: 'roteiro, desenho e legenda', uso: ['Um personagem para vender por você', 0], uso2: ['O mesmo personagem em todas as cenas', 'estilo-visual'], nota: 'O gerador de imagem não está incluído.' },
};
const kit = (slug) => catalogo.find((k) => k.id === PRODUTOS[slug].id);
const COMBO = catalogo.find((k) => k.id === 'combo');
const SOLTOS = Object.keys(PRODUTOS);
const reais = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
const COR_PACOTE = '#9D8CFF';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// estrela de quatro pontas: o sinal de IA do desenho
const faisca = (t, cor) => `<svg width="${t}" height="${t}" viewBox="-50 -50 100 100"><path fill="${cor}" d="M0-48C5-16 16-5 48 0 16 5 5 16 0 48-5 16-16 5-48 0-16-5-5-16 0-48Z"/></svg>`;

const CSS = `${FONTES}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:B;color:#EEF1FF;background:#090D1C;overflow:hidden}
.t{position:relative;width:100vw;height:100vh;overflow:hidden;background:radial-gradient(circle at 50% 42%,color-mix(in srgb,var(--c) 30%,transparent),transparent 62%),#090D1C}
.t::before{content:'';position:absolute;inset:0;background-image:linear-gradient(#ffffff0d 1px,transparent 1px),linear-gradient(90deg,#ffffff0d 1px,transparent 1px);background-size:60px 60px;-webkit-mask-image:radial-gradient(circle at 50% 45%,#000 30%,transparent 80%)}
.a{position:absolute}
h1,h2{font-family:BC;font-weight:700;line-height:1.02;text-wrap:balance}
.selo{display:inline-flex;align-items:center;gap:12px;padding:12px 24px;border-radius:99px;border:2px solid color-mix(in srgb,var(--c) 60%,transparent);background:#0f1530;font-weight:600;font-size:28px}
.vidro{background:linear-gradient(160deg,#1a2247f2,#10162ff2);border:2px solid color-mix(in srgb,var(--c) 45%,#2a3466);border-radius:28px;box-shadow:0 24px 70px #0009,0 0 40px color-mix(in srgb,var(--c) 18%,transparent)}
.nucleo{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#fff,var(--c) 34%,#141a3c 78%);box-shadow:0 0 70px var(--c),0 0 160px color-mix(in srgb,var(--c) 55%,transparent)}
.mono{font-family:ui-monospace,Menlo,Consolas,monospace;color:var(--c)}
.pe{position:absolute;left:60px;right:60px;bottom:28px;font-size:22px;color:#9aa4cf;text-align:center}
.janela{overflow:hidden}
.barra{display:flex;align-items:center;gap:12px;padding:22px 30px;border-bottom:2px solid #ffffff14;font-weight:600;font-size:28px}
.voce{margin:30px 30px 0 130px;padding:24px 30px;border-radius:26px 26px 6px 26px;background:#2b3566;font-size:30px;line-height:1.35}
.ia{display:flex;gap:20px;margin:28px 30px 30px}
.ia>.fala{flex:1;padding:24px 30px;border-radius:6px 26px 26px 26px;background:color-mix(in srgb,var(--c) 16%,#10162f);border:2px solid color-mix(in srgb,var(--c) 40%,transparent);font-size:30px;line-height:1.35}
.ia p+p{margin-top:14px}
.ia b{color:var(--c)}
.usando{display:flex;align-items:center;gap:12px;margin-bottom:16px;font-size:24px;color:#aab3dd}
.pontos{display:flex;gap:10px;margin-right:10px}
.pontos i{width:18px;height:18px;border-radius:50%;background:#ff5f57}
.pontos i+i{background:#febc2e}
.pontos i+i+i{background:#28c840}
em{font-style:normal;color:var(--c)}
.chips{display:flex;justify-content:center;gap:16px}
.chips span{padding:14px 24px;border-radius:14px;background:#141b3d;border:2px solid #ffffff1f;font-weight:600;font-size:26px;white-space:nowrap}
`;
const PONTOS = '<span class="pontos"><i></i><i></i><i></i></span>';
const chips = (lista, baixo = 46) => `<div class="a chips" style="left:30px;right:30px;bottom:${baixo}px">${lista.map((t) => `<span>${t}</span>`).join('')}</div>`;

const tela = (cor, corpo) => `<!doctype html><meta charset="utf-8"><style>${CSS}</style><div class="t" style="--c:${cor}">${corpo}</div>`;
const topo = (h, sub = '', t = 76) => `<div class="a" style="left:60px;right:60px;top:60px;text-align:center"><h2 style="font-size:${t}px">${esc(h)}</h2>${sub ? `<p style="margin-top:16px;font-size:30px;color:#b9c1e8">${esc(sub)}</p>` : ''}</div>`;

// núcleo no centro com os módulos ligados em volta
function orbita(cx, cy, rx, ry, itens, largura, tam = 27) {
  const pos = itens.map((_, i) => { const a = -Math.PI / 2 + (i + 0.5) * 2 * Math.PI / itens.length; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  return `<svg class="a" style="left:0;top:0" width="100%" height="100%">
${[0.55, 0.82].map((f) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx * f}" ry="${ry * f}" fill="none" stroke="var(--c)" stroke-opacity=".28" stroke-width="2" stroke-dasharray="4 12"/>`).join('')}
${pos.map(([x, y], i) => `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${itens[i].cor || 'var(--c)'}" stroke-width="3" stroke-opacity=".7"/><circle cx="${cx + (x - cx) * 0.52}" cy="${cy + (y - cy) * 0.52}" r="7" fill="#fff"/>`).join('')}</svg>
<div class="nucleo" style="left:${cx - 105}px;top:${cy - 105}px;width:210px;height:210px">${faisca(110, '#fff')}</div>
${pos.map(([x, y], i) => `<div class="a vidro" style="${itens[i].cor ? `--c:${itens[i].cor};` : ''}left:${x - largura / 2}px;top:${y - 56}px;width:${largura}px;height:112px;display:flex;align-items:center;justify-content:center;gap:14px;padding:0 18px;text-align:center;font-weight:600;font-size:${tam}px;line-height:1.15">${faisca(24, 'var(--c)')}<span>${esc(itens[i].nome)}</span></div>`).join('')}`;
}

const ACENTOS = { anuncio: 'anúncio', reclamacao: 'reclamação', preco: 'preço', reposicao: 'reposição', salario: 'salário', orcamento: 'orçamento', cobranca: 'cobrança', avaliacao: 'avaliação', negociacao: 'negociação', prejuizo: 'prejuízo', curriculo: 'currículo', correcao: 'correção', revisao: 'revisão', historia: 'história', animacao: 'animação', codigo: 'código', video: 'vídeo', linkedin: 'LinkedIn' };
const nomeSkill = (id) => { const s = id.split('-').map((p) => ACENTOS[p] || p).join(' '); return s[0].toUpperCase() + s.slice(1); };

const capa = (slug) => {
  const p = PRODUTOS[slug], k = kit(slug);
  return tela(p.cor, `<div class="a" style="left:40px;right:40px;top:46px;text-align:center"><span class="selo">${faisca(26, p.cor)}6 skills de IA para o Claude</span>
<h1 style="margin-top:26px;font-size:${k.nome.length > 18 ? 82 : 124}px;white-space:nowrap">Kit <em>${esc(k.nome.replace(/^Kit /, ''))}</em></h1><p style="margin-top:8px;font-size:34px;color:#c5ccf0">Para ${esc(p.frase)}</p></div>
<div class="a vidro janela" style="left:110px;right:110px;top:380px">
<div class="barra">${PONTOS}<span class="mono">kit-${slug}</span><span style="margin-left:auto">${faisca(32, p.cor)}</span></div>
<div style="padding:16px 34px 20px">${k.skills.map((s, i) => `<div style="display:flex;align-items:center;gap:20px;height:88px;${i ? 'border-top:2px solid #ffffff12' : ''}">${faisca(30, p.cor)}<span class="mono" style="font-size:36px;color:#EEF1FF">${esc(s.id)}</span><span style="margin-left:auto;font-size:32px;color:var(--c)">✓</span></div>`).join('')}</div></div>
${chips([reais(centavos(k)), 'Pagamento único', 'Garantia de 7 dias'])}`);
};

const uso = (slug, [titulo, ref]) => {
  const p = PRODUTOS[slug], k = kit(slug);
  const s = typeof ref === 'number' ? k.skills[ref] : k.skills.find((x) => x.id === ref);
  return tela(p.cor, `${topo(titulo)}
<div class="nucleo" style="left:515px;top:300px;width:170px;height:170px">${faisca(90, '#fff')}</div>
<svg class="a" style="left:0;top:460px" width="1200" height="100"><path d="M600 10V90" stroke="var(--c)" stroke-width="4" stroke-dasharray="6 10"/></svg>
<div class="a vidro janela" style="left:100px;right:100px;top:550px">
<div class="barra">${PONTOS}<span class="mono">${esc(s.id)}</span><span style="margin-left:auto;color:#9aa4cf;font-weight:400;font-size:24px">skill ativada</span></div>
<div style="padding:34px 40px 40px"><p style="font-family:BC;font-size:50px;line-height:1.1">${esc(s.titulo)}</p>
<p class="usando" style="margin:30px 0 0">Você pede assim</p><div style="margin-top:14px;padding:24px 30px;border-radius:22px;background:#2b3566;font-size:32px;line-height:1.35">${esc(s.exemplo)}</div></div></div>
${p.nota ? `<p class="pe">${esc(p.nota)}</p>` : ''}`);
};

const comparacao = (slug) => {
  const p = PRODUTOS[slug], k = kit(slug);
  const s = k.skills.find((x) => x.id === p.uso[1]) || k.skills[0];
  const coluna = (x, titulo, cor, sinal, itens) => `<div class="a vidro" style="--c:${cor};left:${x}px;top:440px;width:525px;height:520px;padding:36px 34px"><p style="font-family:BC;font-size:50px;color:var(--c)">${titulo}</p>${itens.map((t) => `<p style="display:flex;gap:18px;margin-top:34px;font-size:30px;line-height:1.3"><b style="color:var(--c)">${sinal}</b><span>${t}</span></p>`).join('')}</div>`;
  return tela(p.cor, `${topo(p.uso[0])}
<div class="a vidro" style="left:60px;right:60px;top:270px;padding:30px 36px;font-size:32px;line-height:1.3">“${esc(s.exemplo)}”</div>
${coluna(60, 'Sem a skill', '#8b93b8', '✕', ['Você explica o contexto de novo a cada conversa', 'Cada resposta vem num formato', 'Você ajusta o pedido até servir'])}
${coluna(615, 'Com a skill', p.cor, '✓', ['O passo a passo já está no arquivo', 'Você pede do seu jeito, em português', 'Você confere a resposta e usa'])}
${p.nota ? `<p class="pe">${esc(p.nota)}</p>` : chips([`Skill <em>${esc(s.id)}</em>`])}`);
};

const exemplo = (slug) => {
  const p = PRODUTOS[slug], x = kit(slug).exemplo;
  return tela(p.cor, `${topo('Você escreve. A IA entrega pronto.', '', 66)}
<div class="a vidro janela" style="left:70px;right:70px;top:600px;transform:translateY(-50%)">
<div class="barra">${PONTOS}Claude com o Kit ${esc(p.curto)}</div>
<div class="voce">${esc(x.de)}</div>
<div class="ia"><div class="nucleo" style="position:static;flex:none;width:72px;height:72px;box-shadow:0 0 30px var(--c)">${faisca(40, '#fff')}</div><div class="fala">${x.para.map((t) => `<p>${t}</p>`).join('')}</div></div></div>
<p class="pe">Exemplo ilustrativo. A resposta da IA varia: confira antes de usar.</p>`);
};

const conteudo = (slug) => {
  const p = PRODUTOS[slug], k = kit(slug);
  return tela(p.cor, `${topo('As 6 skills do kit', 'E o que pedir a cada uma')}
<div class="a" style="left:60px;right:60px;top:260px;display:grid;grid-template-columns:1fr 1fr;gap:28px">
${k.skills.map((s) => `<div class="vidro" style="height:276px;padding:28px 30px">${faisca(34, p.cor)}<p style="margin-top:10px;font-family:BC;font-size:36px;line-height:1.08">${esc(s.titulo)}</p><p style="margin-top:12px;font-size:25px;line-height:1.3;color:#b9c1e8">“${esc(s.exemplo)}”</p></div>`).join('')}</div>`);
};

const passos = (cor) => tela(cor, `${topo('Como você recebe')}
<svg class="a" style="left:0;top:0" width="1200" height="1200"><path d="M230 330V930" stroke="var(--c)" stroke-width="5" stroke-dasharray="8 14"/></svg>
${[['Pague no Pix', 'Pagamento único, sem assinatura'], ['Baixe na página do pedido', 'PDF e ZIP com as skills'], ['Abra no Claude', 'Envie as skills e peça do seu jeito']].map(([t, s], i) => `<div class="nucleo" style="left:150px;top:${250 + i * 300}px;width:160px;height:160px;font-family:BC;font-size:82px;text-shadow:0 2px 14px #000a">${i + 1}</div>
<div class="a vidro" style="left:370px;right:70px;top:${240 + i * 300}px;height:180px;padding:36px 40px"><p style="font-family:BC;font-size:54px;line-height:1">${t}</p><p style="margin-top:14px;font-size:29px;color:#b9c1e8">${s}</p></div>`).join('')}`);

const garantia = (cor) => tela(cor, `${topo('Compra garantida', '', 100)}
<svg class="a" style="left:310px;top:230px;filter:drop-shadow(0 0 60px ${cor})" width="580" height="660" viewBox="0 0 580 660"><path d="M290 10 560 110V330C560 490 450 590 290 650 130 590 20 490 20 330V110Z" fill="#121938" stroke="${cor}" stroke-width="10"/></svg>
<div class="a" style="left:0;right:0;top:340px;text-align:center"><p style="font-family:BC;font-size:250px;line-height:1">7</p><p style="font-family:BC;font-size:90px;line-height:1;color:var(--c)">dias</p></div>
<p class="a" style="left:120px;right:120px;top:950px;text-align:center;font-size:42px;line-height:1.35">Para desistir e receber o valor de volta,<br>sem precisar explicar o motivo.</p>`);

const kitsEmVolta = () => SOLTOS.map((s) => ({ nome: PRODUTOS[s].curto, cor: PRODUTOS[s].cor }));
const caixa = (s, x, y, giro) => { const p = PRODUTOS[s]; return `<div class="a vidro" style="--c:${p.cor};left:${x}px;top:${y}px;width:280px;height:360px;transform:rotate(${giro}deg);padding:30px 24px;text-align:center;border-width:3px">${faisca(96, p.cor)}<p style="margin-top:22px;font-size:26px;color:#c5ccf0">Kit</p><p style="font-family:BC;font-size:${p.curto.length > 9 ? 44 : 50}px;line-height:1.02;color:var(--c)">${p.curto}</p><p style="margin-top:18px;font-weight:600;font-size:26px">6 skills</p></div>`; };
const pacoteCapa = () => tela(COR_PACOTE, `<div class="a" style="left:30px;right:30px;top:46px;text-align:center"><span class="selo">${faisca(26, COR_PACOTE)}Skills de IA para o Claude</span>
<h1 style="margin-top:28px;font-size:128px">Pacote com <em>30 skills</em></h1><p style="margin-top:10px;font-size:36px;color:#c5ccf0">Os 5 kits num pagamento só</p></div>
${caixa('vendedor', 120, 368, -5)}${caixa('atendimento', 460, 356, 0)}${caixa('emprego', 800, 368, 5)}${caixa('professor', 280, 712, -3)}${caixa('animacao', 640, 712, 3)}
${chips([reais(centavos(COMBO)), 'Pagamento único', 'Garantia de 7 dias'])}`);

const centavos = (k) => (k.preco > 1000 ? k.preco / 100 : k.preco);
const pacoteUso = () => {
  const junto = centavos(COMBO), soma = SOLTOS.reduce((n, s) => n + centavos(kit(s)), 0);
  return tela(COR_PACOTE, `${topo('Os 5 kits juntos', '30 skills de IA num pagamento só', 92)}
<div class="a" style="left:100px;right:100px;top:290px">${SOLTOS.map((s) => `<div class="vidro" style="--c:${PRODUTOS[s].cor};display:flex;align-items:center;gap:22px;height:100px;margin-bottom:18px;padding:0 34px;font-size:36px;font-weight:600">${faisca(34, PRODUTOS[s].cor)}<span>Kit ${PRODUTOS[s].curto}</span><span style="margin-left:auto;font-weight:400;color:#b9c1e8">${reais(centavos(kit(s)))}</span></div>`).join('')}</div>
<div class="a" style="left:0;right:0;top:930px;text-align:center"><p style="font-family:BC;font-size:140px;line-height:1">${reais(junto)}</p><p style="margin-top:8px;font-size:34px;color:#b9c1e8">Separados, custam ${reais(soma)}</p></div>`);
};
const pacoteConteudo = () => tela(COR_PACOTE, `${topo('As 30 skills do pacote', '', 72)}
<div class="a" style="left:50px;right:50px;top:170px;display:grid;grid-template-columns:1fr 1fr;gap:22px">
${SOLTOS.map((s) => `<div class="vidro" style="--c:${PRODUTOS[s].cor};padding:16px 26px;height:318px"><p style="font-family:BC;font-size:34px;color:var(--c);margin-bottom:8px">Kit ${PRODUTOS[s].curto}</p>${kit(s).skills.map((x) => `<p style="font-size:24px;line-height:1.55;white-space:nowrap">${esc(nomeSkill(x.id))}</p>`).join('')}</div>`).join('')}
<div class="nucleo" style="position:static;width:230px;height:230px;margin:44px auto">${faisca(120, '#fff')}</div></div>`);

// banners: o lado esquerdo fica livre para o texto da página
const bannerTela = (cor) => tela(cor, `<div class="a" style="inset:0;background:linear-gradient(90deg,#090D1C 30%,transparent 62%)"></div>
${orbita(1100, 384, 290, 265, kitsEmVolta(), 270, 30)}`).replace('circle at 50% 42%', 'circle at 72% 50%').replace('circle at 50% 45%', 'circle at 72% 50%');

const telas = {};
for (const s of SOLTOS) {
  const p = PRODUTOS[s];
  Object.assign(telas, {
    [`${s}/1-capa`]: capa(s), [`${s}/2-uso`]: s === 'animacao' ? uso(s, p.uso) : comparacao(s), [`${s}/4-conteudo`]: conteudo(s), [`${s}/5-uso-2`]: uso(s, p.uso2),
    [`${s}/6-como-recebe`]: passos(p.cor), [`${s}/7-garantia`]: garantia(p.cor),
  });
  // o exemplo do Vídeo Animado são quadros de um vídeo de verdade do kit: fica o que já existe
  if (s !== 'animacao') telas[`${s}/3-exemplo`] = exemplo(s);
}
Object.assign(telas, {
  'pacote/1-capa': pacoteCapa(), 'pacote/2-uso': pacoteUso(), 'pacote/3-conteudo': pacoteConteudo(),
  'pacote/4-exemplo': exemplo('emprego'), 'pacote/5-como-recebe': passos(COR_PACOTE), 'pacote/6-garantia': garantia(COR_PACOTE),
});

const navegador = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const pagina = await navegador.newPage();
const foto = async (html, w, h, escala = 1) => {
  await pagina.setViewport({ width: w, height: h, deviceScaleFactor: escala });
  await pagina.setContent(html, { waitUntil: 'load' });
  await pagina.evaluate(() => document.fonts.ready);
  return pagina.screenshot({ type: 'webp', quality: 82 });
};
const reduzida = (buf, w, h) => foto(`<style>*{margin:0}img{display:block;width:100vw;height:100vh}</style><img src="data:image/webp;base64,${Buffer.from(buf).toString('base64')}">`, w, h);
const grava = (rel, buf) => fs.writeFileSync(path.join(SAIDA, rel), buf);

const SO = process.env.SO?.split(',');
for (const [nome, html] of Object.entries(telas)) {
  if (SO && !SO.includes(nome)) continue;
  const grande = await foto(html, 1200, 1200);
  grava(`fotos/${nome}.webp`, grande);
  grava(`fotos/${nome}.mini.webp`, await reduzida(grande, 128, 128));
  const [dir, arq] = nome.split('/');
  if (arq === '1-capa') grava(`fotos/${dir}/capa.card.webp`, await reduzida(grande, 600, 600));
  // as duas capas soltas aparecem na home em inglês
  if (nome === 'vendedor/1-capa' || nome === 'pacote/1-capa') grava(`${dir}-capa.webp`, await reduzida(grande, 800, 800));
}
if (!SO) for (const [n, cor] of [['a', COR_PACOTE], ['b', '#6C8BFF']]) {
  const b = await foto(bannerTela(cor), 1536, 768);
  grava(`banner/banner-${n}.webp`, b);
  grava(`banner/banner-${n}.800.webp`, await reduzida(b, 800, 400));
}
await navegador.close();
console.log(SO ? SO.join(', ') : `${Object.keys(telas).length} imagens e 2 banners`);
