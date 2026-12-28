// Imagens da loja dos kits (#2299): desenhadas em HTML e fotografadas num Chrome, sem foto de gente.
// Mostram o que o kit entrega: recibo de custo, mensagem, currículo, parecer, quadro de vídeo e página do PDF.
// Cor chapada do kit, sem brilho, degradê, estrela de IA nem janela falsa. Texto e preço saem do catálogo.
// uso: PUPPETEER=<pasta com puppeteer-core> PAGINAS=<pasta> QUADROS=<pasta> node ferramentas/imagens-skills.mjs
// SO=pacote/3-conteudo,animacao/5-uso-2 refaz só essas imagens, sem mexer nas outras; banner-a e banner-b também valem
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

const reais = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const kitDe = (id) => catalogo.find((k) => k.id === id);
const COMBO = kitDe('combo');
const centavos = (k) => (k.preco > 1000 ? k.preco / 100 : k.preco);
const imagem = (arq, tipo) => `data:image/${tipo};base64,${fs.readFileSync(arq).toString('base64')}`;
// PAGINAS: páginas dos PDFs à venda em <slug>-pagina.png; QUADROS: quadros do vídeo de demonstração, 1.jpg a 4.jpg (4 é a cena da noite; o 3 sai aos 15,8 s, sem confete em cima do texto)
const pagina1 = (slug) => imagem(path.join(process.env.PAGINAS, `${slug}-pagina.png`), 'png');
const quadro = (n) => imagem(path.join(process.env.QUADROS, `${n}.jpg`), 'jpeg');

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

// Cada peça é o resultado de um pedido de exemplo do próprio kit (content/skills/exemplos.json ou o exemplo da skill).
const recibo = (x, y, w, giro) => `<div class="papel recibo" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${giro}deg);padding:34px 46px 40px;font-size:34px">
<p class="bc" style="font-size:52px;margin-bottom:18px">Luminária a R$ 99,90</p>
${[['Produto', '38,00'], ['Comissão e imposto (18%)', '17,98'], ['Custo fixo da venda', '6,50'], ['Frete para receber', '3,00'], ['Embalagem', '2,50']].map(([n, v]) => `<div class="lin"><span>${n}</span><span>${v}</span></div>`).join('')}
<div class="lin" style="border-top:4px solid #1b1b1b;margin-top:10px;padding-top:12px;align-items:baseline"><b style="font-size:40px">Sobra para você</b><span class="bc" style="font-size:78px;color:#1f3fd6;white-space:nowrap">R$ 31,92</span></div></div>`;

const BRANCO = '#ffffff', TINTA = '#1b1b1b';
const conversa = (x, y, w) => `<div class="a conversa" style="left:${x}px;top:${y}px;width:${w}px">
<div class="bolha" style="background:#d9f5cf;border-bottom-right-radius:4px">Oi, Carla, tudo bem? O pagamento de R$ 480,00 da pintura do portão venceu dia 10/11 e ainda não apareceu aqui. Que dia fica bom para você acertar?<br>O Pix é o e-mail contato@exemplo.com.</div>
<div class="bolha" style="background:#d9f5cf;border-bottom-right-radius:4px;margin-top:16px">Se já pagou, me manda o comprovante, por favor, que eu dou baixa.</div></div>`;

const curriculo = (x, y, w, giro) => `<div class="papel" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${giro}deg);padding:54px 56px 60px;font-size:30px">
<p class="bc" style="font-size:76px">Marina Alves</p><p style="margin-top:12px">Sorocaba, (15) 90000-0000, marina@exemplo.com</p>
<p class="bc" style="font-size:40px;margin-top:34px;padding-bottom:8px;border-bottom:4px solid #d8432b">Experiência</p>
<p style="margin-top:18px"><b>Balconista, Padaria Trigo Bom</b><br>março de 2022 a abril de 2024</p>
<ul style="margin:14px 0 0 30px;line-height:1.45"><li>Atendi cerca de 80 pessoas por dia no caixa.</li><li>Fechei o caixa no fim do turno.</li><li>Contei o estoque de bebidas toda segunda-feira.</li><li>Ensinei o trabalho a 2 pessoas novatas.</li></ul>
<p class="bc" style="font-size:40px;margin-top:80px;padding-bottom:8px;border-bottom:4px solid #d8432b">Formação</p><p style="margin-top:18px">Ensino médio completo, 2021</p></div>`;

const parecer = (x, y, w, giro) => `<div class="papel" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${giro}deg);padding:46px 50px 60px 112px;font-size:36px;background:linear-gradient(90deg,transparent 78px,#e58b7d 78px 81px,transparent 81px),repeating-linear-gradient(#fff 0 58px,#b9cbe6 58px 60px)">
<p style="line-height:60px"><span class="risco">É preguiçoso.</span></p>
<p style="line-height:60px">No período, [ALUNO] entregou 2 das 6 tarefas propostas.</p>
<p style="line-height:60px">Participou bem dos trabalhos em grupo. No projeto da horta, organizou a tabela de regas.</p>
<p style="line-height:60px">Em casa, a família pode olhar a agenda com [ALUNO] toda noite.</p></div>`;

const quadros = (y, h) => [1, 2, 3].map((n, i) => `<img class="a" style="left:${70 + i * 362}px;top:${y}px;width:336px;height:${h}px;object-fit:cover;object-position:center 70%" src="${quadro(n)}">`).join('');

const cartaoConta = (y) => `<div class="papel" style="left:70px;right:70px;top:${y}px;padding:46px 50px;font-size:36px"><p class="bc" style="font-size:92px;color:#1f3fd6">Compre já: 101 canecas</p>
<div style="margin-top:22px">${[['Venda por dia', '3'], ['Estoque de hoje', '40, dura uns 13 dias'], ['O fornecedor demora', '12 dias'], ['Peça de novo quando chegar a', '51'], ['Custo da compra', 'R$ 1.414,00']].map(([n, v]) => `<div class="lin" style="border-top:2px solid #ddd"><span>${n}</span><b>${v}</b></div>`).join('')}</div></div>`;
const orcamento = (y) => `<div class="a bolha" style="left:70px;right:70px;top:${y}px;background:#d9f5cf;font-size:33px;border-bottom-right-radius:4px">Oi, Dona Marta! Segue o orçamento da pintura dos 2 quartos.<br><br><b>Está incluído:</b> proteção do piso e dos móveis, pintura das paredes e limpeza no fim.<br><b>Não está incluído:</b> a tinta, que fica por sua conta.<br><br>Valor: <b>R$ 1.800,00</b>, sendo R$ 900,00 para reservar a data e R$ 900,00 na entrega.<br>Prazo: <b>4 dias de trabalho</b>.<br><br>Prefere que eu comece na terça ou na quinta?</div>
<p class="a" style="left:70px;right:70px;top:${y + 560}px;font-size:36px;line-height:1.32"><b>E avisa você:</b> confirme antes de enviar se a proteção do piso e a limpeza entram mesmo.</p>`;
const entrevista = (y) => `<div class="papel" style="left:70px;right:70px;top:${y}px;padding:44px 50px;font-size:35px">${[['Clareza', '3', '4'], ['Exemplo concreto', '2', '5'], ['Ligação com a vaga', '5', '5']].map(([n, v, w], i) => `${i ? '' : '<div class="lin" style="font-size:28px;color:#555"><span>Nota de 1 a 5</span><span style="display:flex"><span style="width:180px;text-align:center">1ª resposta</span><span style="width:180px;text-align:center">2ª resposta</span></span></div>'}<div class="lin" style="border-top:2px solid #ddd;align-items:center"><span>${n}</span><span class="bc" style="display:flex;font-size:70px"><span style="width:180px;text-align:center;color:#777">${v}</span><span style="width:180px;text-align:center;color:#d8432b">${w}</span></span></div>`).join('')}<p style="border-top:2px solid #ddd;padding-top:24px"><b>O que mudar:</b> falta dizer como você resolveu.</p></div>`;
const prova = (y) => `<div class="papel" style="left:70px;right:70px;top:${y}px;padding:44px 50px;font-size:34px"><p><b>2)</b> Um tênis custa R$ 120,00 e está com 25% de desconto. O preço final é:</p>
<div style="margin:18px 0 0 40px;line-height:1.6">a) R$ 95,00<br><span style="outline:5px solid #d8432b;outline-offset:4px;border-radius:30px;padding:0 10px;margin-left:-10px">b) R$ 90,00</span><br>c) R$ 30,00<br>d) R$ 150,00</div>
<p style="margin-top:28px;padding-top:24px;border-top:2px solid #ddd"><b>Gabarito:</b> 25% de 120 = 30, e 120 - 30 = 90. Quem marcou a tirou 25 reais, não 25%. Quem marcou c parou no valor do desconto.</p></div>`;
// o mesmo personagem recortado de três cenas: x, y e largura no quadro de 720 x 1280, sempre com a cabeça inteira
const estilo = (y) => [[1, 45, 420, 345], [4, 45, 420, 360], [3, 35, 470, 325]].map(([n, cx, cy, cw], i) => `<div class="a" style="left:${70 + i * 362}px;top:${y}px;width:336px;height:680px;overflow:hidden"><img class="a" style="width:${720 * 336 / cw}px;left:${-cx * 336 / cw}px;top:${-cy * 336 / cw}px" src="${quadro(n)}"></div>`).join('');

const PRODUTOS = {
  vendedor: { id: 'vendedor', nome: ['Kit', 'Vendedor Online'], frase: 'Anunciar, responder e saber quanto sobra', tinta: BRANCO, capa: () => recibo(330, 545, 800, -3), uso2: 'Quando repor e quanto comprar', pedido2: 'Vendi 60 canecas em 30 dias mas fiquei 10 dias sem. Tenho 40. Fornecedor demora 12 dias. Custa 14.', peca2: cartaoConta },
  atendimento: { id: 'whatsapp', nome: ['Kit Atendimento', 'que Vende'], frase: 'Orçar, cobrar e trazer o cliente de volta', tinta: BRANCO, capa: () => conversa(190, 540, 940), uso2: 'Anotação solta vira orçamento', pedido2: 'Dona Marta, pintar 2 quartos, 4 dias, 1800, ela compra a tinta. Metade antes. Posso começar terça ou quinta.', peca2: orcamento },
  emprego: { id: 'emprego', nome: ['Kit', 'Emprego Novo'], frase: 'Currículo, recrutador e entrevista', tinta: BRANCO, capa: () => curriculo(310, 550, 830, 3), uso2: 'Treine a entrevista antes do dia', pedido2: 'Uma vez a moça queria trocar o sapato e não tinha nota, eu resolvi e ela ficou feliz.', peca2: entrevista },
  professor: { id: 'professor', nome: ['Kit', 'Professor'], frase: 'Aula, prova, adaptação e parecer', tinta: TINTA, capa: () => parecer(270, 560, 870, -2), uso2: 'Prova com gabarito comentado', pedido2: '6º ano, porcentagem, 3 questões, vale 5 pontos, 25 minutos.', peca2: prova },
  animacao: { id: 'animacao', nome: ['Kit', 'Vídeo Animado'], frase: 'Roteiro, desenho e legenda', tinta: BRANCO, capa: () => quadros(590, 610), uso2: 'O mesmo personagem em todas as cenas', nota: 'O gerador de imagem não está incluído.' },
};
const SOLTOS = Object.keys(PRODUTOS);
const kit = (slug) => kitDe(PRODUTOS[slug].id);
const pinta = (s, corpo, claro) => tela(kit(s).cor, PRODUTOS[s].tinta, corpo, claro);
const topo = (h, t = 100) => `<h2 class="a" style="left:70px;right:70px;top:64px;font-size:${t}px">${esc(h)}</h2>`;

const capa = (s) => { const p = PRODUTOS[s]; return pinta(s, `<h1 class="a" style="left:66px;top:56px;font-size:${s === 'atendimento' ? 172 : 180}px;white-space:nowrap">${p.nome.join('<br>')}</h1><p class="a" style="left:70px;top:${s === 'atendimento' ? 408 : 424}px;font-size:46px;font-weight:600">${p.frase}</p>${p.capa()}`); };

const pedido = (texto, y, t = 38) => `<p class="a" style="left:70px;right:70px;top:${y}px;font-size:${t}px;line-height:1.32"><b>Você escreve:</b> ${esc(texto)}</p>`;
// segundo uso: pedido de verdade e o que volta
const uso2 = (s) => { const p = PRODUTOS[s]; return pinta(s, `${topo(p.uso2)}${p.peca2 ? pedido(p.pedido2, 290) + p.peca2(480) : `<p class="a" style="left:70px;right:70px;top:300px;font-size:36px">Três cenas de um vídeo feito com o kit. ${esc(p.nota)}</p>${estilo(430)}`}`); };

// uma página do PDF como ela é
const pagina = (s) => pinta(s, `${topo('Uma página do PDF')}<div class="a" style="left:120px;top:230px;width:960px;height:970px;overflow:hidden;background:#fff"><img style="width:960px;display:block" src="${pagina1(s)}"></div>`);

const exemplo = (s) => {
  const x = kit(s).exemplo;
  const f = x.de.length + x.para.join('').length > 220 ? 45 : 52;
  return pinta(s, `${topo('Você pede do seu jeito', 100)}
<div class="a" style="left:70px;right:70px;top:230px"><div class="bolha" style="margin-left:150px;background:${kit(s).cor};color:${PRODUTOS[s].tinta};font-size:${f}px">${esc(x.de)}</div>
<div class="bolha" style="margin-top:34px;margin-right:60px;background:#ecece8;font-size:${f + 1}px">${x.para.map((t, i) => `<p style="${i ? 'margin-top:18px' : ''}">${t}</p>`).join('')}</div></div>
<p class="a" style="left:70px;right:70px;bottom:50px;font-size:28px;color:#555">Exemplo ilustrativo. A resposta da IA varia: confira antes de usar.</p>`, true);
};

// o exemplo do Vídeo Animado são três quadros inteiros de um vídeo de verdade do kit; o canto de baixo à direita fica livre para o contador da galeria
const exemploVideo = () => pinta('animacao', `${topo('Animação que abre e grava no navegador')}
${[[1, 'Você escreve o diálogo'], [4, 'Muda personagem e cenário'], [3, 'Grava com som']].map(([n, t], i) => `<img class="a" style="left:${70 + i * 362}px;top:292px;width:336px;height:598px" src="${quadro(n)}"><p class="a bc" style="left:${70 + i * 362}px;top:912px;width:336px;font-size:44px;line-height:1.05">${t}</p>`).join('')}
<p class="a" style="left:70px;right:240px;top:1032px;font-size:34px;line-height:1.32">Quadros de um vídeo feito com o kit. A fala aparece na legenda; o som é de vozinha de desenho, música e efeitos.</p>`);

const conteudo = (s) => pinta(s, `${topo('As 6 skills do kit')}
<div class="a" style="left:70px;right:70px;top:210px">${kit(s).skills.map((x) => `<div style="height:155px;padding-top:22px;border-top:4px solid ${kit(s).cor}"><p class="bc" style="font-size:50px;line-height:1.05">${esc(x.titulo)}</p><p style="margin-top:10px;font-size:32px;color:#444">“${esc(x.exemplo)}”</p></div>`).join('')}</div>`, true);

const passos = (cor, tinta) => tela(cor, tinta, `${topo('Como você recebe', 120)}
<div class="a" style="left:70px;right:70px;top:290px">${[['Pague no Pix', 'Pagamento único, sem assinatura.'], ['Baixe na página do pedido', 'Um PDF e um ZIP com as skills.'], ['Abra na sua IA', 'Cole ou envie a skill e peça do seu jeito.']].map(([t, d], i) => `<div style="display:flex;gap:50px;height:290px"><span class="bc" style="width:120px;font-size:230px;line-height:.8">${i + 1}</span><div style="padding-top:6px"><p class="bc" style="font-size:84px">${t}</p><p style="margin-top:16px;font-size:42px">${d}</p></div></div>`).join('')}</div>`);

const garantia = (cor, tinta) => tela(cor, tinta, `<p class="a bc" style="left:62px;top:70px;font-size:490px;line-height:.9;white-space:nowrap">7 dias</p>
<p class="a bc" style="left:70px;right:70px;top:620px;font-size:104px">para desistir e receber o valor de volta</p><p class="a" style="left:70px;top:900px;font-size:46px">Não precisa explicar o motivo.</p>`);

// capa de cada PDF, com a cor e o nome que ele tem
const livro = (s, x, y, w, h, giro, t) => `<div class="a" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform:rotate(${giro}deg);background:${kit(s).cor};color:${PRODUTOS[s].tinta};box-shadow:0 0 0 3px #fff;padding:${t * 0.55}px ${t * 0.5}px"><p class="bc" style="font-size:${t}px">${kit(s).nome}</p><p style="margin-top:${t * 0.3}px;font-size:${t * 0.42}px;line-height:1.25">6 skills de IA</p></div>`;
const pacoteCapa = () => tela(ANIL, BRANCO, `<h1 class="a" style="left:66px;top:56px;font-size:190px;white-space:nowrap">Pacote com<br>30 skills</h1><p class="a" style="left:70px;top:442px;font-size:46px;font-weight:600">Os 5 kits num pagamento só</p>
${livro('vendedor', 70, 560, 330, 470, 0, 62)}${livro('atendimento', 435, 560, 330, 470, 0, 62)}${livro('emprego', 800, 560, 330, 470, 0, 62)}${livro('professor', 252, 880, 330, 470, 0, 62)}${livro('animacao', 618, 880, 330, 470, 0, 62)}`);
const pacoteUso = () => {
  const soma = SOLTOS.reduce((n, s) => n + centavos(kit(s)), 0);
  return tela(ANIL, BRANCO, `${topo('Os 5 kits juntos', 120)}
<div class="a" style="left:70px;right:70px;top:240px">${SOLTOS.map((s) => `<div style="display:flex;align-items:center;justify-content:space-between;height:100px;margin-bottom:10px;padding:0 34px;background:${kit(s).cor};color:${PRODUTOS[s].tinta};font-size:44px"><b>${kit(s).nome}</b><span>${reais(centavos(kit(s)))}</span></div>`).join('')}
<div style="display:flex;justify-content:space-between;padding:22px 34px;font-size:44px"><span>Separados</span><span>${reais(soma)}</span></div></div>
<p class="a bc" style="left:62px;top:930px;font-size:230px;line-height:1">${reais(centavos(COMBO))}</p>`);
};
const ACENTOS = { anuncio: 'anúncio', reclamacao: 'reclamação', preco: 'preço', reposicao: 'reposição', salario: 'salário', orcamento: 'orçamento', cobranca: 'cobrança', avaliacao: 'avaliação', negociacao: 'negociação', prejuizo: 'prejuízo', curriculo: 'currículo', correcao: 'correção', revisao: 'revisão', historia: 'história', animacao: 'animação', codigo: 'código', video: 'vídeo', linkedin: 'LinkedIn', x: 'X' };
const nomeSkill = (id) => { const s = id.split('-').map((p) => ACENTOS[p] || p).join(' ').replace('raio X', 'raio-X'); return s[0].toUpperCase() + s.slice(1); };
const pacoteConteudo = () => tela(ANIL, BRANCO, `<h2 class="a" style="left:60px;top:40px;font-size:84px">As 30 skills do pacote</h2>
<div class="a" style="left:60px;right:60px;top:146px;columns:2;column-gap:50px">${SOLTOS.map((s) => `<div style="break-inside:avoid;margin-bottom:14px;border-top:12px solid ${kit(s).cor};padding-top:8px"><p class="bc" style="font-size:44px;margin-bottom:4px">${kit(s).nome}</p>${kit(s).skills.map((x) => `<p style="font-size:37px;line-height:1.17;white-space:nowrap">${esc(nomeSkill(x.id))}</p>`).join('')}</div>`).join('')}</div>`, true);

// banner a: os 5 kits; banner b: o recibo no corte largo do computador; no celular ele tem imagem própria, em 4:3 (banner-b.fone). o lado esquerdo fica livre para o texto da página; mesma cor de fundo do bloco no CSS
const bannerTela = (n) => tela(ANIL, BRANCO, n === 'a'
  ? `${livro('vendedor', 750, 110, 250, 350, 0, 46)}${livro('atendimento', 1010, 110, 250, 350, 0, 46)}${livro('emprego', 1270, 110, 250, 350, 0, 46)}${livro('professor', 880, 430, 250, 350, 0, 46)}${livro('animacao', 1140, 430, 250, 350, 0, 46)}`
  : `<div class="a" style="left:0;top:0;zoom:.6">${recibo(1560, 384, 860, 2)}</div>`);

const bannerFone = () => tela(ANIL, BRANCO, `<div class="a" style="left:0;top:0;zoom:.86">${recibo(35, 78, 860, 2)}</div>`);

const telas = {};
for (const s of SOLTOS) {
  Object.assign(telas, {
    [`${s}/1-capa`]: capa(s), [`${s}/2-uso`]: uso2(s), [`${s}/4-conteudo`]: conteudo(s), [`${s}/5-uso-2`]: pagina(s),
    [`${s}/6-como-recebe`]: passos(kit(s).cor, PRODUTOS[s].tinta), [`${s}/7-garantia`]: garantia(kit(s).cor, PRODUTOS[s].tinta),
  });
  telas[`${s}/3-exemplo`] = s === 'animacao' ? exemploVideo() : exemplo(s);
}
Object.assign(telas, {
  'pacote/1-capa': pacoteCapa(), 'pacote/2-uso': pacoteUso(), 'pacote/3-conteudo': pacoteConteudo(),
  'pacote/4-exemplo': exemplo('emprego'), 'pacote/5-como-recebe': passos(ANIL, BRANCO), 'pacote/6-garantia': garantia(ANIL, BRANCO),
});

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

const SO = process.env.SO ? process.env.SO.split(',') : null;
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
for (const n of ['a', 'b']) {
  if (SO && !SO.includes(`banner-${n}`)) continue;
  const b = await foto(bannerTela(n), 1536, 768);
  grava(`banner/banner-${n}.webp`, b);
  grava(`banner/banner-${n}.800.webp`, await reduzida(b, 800, 400));
  if (n === 'b') grava('banner/banner-b.fone.webp', await foto(bannerFone(), 800, 600));
}
await navegador.close();
console.log(SO ? SO.join(', ') : `${Object.keys(telas).length} imagens e 2 banners`);
