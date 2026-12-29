// Vitrine de skills (#2163): /skills, uma página por kit, condições da compra, formulário e casca da página do pedido.
// Os textos vêm de content/skills/catalogo.json. Os PDFs NÃO entram no git (o repo é público): o build lê de
// SKILLS_PDF_DIR (e os pacotes instaláveis de SKILLS_ZIP_DIR) e grava worker/skills-dados.js (ignorado pelo git), que só o Worker lê.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const SITE = 'https://dcsolutions.app';
// a loja tem endereço próprio (#2299). O aviso do Asaas e os links de pedido antigos continuam no domínio principal.
export const LOJA = 'https://skills.dcsolutions.app';
export const PDF_DIR_PADRAO = '/srv/agentes/shared/orquestracao/dcsolutions/skills-vitrine-9kits/saida';

// imagens e vídeo ficam 30 dias em cache: o endereço muda quando o arquivo muda
const ASSETS_SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src/assets/v4/skills');
const midia = (nome) => `/assets/v4/skills/${nome}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(ASSETS_SKILLS, nome))).digest('hex').slice(0, 8)}`;

// id do catálogo -> endereço, pasta e nome do PDF
const MAPA = {
  vendedor: { slug: 'vendedor', pdf: 'vendedor/Kit-Vendedor-Online.pdf' },
  whatsapp: { slug: 'atendimento', pdf: 'whatsapp/Kit-Atendimento-que-Vende.pdf' },
  emprego: { slug: 'emprego', pdf: 'emprego/Kit-Emprego-Novo.pdf' },
  professor: { slug: 'professor', pdf: 'professor/Kit-Professor.pdf' },
  animacao: { slug: 'animacao', pdf: 'animacao/Kit-Vídeo-Animado.pdf' },
  estilos: { slug: 'estilos', pdf: 'estilos/Kit-Estilos-Visuais.pdf' },
  equipe: { slug: 'equipe', pdf: 'equipe/Kit-Equipe-de-Vídeo.pdf' },
  personagem: { slug: 'personagem', pdf: 'personagem/Kit-Mascote-e-Personagem.pdf' },
  habito: { slug: 'habito', pdf: 'habito/Kit-App-de-Hábito.pdf' },
  combo: { slug: 'pacote', pdf: 'combo/Pacote-5-Kits-30-Skills.pdf' },
  criacao: { slug: 'criacao', pdf: 'criacao/Pacote-Criacao-36-Skills.pdf' },
};

// seções do início, nesta ordem (campo "secao" do catálogo); a que não tem kit à venda não aparece
export const SECOES = [['video', 'Vídeo'], ['personagem', 'Personagem'], ['apps', 'Apps'], ['negocios', 'Negócios'], ['carreira', 'Carreira e educação'], ['pacotes', 'Pacotes']];
export function porSecao(kits) {
  const fora = kits.find((k) => !SECOES.some(([id]) => id === k.secao));
  if (fora) throw new Error('kit sem seção: ' + fora.id);
  return SECOES.map(([id, nome]) => ({ id, nome, kits: kits.filter((k) => k.secao === id) })).filter((s) => s.kits.length);
}

// o nome do download vai no cabeçalho HTTP: só ASCII
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '');

// pacote é o item do catálogo que lista "kits"; o resto é kit avulso
export const ehPacote = (k) => Array.isArray(k.kits);
export const avulsos = (kits) => kits.filter((k) => !ehPacote(k));

// quantidades sempre tiradas do catálogo: kits avulsos e skills somadas
export function totais(kits) {
  const soltos = avulsos(kits);
  return { kits: soltos.length, skills: soltos.reduce((s, k) => s + k.skills.length, 0) };
}

export function lerKits(raiz) {
  const cat = JSON.parse(fs.readFileSync(path.join(raiz, 'content/skills/catalogo.json'), 'utf8'));
  return cat.map((k) => {
    const m = MAPA[k.id];
    if (!m) throw new Error('kit sem endereço: ' + k.id);
    return { ...k, ...m, centavos: Math.round(k.preco * 100), arquivo: semAcento(path.basename(m.pdf)) };
  });
}

// números do card da home, tirados do catálogo
export function fatosCard(kits) {
  const soltos = avulsos(kits);
  const pacotes = kits.filter(ehPacote);
  const combo = kits.find((k) => k.id === 'combo');
  const t = totais(kits);
  const en = (c) => 'R$' + (c / 100).toFixed(2);
  const faixa = (l) => { const p = [...new Set(l.map((k) => k.centavos))]; return (p.length > 1 ? 'from ' : '') + en(Math.min(...p)); };
  const um = faixa(soltos);
  return {
    SK_CONTEUDO: `${t.kits} kits with ${t.skills} skills, sold one by one or in ${pacotes.length} bundles`,
    SK_PRECOS: `${um[0].toUpperCase() + um.slice(1)} per kit · ${faixa(pacotes)} per bundle`,
    SK_ALT: `Cover of the bundle with ${combo.kits.length} kits and ${combo.skills.length} skills, in Portuguese.`,
  };
}

// chave CARTAO_SKILLS: muda junto todos os textos da loja que falam em meio de pagamento (quem liga é o build)
let comCartao = false;
export const definirCartao = (v) => { comCartao = !!v; };
const pixOuCartao = () => (comCartao ? 'Pix ou cartão' : 'Pix');

export function gravarDados(raiz, kits, compraLigada, emailLigado) {
  const dir = process.env.SKILLS_PDF_DIR || PDF_DIR_PADRAO;
  const dirZip = process.env.SKILLS_ZIP_DIR || path.join(dir, '..', 'instalaveis');
  const ler = (destino, slug, f) => {
    if (fs.existsSync(f)) destino[slug] = fs.readFileSync(f).toString('base64');
    else if (compraLigada || process.env.SKILLS_EXIGE_PDF === '1') throw new Error('arquivo do kit não encontrado: ' + f);
    else console.warn('aviso: sem o arquivo de ' + slug + ' (' + f + ')');
  };
  const pdfs = {};
  const zips = {};
  for (const k of kits) {
    ler(pdfs, k.slug, path.join(dir, k.pdf));
    ler(zips, k.slug, path.join(dirZip, k.id + '.zip'));
  }
  const dados = Object.fromEntries(kits.map((k) => [k.slug, { nome: k.nome, centavos: k.centavos, arquivo: k.arquivo, pacote: k.arquivo.replace(/(-skills)?\.pdf$/i, '-skills.zip'), skills: k.skills.length }]));
  fs.mkdirSync(path.join(raiz, 'worker'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'worker', 'skills-dados.js'),
    '// gerado por ferramentas/build.mjs: não vai para o git\nexport const KITS = ' + JSON.stringify(dados) + ';\nexport const PDFS = ' + JSON.stringify(pdfs) + ';\nexport const ZIPS = ' + JSON.stringify(zips) + ';\n// chaves com que as páginas foram montadas\nexport const BUILD = ' + JSON.stringify({ compra: !!compraLigada, email: !!emailLigado, cartao: comCartao }) + ';\n');
  return Object.keys(pdfs).length;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// título: o número não se separa da palavra seguinte ("5 kits")
const titulo = (s) => esc(s).replace(/(\d+) /g, '$1&nbsp;');
export const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
const preco = (c) => reais(c).replace(' ', '&nbsp;');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const conteudoJson = (nome) => JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/skills', nome), 'utf8'));
// galeria: a lista manda; arquivo que falta derruba o build (midia() lê o arquivo)
const galeria = (k) => {
  const l = conteudoJson('galeria.json')[k.slug];
  if (!l?.length) throw new Error('kit sem imagens: ' + k.slug);
  return l.map((f) => ({ alt: f.alt, arquivo: `fotos/${k.slug}/${f.arquivo}`, mini: `fotos/${k.slug}/${f.arquivo.replace('.webp', '.mini.webp')}` }));
};
const capa = (k) => galeria(k)[0];
const cardImg = (k, resto = '') => `<img src="${midia(`fotos/${k.slug}/capa.card.webp`)}" width="600" height="600" alt="${esc(capa(k).alt)}"${resto}>`;
// título, descrição e linha de busca de cada página (#2338); '' é o início
const seo = (slug) => {
  const s = conteudoJson('seo.json')[slug];
  if (!s) throw new Error('página sem título e descrição: ' + slug);
  return comCartao ? { ...s, descricao: s.descricao.replace('pagamento único por Pix', 'pagamento único, por Pix ou cartão') } : s;
};
const banner = (n, classe, resto = '') => `<img class="${classe}" src="${midia(`banner/banner-${n}.webp`)}" srcset="${midia(`banner/banner-${n}.800.webp`)} 800w, ${midia(`banner/banner-${n}.webp`)} 1536w" sizes="(max-width: 760px) 140vw, 1200px" width="1536" height="768" alt=""${resto}>`;
const endereco = (k) => `${LOJA}/${k.slug}`;
// "Pacote 5 kits, 30 skills" -> "Pacote 5 kits"
const curto = (p) => p.nome.split(',')[0];

// conta de um pacote, sempre do catálogo
export function economia(kits, combo) {
  const soltos = combo.kits.map((id) => {
    const k = kits.find((x) => x.id === id);
    if (!k) throw new Error('pacote com kit que não existe: ' + id);
    return k;
  });
  const soma = soltos.reduce((s, k) => s + k.centavos, 0);
  return { combo, soltos, n: soltos.length, soma, valor: soma - combo.centavos, pct: Math.floor(((soma - combo.centavos) / soma) * 100), porKit: Math.round(combo.centavos / soltos.length) };
}
const pacotesDe = (kits, k) => kits.filter((p) => ehPacote(p) && p.kits.includes(k.id)).map((p) => economia(kits, p));

// imagem da faixa: os 2 pacotes (d), o recibo do Kit Vendedor (b, pacote que tem esse kit) ou os kits do Pacote Criação (c).
// No celular cada uma tem versão própria em 4:3.
const fotoLeve = (lista) => {
  const n = lista.length > 1 ? 'd' : lista[0].combo.kits.includes('vendedor') ? 'b' : 'c';
  return `<picture><source media="(max-width: 760px)" srcset="${midia(`banner/banner-${n}.fone.webp`)}" width="800" height="600">${banner(n, 'lj-leve-foto', ' loading="lazy" decoding="async"')}</picture>`;
};
// faixa no fim da página de cada kit: os pacotes que têm aquele kit
const faixaPacote = (lista) => `<section class="lj-leve">${fotoLeve(lista)}<div>${lista.map((e) => `<h2>Leve o ${esc(curto(e.combo))}</h2><p>${e.n} kits e ${e.combo.skills.length} skills por ${preco(e.combo.centavos)}: ${preco(e.valor)} a menos que um por um.</p><a class="btn btn-linha" href="/${e.combo.slug}">Ver o ${esc(curto(e.combo))}</a>`).join('')}</div></section>`;

function cabeca({ titulo, descricao, url, imagem, noindex, jsonld = [] }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Kits de skills · DC Solutions">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${imagem || SITE + '/assets/v4/og-20261113.jpg'}">
<meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="summary_large_image">`}
<meta name="theme-color" content="#1f2d4d">
{{ICONES_V3}}
{{PRELOAD_V3}}
<style>{{CSS}}</style>
${jsonld.map(ld).join('\n')}
</head>`;
}
const pagina = (cab, corpo, script = '') => `${cab}
<body>
<div class="doc-topo">{{TOPO}}</div>
${corpo}
{{RODAPE}}
${script}
</body>
</html>
`;

const migalhas = (itens) => `<nav class="migalhas" aria-label="Você está em"><ol>${itens.map(([nome, href]) => (href ? `<li><a href="${href}">${esc(nome)}</a></li>` : `<li aria-current="page">${esc(nome)}</li>`)).join('')}</ol></nav>`;

const INDISPONIVEL = 'A compra pelo site ainda não está aberta.';

const offer = (k, ligada) => ({
  '@type': 'Offer', price: (k.centavos / 100).toFixed(2), priceCurrency: 'BRL', url: endereco(k),
  availability: 'https://schema.org/' + (ligada ? 'InStock' : 'OutOfStock'),
  seller: { '@id': `${SITE}/#organization` },
  // só o que /condicoes diz: desistência em até 7 dias, com o valor de volta
  hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'BR', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 7, refundType: 'https://schema.org/FullRefund', merchantReturnLink: `${LOJA}/condicoes#garantia` },
});

const ORGANIZACAO = { '@context': 'https://schema.org', '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'DC Solutions', legalName: 'DC SOLUTIONS LTDA', url: `${SITE}/`, logo: `${SITE}/assets/v4/marca/icone-512.png`, email: 'contato@dcsolutions.app' };
const WEBSITE = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${LOJA}/#website`, name: 'Kits de skills · DC Solutions', url: `${LOJA}/`, inLanguage: 'pt-BR', publisher: { '@id': `${SITE}/#organization` } };

// o que a página tem de avisar sobre vídeo: gravação e gerador à parte
const tem = (k, id) => k.id === id || !!k.kits?.includes(id);
const GERADOR = ['animacao', 'estilos', 'personagem'];
const avisos = (k) => [
  tem(k, 'animacao') ? 'Para gravar o vídeo do Kit Vídeo Animado, use Chrome ou Edge no computador.' : '',
  GERADOR.some((id) => tem(k, id)) ? `${tem(k, 'animacao') ? 'O vídeo gravado pelo kit não precisa de gerador. Para outros estilos, o gerador' : 'Gerador'} de imagem ou vídeo não está incluído e pode ser pago.` : '',
].filter(Boolean);

// ícones de traço, sem style inline
const ic = (d) => `<svg class="lj-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const I = {
  pix: ic('M12 3l9 9-9 9-9-9zM8 12h8'),
  baixar: ic('M12 4v11m-5-5 5 5 5-5M5 20h14'),
  escudo: ic('M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM8.5 12l2.5 2.5 4.5-5'),
  uma: ic('M20 6 9 17l-5-5'),
};

// só o que é verdade na compra: nada de avaliação, contagem ou estoque
const beneficios = () => `<ul class="lj-beneficios">${[
  comCartao ? [I.pix, 'Pague por Pix ou cartão', 'Cartão de crédito à vista'] : [I.pix, 'Pague por Pix', 'O código aparece na hora'],
  [I.baixar, 'Baixe na própria página', comCartao ? 'Assim que o pagamento é confirmado' : 'Assim que o Pix é confirmado'],
  [I.escudo, 'Compra garantida por 7 dias', 'Desistiu, o valor volta'],
  [I.uma, 'Pagamento único', 'Sem mensalidade'],
].map(([i, a, b]) => `<li>${i}<span><b>${a}</b><small>${b}</small></span></li>`).join('')}</ul>`;

const garantia = () => `<div class="lj-garantia">${I.escudo}<div><b>Compra garantida: 7 dias</b><p>Desistiu em até 7 dias corridos? Devolvemos o valor, sem precisar explicar o motivo. <a href="${LOJA}/condicoes">Como pedir</a></p></div></div>`;

const PERGUNTAS = [
  ['O que é uma skill?', 'Um texto de instruções que ensina a IA a fazer uma tarefa sempre do mesmo jeito.'],
  ['Como recebo o que comprei?', 'Depois que o Pix é confirmado, os botões de download aparecem na página do seu pedido. Guarde o link dela para baixar de novo.'],
  ['Preciso de quê para usar?', 'De uma conta em uma IA de conversa, como ChatGPT, Gemini ou Claude. A conta não está incluída, e os limites de uso são os do seu plano nela. Basta colar o texto da skill na conversa.'],
  ['Funciona em qual IA?', 'Em qualquer IA de conversa: a skill é um texto de instruções. O pacote também traz um .zip por skill, para usar onde a IA aceita esse tipo de arquivo. Os recursos, como gerar arquivos, mudam de uma para outra.'],
  ['Posso usar no meu negócio?', 'Sim. Só não pode revender nem distribuir o arquivo.'],
  ['Para quem não serve?', 'Para quem procura um programa instalável, um curso em vídeo ou resultado garantido. A IA pode errar: confira nomes, valores e prazos antes de usar.'],
];
const duvidas = () => `<section class="lj-sec" id="duvidas"><h2>Dúvidas comuns</h2><div class="lj-duvidas">${PERGUNTAS.map(([p, r]) => `<details><summary>${p}</summary><p>${comCartao ? r.replace('Depois que o Pix é confirmado', 'Depois que o pagamento é confirmado') : r}</p></details>`).join('')}</div><p class="sk-nota">Produto independente, sem vínculo com as empresas de IA citadas.</p></section>`;

const passos = (ligada, nome = 'Como funciona') => `<section class="lj-sec" id="como-funciona"><h2>${nome}</h2>${ligada
  ? '<ol class="lj-passos"><li><b>Escolha o kit</b><span>Informe nome, e-mail e CPF ou CNPJ.</span></li>' + (comCartao ? '<li><b>Pague por Pix ou cartão</b><span>QR Code do Pix ou cartão de crédito à vista, sem sair do site.</span></li>' : '<li><b>Pague por Pix</b><span>QR Code e copia e cola na página do pedido.</span></li>') + '<li><b>Baixe</b><span>O download aparece na mesma página quando o pagamento é confirmado.</span></li></ol>'
  : `<p>${INDISPONIVEL} Você já pode ver o que vem em cada kit e os preços.</p>`}</section>`;

const cartao = (k, ligada, extra = '') => `<li class="lj-card"><a href="/${k.slug}">
${cardImg(k, ' loading="lazy" decoding="async"')}
<span class="lj-card-nome">${titulo(k.nome)}</span>
<span class="lj-card-preco">${preco(k.centavos)}</span>
<span class="lj-card-info">${k.skills.length} skills · PDF e ZIP</span>${extra}
<span class="btn btn-anil">${ligada ? 'Ver e comprar' : 'Ver o que vem'}</span></a></li>`;

// quadro "um por um x pacotes": o total é a soma dos preços de hoje, não um preço antigo
const quadroPacote = (kits) => {
  const es = kits.filter(ehPacote).map((p) => economia(kits, p));
  const soltos = avulsos(kits);
  const qtd = soltos.map((k) => k.skills.length);
  const faixa = Math.min(...qtd) === Math.max(...qtd) ? String(qtd[0]) : `${Math.min(...qtd)} a ${Math.max(...qtd)}`;
  const linha = (rotulo, avulso, f) => `<tr><th scope="row">${rotulo}</th><td>${avulso}</td>${es.map((e) => `<td>${f(e)}</td>`).join('')}</tr>`;
  return `<section class="lj-sec" id="pacote"><h2>Um kit ou um pacote?</h2>
<div class="lj-tabela lj-comparar"><table><thead><tr><th scope="col"><span class="lj-so-leitor">Comparação</span></th><th scope="col">Kit avulso</th>${es.map((e) => `<th scope="col"><a href="/${e.combo.slug}">${esc(curto(e.combo))}</a></th>`).join('')}</tr></thead><tbody>
${linha('O que vem', 'O kit que você escolher', (e) => e.soltos.map((k) => esc(k.nome.replace(/^Kit /, ''))).join(', '))}
${linha('Preço', preco(soltos[0].centavos), (e) => `<b>${preco(e.combo.centavos)}</b>`)}
${linha('Skills', faixa, (e) => `<b>${e.combo.skills.length}</b>`)}
${linha('Preço por kit', preco(soltos[0].centavos), (e) => `<b>${preco(e.porKit)}</b>`)}
${linha('Um por um', 'Sem desconto', (e) => `${preco(e.soma)}. No pacote, <b>${preco(e.valor)} a menos (${e.pct}%)</b>`)}
</tbody></table></div></section>`;
};

// uma seção por assunto, com atalho para cada uma
function secoes(kits, ligada) {
  const lista = porSecao(kits);
  return `<section class="lj-sec" id="kits"><h2>Escolha o seu kit</h2>
<nav class="lj-atalhos" aria-label="Seções da loja"><ul>${lista.map((s) => `<li><a href="#${s.id}">${s.nome}</a></li>`).join('')}</ul></nav>
${lista.map((s) => `<section class="lj-grupo" id="${s.id}" aria-labelledby="t-${s.id}"><h3 id="t-${s.id}">${s.nome}</h3>
<ul class="lj-grade${s.kits.length === 1 ? ' lj-uma' : ''}">${s.kits.map((k) => cartao(k, ligada, ehPacote(k) ? `<span class="lj-economia">${preco(economia(kits, k).valor)} a menos que um por um</span>` : '')).join('')}</ul></section>`).join('\n')}
</section>`;
}

// imagem da skill: a do catálogo ("imagem": "x.webp", com x.card.webp ao lado, na pasta do kit) ou, enquanto não houver, a capa do kit
function fotoSkill(kit, s, compacta) {
  if (!s.imagem) return `<img src="${midia(`fotos/${kit.slug}/capa.card.webp`)}" width="600" height="600" alt="" loading="lazy" decoding="async">`;
  const grande = `fotos/${kit.slug}/${s.imagem}`;
  const card = grande.replace(/\.webp$/, '.card.webp');
  const tamanho = compacta ? '' : ` srcset="${midia(card)} 600w, ${midia(grande)} 1200w" sizes="(max-width: 760px) 92vw, 380px"`;
  return `<img src="${midia(card)}"${tamanho} width="600" height="600" alt="${esc(s.alt || `Exemplo da skill ${s.nome}`)}" loading="lazy" decoding="async">`;
}

// um bloco por skill: imagem, nome, o que entrega e exemplo de pedido. compacta: miniatura ao lado (pacote)
function blocos(kit, nivel, compacta) {
  return `<ul class="lj-skills${compacta ? ' lj-compacta' : ''}">${kit.skills.map((s) => `<li class="lj-skill${s.imagem ? ' lj-com-foto' : ''}">${fotoSkill(kit, s, compacta)}
<div><h${nivel}>${esc(s.nome || s.titulo)}</h${nivel}>${s.nome ? `<p class="lj-entrega">${esc(s.titulo)}</p>` : ''}<p class="lj-pedir"><span>Exemplo de pedido</span>“${esc(s.exemplo)}”</p></div></li>`).join('')}</ul>`;
}

function indice(kits, ligada) {
  const combo = kits.find((k) => k.id === 'combo');
  const pacotes = kits.filter(ehPacote);
  const t = totais(kits);
  const meta = seo('');
  return pagina(cabeca({
    titulo: meta.titulo, descricao: meta.descricao, url: `${LOJA}/`,
    imagem: `${LOJA}/assets/v4/skills/${capa(combo).arquivo}`,
    jsonld: [WEBSITE, ORGANIZACAO, { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: kits.map((k, i) => ({ '@type': 'ListItem', position: i + 1, url: endereco(k), name: k.nome })) }],
  }), `<main id="content" class="sk">
<div class="wrap">
<section class="lj-destaque">
${banner('a', 'lj-destaque-foto', ' fetchpriority="high"')}
<div><h1>Instruções prontas para a sua IA trabalhar do seu jeito</h1>
<p class="lj-busca">${esc(meta.linha)}</p>
<p class="sk-sub">${t.kits} kits e ${t.skills} skills em português, em PDF e ZIP. A partir de ${preco(Math.min(...kits.map((k) => k.centavos)))}, pagando uma vez só.</p>
<p class="lj-botoes"><a class="btn btn-anil" href="#kits">Ver os kits</a><a class="btn btn-linha" href="#pacotes">${pacotes.length} pacotes de ${preco(Math.min(...pacotes.map((p) => p.centavos)))}</a></p></div>
</section>
${beneficios()}
${secoes(kits, ligada)}
${quadroPacote(kits)}
${passos(ligada)}
${garantia()}
<section class="lj-sec lj-estreita" id="guias"><h2>Guias grátis</h2>${listaGuias(GUIAS.guias)}</section>
${duvidas()}
</div>
</main>`);
}

function fotos(k) {
  const l = galeria(k);
  return `<div class="lj-galeria" data-galeria>
${l.length > 1 ? `<ul class="lj-miniaturas">${l.map((f, i) => `<li><button type="button" data-i="${i}" aria-label="Ver imagem ${i + 1} de ${l.length}"${i ? '' : ' aria-current="true"'}><img src="${midia(f.mini)}" width="64" height="64" alt="" loading="lazy" decoding="async"></button></li>`).join('')}</ul>` : ''}
<div class="lj-palco"><ul class="lj-slides" tabindex="0" aria-label="Imagens do ${esc(k.nome)}">${l.map((f, i) => `<li><img src="${midia(f.arquivo)}" width="1200" height="1200" alt="${esc(f.alt)}"${i ? ' loading="lazy"' : ''} decoding="async"></li>`).join('')}</ul>
${l.length > 1 ? `<span class="lj-contador" aria-hidden="true">1/${l.length}</span>` : ''}</div>
</div>`;
}

// exemplo inteiro (conteúdo nosso, já em HTML, sem style nem script). Sem resposta inteira, mostra o trecho do catálogo.
function exemploInteiro(k, kits) {
  const pacote = ehPacote(k);
  const todos = conteudoJson('exemplos.json');
  const id = pacote ? k.kits.find((x) => todos[x]) : k.id;
  const inteiro = todos[id];
  const x = inteiro || { de: [k.exemplo?.de], para_html: k.exemplo?.para.map((t) => `<p>${t}</p>`).join('') };
  if (!x.de[0] || !x.para_html) throw new Error('kit sem exemplo: ' + k.id);
  if (/<script|style=| on[a-z]+=/i.test(x.para_html)) throw new Error('exemplo com código: ' + k.id);
  const de = kits.find((y) => y.id === id);
  return `<section class="lj-sec lj-estreita" id="exemplo"><h2>${inteiro ? 'Um exemplo inteiro' : 'Um exemplo'}</h2>
<p class="sk-menor">Pessoas e empresas fictícias. ${inteiro ? `Resposta completa, sem cortes, feita com uma skill ${pacote ? `do ${esc(de.nome)}` : 'deste kit'}. O texto muda um pouco a cada pedido.` : 'Exemplo ilustrativo, só com trechos da resposta. A resposta da IA varia: confira antes de usar.'}</p>
<div class="sk-exemplo"><div><p class="sk-rotulo">Você escreve</p>${x.de.map((p) => `<p>${esc(p)}</p>`).join('')}</div><div class="sk-resposta"><p class="sk-rotulo">${inteiro ? 'A IA devolve' : 'Trechos do que a IA devolve'}</p>${x.para_html}</div></div></section>`;
}

const demo = () => `<section class="lj-sec lj-estreita" id="demonstracao"><h2>Veja um vídeo feito com o kit</h2>
<figure class="sk-demo"><video controls playsinline preload="metadata" width="720" height="1280" poster="${midia('animacao-demo-poster.webp')}" aria-label="Demonstração: desenho animado curto de uma marmitaria, com legenda."><source src="${midia('animacao-demo.mp4')}" type="video/mp4"></video></figure>
<p class="sk-menor">Demonstração feita com o modelo do kit. Para gravar o seu, use Chrome ou Edge no computador. A gravação não foi testada no celular, no Safari nem no Firefox.</p>
<p>A skill de animação em código escreve um bloco curto. Você cola na página de animação que vem no ZIP, grava a sua voz no celular se quiser e salva o vídeo, em geral em MP4. Sem voz gravada, os personagens fazem uma vozinha de desenho, sem palavras: a fala aparece na legenda. Para os outros estilos, você usa um gerador de imagem ou vídeo à parte, que não está incluído.</p></section>`;

function paginaKit(k, kits, ligada) {
  const pacote = ehPacote(k);
  const e = pacote ? economia(kits, k) : null;
  const pacotes = pacote ? [] : pacotesDe(kits, k);
  const paginas = conteudoJson('fichas.json')[k.id].paginas;
  const n = k.skills.length;
  const meta = seo(k.slug);
  const skills = pacote
    ? `<nav class="lj-atalhos" aria-label="Kits do pacote"><ul>${e.soltos.map((x) => `<li><a href="#kit-${x.slug}">${esc(x.nome.replace(/^Kit /, ''))}</a></li>`).join('')}</ul></nav>
${e.soltos.map((x) => `<div class="lj-grupo" id="kit-${x.slug}"><h3>${esc(x.nome)} <small>${x.skills.length} skills · <a href="/${x.slug}">ver o kit</a></small></h3>${blocos(x, 4, true)}</div>`).join('\n')}`
    : blocos(k, 3, k.skills.length > 6); // acima de 6, miniaturas
  const botao = ligada
    ? `<a class="btn btn-anil lj-comprar" id="comprar" href="/comprar/${k.slug}">Comprar agora</a><p class="sk-menor lj-pix">${pixOuCartao()} · download na página do pedido</p>`
    : `<p class="sk-aviso">${INDISPONIVEL}</p>`;
  const oferta = pacote
    ? `<p class="lj-economia">Um por um, os ${e.n} kits somam ${preco(e.soma)}. No pacote você paga ${preco(e.valor)} a menos (${e.pct}%), ${preco(e.porKit)} por kit.</p>`
    : pacotes.map((p) => `<p class="lj-mais"><a href="/${p.combo.slug}">Por mais ${preco(p.combo.centavos - k.centavos)}, leve o ${esc(curto(p.combo))}</a></p>`).join('');
  const linhas = [
    ['Formato', 'PDF, mais ZIP com as skills'],
    ['Páginas do PDF', String(paginas)],
    ['Idioma', 'Português'],
    ['Skills', String(n)],
    ['Para que serve', esc(k.resumo)],
    ['Precisa de quê', 'Conta em uma IA de conversa, como ChatGPT, Gemini ou Claude (não incluída)'],
    ['Entrega', `Download na página do pedido, depois do ${comCartao ? 'pagamento' : 'Pix'} confirmado`],
  ];
  if (tem(k, 'animacao')) linhas.splice(-1, 0, ['Para gravar o vídeo', 'Chrome ou Edge no computador']);
  const outros = pacote ? e.soltos : avulsos(kits).filter((x) => x !== k);
  return pagina(cabeca({
    titulo: meta.titulo, descricao: meta.descricao, url: endereco(k),
    imagem: `${LOJA}/assets/v4/skills/${capa(k).arquivo}`,
    jsonld: [
      { '@context': 'https://schema.org', '@type': 'Product', name: k.nome, description: k.resumo, image: galeria(k).map((f) => `${LOJA}/assets/v4/skills/${f.arquivo}`), sku: 'dcskills-' + k.slug, category: 'Arquivo digital (PDF)', brand: { '@type': 'Brand', name: 'DC Solutions' }, offers: offer(k, ligada) },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Kits de skills', item: LOJA + '/' }, { '@type': 'ListItem', position: 2, name: k.nome, item: endereco(k) }] },
    ],
  }), `<main id="content" class="sk lj-pag-produto">
<div class="wrap">
${migalhas([['Kits de skills', '/'], [k.nome]])}
<div class="lj-produto">
${fotos(k)}
<div class="lj-cabeca"><h1>${titulo(k.nome)}</h1><p class="lj-busca">${esc(meta.linha)}</p><p class="lj-preco">${preco(k.centavos)}<small>pagamento único</small></p>${oferta}</div>
<aside class="lj-caixa" aria-label="Comprar">
${botao}
${garantia()}
<ul class="lj-lista"><li>${I.baixar}PDF e ZIP liberados após a confirmação</li><li>${I.pix}Cobrança pelo Asaas, em nome de DC SOLUTIONS LTDA</li></ul></aside>
<div class="lj-resumo"><p class="sk-sub">${esc(k.resumo)}</p><ul class="lj-lista"><li>${I.uma}${n} skills prontas, em português</li><li>${I.uma}PDF de ${paginas} páginas com guia de uso</li><li>${I.uma}ZIP com as mesmas skills</li></ul>${avisos(k).map((a) => `<p class="sk-menor">${a}</p>`).join('')}</div>
</div>
<section class="lj-sec" id="skills"><h2>As ${n} skills, uma por uma</h2>${skills}</section>
${passos(ligada, 'Como você recebe')}
${garantia()}
${k.id === 'animacao' ? demo() : ''}
${exemploInteiro(k, kits)}
<section class="lj-sec lj-estreita" id="caracteristicas"><h2>Características</h2><div class="lj-tabela lj-ficha"><table><tbody>${linhas.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table></div></section>
${guiasDoKit(k)}
<div class="lj-estreita">${duvidas()}</div>
<section class="lj-sec" id="outros"><h2>${pacote ? 'Prefere um kit só?' : 'Veja também os outros kits'}</h2><ul class="lj-grade">${outros.map((x) => cartao(x, ligada)).join('')}</ul></section>
${pacotes.length ? faixaPacote(pacotes) : ''}
</div>
${ligada ? `<div class="lj-barra" hidden><span><small>${esc(k.nome)}</small><b>${preco(k.centavos)}</b></span><a class="btn btn-anil" href="/comprar/${k.slug}">Comprar</a></div>` : ''}
</main>`, SCRIPT_PRODUTO);
}

// galeria (miniaturas, contador, zoom) e barra de compra do celular
const SCRIPT_PRODUTO = `<script>(function(){var g=document.querySelector('[data-galeria]');if(g){var s=g.querySelector('.lj-slides'),c=g.querySelector('.lj-contador'),bs=[].slice.call(g.querySelectorAll('.lj-miniaturas button'));function marca(){var i=Math.round(s.scrollLeft/s.clientWidth);bs.forEach(function(b,j){if(j===i)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});if(c)c.textContent=(i+1)+'/'+s.children.length}s.addEventListener('scroll',function(){requestAnimationFrame(marca)},{passive:true});bs.forEach(function(b){function ir(){s.scrollTo({left:s.clientWidth*Number(b.getAttribute('data-i'))})}b.addEventListener('click',ir);b.addEventListener('mouseenter',ir)});if(matchMedia('(hover:hover) and (pointer:fine)').matches){[].forEach.call(s.querySelectorAll('img'),function(im){var li=im.parentNode;li.classList.add('lj-zoom');li.addEventListener('mousemove',function(e){var r=li.getBoundingClientRect();im.style.transformOrigin=((e.clientX-r.left)/r.width*100)+'% '+((e.clientY-r.top)/r.height*100)+'%';im.style.transform='scale(2.2)'});li.addEventListener('mouseleave',function(){im.style.transform=''})})}}var a=document.getElementById('comprar'),f=document.querySelector('.lj-barra');if(a&&f&&window.IntersectionObserver){new IntersectionObserver(function(e){var fora=!e[0].isIntersecting&&e[0].boundingClientRect.top<0;f.hidden=!fora;document.body.classList.toggle('lj-com-barra',fora)}).observe(a)}})();</script>`;

function condicoes(kits, ligada, email) {
  return pagina(cabeca({ titulo: 'Compra garantida, reembolso e privacidade · Kits de skills · DC Solutions', descricao: 'Condições da compra dos kits de skills: entrega, reembolso em até 7 dias, licença de uso e privacidade.', url: `${LOJA}/condicoes` }), `<main id="content" class="doc sk-compra">
<div class="wrap">
${migalhas([['Kits de skills', '/'], ['Condições']])}
<h1>Condições da compra</h1>
<p>Quem vende: DC SOLUTIONS LTDA, CNPJ 63.680.570/0001-90. Contato: <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>.</p>
<h2>O que você compra</h2>
<p>Um arquivo digital em PDF com instruções (“skills”) para usar em IAs de conversa, como ChatGPT, Gemini ou Claude, e um pacote .zip com as mesmas skills. Não há envio físico, curso nem assinatura.</p>
<h2>Pagamento e entrega</h2>
<p>${ligada ? (comCartao ? 'Pagamento único, por Pix ou cartão de crédito à vista.' : 'Pagamento único por Pix.') : INDISPONIVEL + ' Quando abrir, o pagamento é único, por Pix.'} O download é liberado na página do pedido depois que o pagamento é confirmado.${email ? ' Depois do pagamento, enviamos por e-mail o recibo e o link do pedido.' : ''} Se perder o link, escreva para nós com o nome e o e-mail usados na compra.</p>
<h2 id="garantia">Compra garantida: reembolso em até 7 dias</h2>
<p>Você pode desistir da compra em até 7 dias corridos e receber o valor de volta, sem precisar explicar o motivo (artigo 49 do Código de Defesa do Consumidor). Escreva para <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a> com o link do pedido, ou com o nome e o e-mail usados na compra. Não envie o CPF nem o CNPJ por e-mail. Depois do reembolso, o download daquele pedido é desativado.</p>
<h2>Uso do arquivo</h2>
<p>Você pode usar as skills para você e no seu próprio negócio. Não pode revender nem distribuir o arquivo. Produto independente, sem vínculo com as empresas de IA citadas.</p>
<h2 id="privacidade">Privacidade na compra</h2>
<p>Pedimos nome (ou razão social), e-mail e CPF ou CNPJ. Eles são enviados ao Asaas, instituição de pagamento, para emitir a cobrança${comCartao ? '' : ' Pix'} em seu nome e identificar o pagamento. ${email ? 'O e-mail também é usado para enviar o recibo e o link do pedido, pelo Resend, nosso serviço de envio.' : 'O e-mail também serve para localizar a sua compra e responder a você sobre ela.'} O CPF ou CNPJ não é guardado neste site, não aparece no endereço das páginas e não vai para ferramentas de estatística. Para não gerar duas cobranças iguais, guardamos por até 1 dia um código cifrado que não permite ler o e-mail nem o CPF ou CNPJ. O Asaas e a DC Solutions (na conta do Asaas) guardam os dados da cobrança pelo tempo que as obrigações fiscais e legais exigem. A base legal é a execução do contrato de compra (artigo 7º, inciso V, da LGPD).</p>${comCartao ? `
<p>Para pagar com cartão, pedimos também o número, a validade, o código de segurança e o nome do titular, além do CEP, do número do endereço e do telefone dele. Esses dados passam pelo nosso servidor apenas para chegar ao Asaas, junto com o endereço IP de quem compra, e não são guardados nem registrados por nós. Para limitar tentativas repetidas, guardamos por até 1 hora um código cifrado do endereço IP.</p>` : ''}
<p>As páginas da loja (início, kits, pacotes e esta) usam Microsoft Clarity, Google Analytics e Google Ads, que gravam cookies, para medir como as páginas e os anúncios funcionam. As páginas de compra e de pedido não usam cookies de estatística nem de anúncio. O site é servido pela Cloudflare, que trata o endereço IP e dados técnicos de cada acesso para entregar as páginas e evitar abuso.</p>
<p>Para pedir acesso, correção ou exclusão dos seus dados, escreva para <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>. A <a href="${SITE}/privacy">política de privacidade do site</a> está em inglês.</p>
</div>
</main>`);
}

// o envio identifica esta tela (clique duplo ou volta): fica só na memória, nada vai para o armazenamento do navegador.
// Os campos do cartão não têm name e são apagados ao sair da página; o código de segurança, também após qualquer erro.
const SCRIPT_COMPRA = `<script>(function(){var f=document.getElementById('compra'),b=f.querySelector('button'),m=document.getElementById('erro'),cx=document.getElementById('dados-cartao'),ver=document.getElementById('ver-pedido');var envio=window.crypto&&crypto.randomUUID?crypto.randomUUID():'e'+Date.now()+Math.random().toString(36).slice(2,12);function v(id){var e=document.getElementById(id);return e?e.value:''}function cartao(){var r=f.querySelector('input[name=meio]:checked');return!!r&&r.value==='cartao'}function rotulo(){return b.getAttribute(cartao()?'data-c':'data-t')}function ajustar(){if(cx){cx.hidden=cx.disabled=!cartao()}b.textContent=rotulo()}function limpar(){if(cx)[].forEach.call(cx.querySelectorAll('input'),function(i){i.value=''})}function erro(t,c,p){m.textContent=t;m.hidden=false;b.disabled=false;b.textContent=rotulo();var i=c&&f.elements[c];if(i){i.parentNode.insertBefore(m,i.nextSibling);i.setAttribute('aria-invalid','true');i.focus()}else{f.insertBefore(m,b)}if(ver){ver.hidden=!p;if(p)ver.firstChild.setAttribute('href',p)}}f.addEventListener('input',function(ev){ev.target.removeAttribute('aria-invalid');m.hidden=true});f.addEventListener('change',function(ev){if(ev.target.name==='meio'){m.hidden=true;ajustar()}});f.addEventListener('submit',function(ev){ev.preventDefault();m.hidden=true;if(ver)ver.hidden=true;b.disabled=true;var c=cartao(),d={kit:f.getAttribute('data-kit'),nome:f.nome.value,email:f.email.value,cpf:f.cpf.value};if(cx){d.meio=c?'cartao':'pix';d.envio=envio}if(c){d.cartao={titular:v('cartao-titular'),numero:v('cartao-numero'),validade:v('cartao-validade'),cvv:v('cartao-cvv')};d.cep=v('cep');d.numeroEndereco=v('numero-endereco');d.telefone=v('telefone')}b.textContent=c?'Processando o pagamento…':'Gerando o Pix…';fetch('/api/skills/pedido',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}).then(function(r){return r.json()}).then(function(j){if(j.url){limpar();location.assign(j.url);return}var s=document.getElementById('cartao-cvv');if(s)s.value='';erro(j.erro||'Não deu certo. Tente de novo em instantes.',j.campo,j.pedido)}).catch(function(){erro(c?'Sem conexão. Antes de pagar de novo, confira o seu e-mail e aguarde alguns minutos.':'Sem conexão. Confira a internet e tente de novo.')})});window.addEventListener('pagehide',limpar);window.addEventListener('pageshow',function(e){if(e.persisted){b.disabled=false;ajustar()}});ajustar()})();</script>`;

const campo = (id, rotulo, resto) => `<label for="${id}">${rotulo}</label>\n<input id="${id}" type="text" required ${resto}>`;
const meiosDePagamento = () => `<fieldset class="sk-meios"><legend>Como você quer pagar?</legend>
<label class="sk-meio"><input type="radio" name="meio" value="pix" checked> Pix</label>
<label class="sk-meio"><input type="radio" name="meio" value="cartao"> Cartão de crédito à vista</label>
</fieldset>
<fieldset id="dados-cartao" class="sk-cartao" hidden disabled><legend>Dados do cartão</legend>
${campo('cartao-numero', 'Número do cartão', 'inputmode="numeric" autocomplete="cc-number" maxlength="23"')}
<div class="sk-par"><div>${campo('cartao-validade', 'Validade (mês/ano)', 'inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" maxlength="7"')}</div>
<div>${campo('cartao-cvv', 'Código (CVV)', 'inputmode="numeric" autocomplete="cc-csc" maxlength="4"')}</div></div>
${campo('cartao-titular', 'Nome impresso no cartão', 'autocomplete="cc-name" maxlength="100"')}
<p class="sk-menor">O banco pede os dados do titular: use o CPF ou CNPJ e o endereço de quem é dono do cartão.</p>
<div class="sk-par"><div>${campo('cep', 'CEP do titular', 'inputmode="numeric" autocomplete="postal-code" maxlength="9"')}</div>
<div>${campo('numero-endereco', 'Número do endereço', 'autocomplete="off" maxlength="10"')}</div></div>
${campo('telefone', 'Telefone com DDD', 'inputmode="tel" autocomplete="tel-national" maxlength="16"')}
<p class="sk-menor">Os dados do cartão vão para o Asaas, instituição de pagamento. Não guardamos.</p>
</fieldset>
`;

function comprar(k) {
  return pagina(cabeca({ titulo: `Comprar ${k.nome} · DC Solutions`, descricao: `Compra do ${k.nome} por ${pixOuCartao()}.`, noindex: true }), `<main id="content" class="doc sk-compra lj-checkout">
<div class="wrap">
${migalhas([['Kits de skills', '/'], [k.nome, `/${k.slug}`], ['Compra']])}
<h1>Finalizar compra</h1>
<div class="lj-duas">
<aside class="lj-pedido" aria-label="Resumo do pedido">${cardImg(k)}<div><b>${titulo(k.nome)}</b><span>${k.skills.length} skills · PDF e ZIP</span><strong>${preco(k.centavos)}</strong><span>${pixOuCartao()}, pagamento único</span></div>${garantia()}</aside>
<div>
<form id="compra" method="post" data-kit="${k.slug}">
<label for="nome">Nome completo ou razão social</label>
<input id="nome" name="nome" type="text" autocomplete="name" required minlength="3" maxlength="100">
<label for="email">E-mail</label>
<input id="email" name="email" type="email" autocomplete="email" required maxlength="150">
<label for="cpf">CPF ou CNPJ</label>
<input id="cpf" name="cpf" type="text" inputmode="numeric" autocomplete="off" required maxlength="18" aria-describedby="cpf-para">
<p id="cpf-para" class="sk-menor">O Asaas exige o CPF ou CNPJ para ${comCartao ? 'fazer a cobrança' : 'emitir o Pix'}. Ele não fica guardado neste site.</p>
${comCartao ? meiosDePagamento() : ''}<p id="erro" class="sk-erro" role="alert" hidden></p>
<button class="btn btn-anil" type="submit" data-t="Gerar o Pix de ${reais(k.centavos)}"${comCartao ? ` data-c="Pagar ${reais(k.centavos)} no cartão"` : ''}>Gerar o Pix de ${reais(k.centavos)}</button>
${comCartao ? '<p id="ver-pedido" class="sk-ver" hidden><a class="btn btn-linha">Ver o meu pedido</a></p>\n' : ''}</form>
<noscript><p class="sk-erro">Para comprar, ative o JavaScript do navegador.</p></noscript>
<p class="sk-menor">Ao continuar, você concorda com as <a href="/condicoes">condições da compra</a>, com reembolso em até 7 dias, e com o <a href="/condicoes#privacidade">uso dos seus dados</a>.</p>
</div>
</div>
</div>
</main>`, SCRIPT_COMPRA);
}

// casca da página do pedido: o Worker troca [[CONTEUDO]] pelo estado consultado no Asaas
const SCRIPT_PEDIDO = `<script>(function(){function copia(id,campo){var b=document.getElementById(id);if(!b)return;b.addEventListener('click',function(){var t=campo?document.getElementById(campo).value:location.href;navigator.clipboard.writeText(t).then(function(){b.textContent='Copiado'},function(){if(campo)document.getElementById(campo).select()})})}copia('copiar-pix','pix');copia('copiar-link','link');var e=document.getElementById('estado');var agora=e&&e.getAttribute('data-e');if(['aguardando','em_analise','conferindo'].indexOf(agora)<0)return;var n=0,t;function conferir(){return fetch(location.pathname+'/status',{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){var mudou=j.estado&&j.estado!==agora&&j.estado!=='erro';if(mudou){history.scrollRestoration='manual';location.reload()}return mudou?'mudou':j.estado},function(){return'erro'})}function proxima(){clearTimeout(t);if(++n>70)return;t=setTimeout(function(){conferir().then(function(r){if(r!=='mudou')proxima()})},n<12?8000:30000)}function retomar(){n=0;proxima();return conferir()}document.addEventListener('visibilitychange',function(){if(!document.hidden)retomar()});var b=document.getElementById('conferir'),a=document.getElementById('conferido');if(b)b.addEventListener('click',function(){b.disabled=true;a.textContent='Conferindo…';retomar().then(function(r){if(r==='mudou')return;b.disabled=false;a.textContent=r==='aguardando'?'O pagamento ainda não foi confirmado. Tente de novo em instantes.':'Não foi possível conferir agora. Tente de novo em instantes.'})});proxima()})();</script>`;

const cascaPedido = () => pagina(cabeca({ titulo: 'Seu pedido · DC Solutions', descricao: 'Página do pedido.', noindex: true }), `<main id="content" class="doc sk-compra">
<div class="wrap">
[[CONTEUDO]]
</div>
</main>`, SCRIPT_PEDIDO);

const naoAchada = () => pagina(cabeca({ titulo: 'Página não encontrada · DC Solutions', descricao: 'Página não encontrada.', noindex: true }), `<main id="content" class="doc sk-compra">
<div class="wrap">
<h1>Página não encontrada</h1>
<p>O endereço pode ter mudado.</p>
<p><a class="btn btn-anil" href="${LOJA}/">Ver os kits</a></p>
</div>
</main>`);

// [fonte, saída, rodapé, tipo]. 'pt4' tem analytics como o resto do site; 'priv' (compra e pedido) não tem.
export function paginasSkills(kits, ligada, email) {
  const P = (html, dst, tipo = 'pt4') => [{ html }, dst, 'partes/rodape-pt.html', tipo];
  return [
    P(indice(kits, ligada), 'skills.html'),
    ...kits.map((k) => P(paginaKit(k, kits, ligada), `skills/${k.slug}.html`)),
    P(condicoes(kits, ligada, email), 'skills/condicoes.html'),
    P(indiceGuias(), 'skills/guias.html'),
    ...GUIAS.guias.map((g) => P(paginaGuia(g, kits), `skills/guias/${g.slug}.html`)),
    P(paginaGratis(), `skills/${GRATIS}.html`),
    ...(ligada ? kits.map((k) => P(comprar(k), `skills/comprar/${k.slug}.html`, 'priv')) : []),
    P(cascaPedido(), 'skills/_pedido.html', 'priv'),
    P(naoAchada(), 'skills/_404.html', 'priv'),
  ];
}

// caminhos dentro da loja ('' é a página inicial)
export const urlsSkills = (kits) => ['', ...kits.map((k) => k.slug), 'condicoes', 'guias', ...GUIAS.guias.map((g) => `guias/${g.slug}`), GRATIS];

// Guias (#2338): metadados em content/skills/guias.json, o texto em content/skills/guias/<slug>.html
export const GUIAS = conteudoJson('guias.json');
const DATA_GUIAS = GUIAS.data.split('-').reverse().join('/');
const corpoGuia = (slug) => fs.readFileSync(path.join(RAIZ, 'content/skills/guias', `${slug}.html`), 'utf8').replace(/\r\n/g, '\n');
const guia = (slug) => GUIAS.guias.find((g) => g.slug === slug);
const linkGuia = (g) => `<li><a href="/guias/${g.slug}">${esc(g.h1)}</a><span>${esc(g.descricao)}</span></li>`;
const listaGuias = (lista) => `<ul class="lj-guias">${lista.map(linkGuia).join('')}</ul>`;

// na página do kit: o guia do assunto (ou o que explica skills) e o índice. O guia de instalação fica de fora: a venda não promete instalação
function guiasDoKit(kit) {
  const doAssunto = GUIAS.guias.filter((g) => g.kit === kit.slug && g.slug !== 'como-instalar-skills');
  const lista = doAssunto.length ? doAssunto : [guia('o-que-sao-skills-de-ia')];
  return `<section class="lj-sec lj-estreita" id="guias"><h2>Para ler antes de comprar</h2>${listaGuias(lista)}<p><a href="/guias">Ver todos os guias</a></p></section>`;
}

function indiceGuias() {
  const url = `${LOJA}/guias`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Kits de skills', `${LOJA}/`], ['Guias', url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) }];
  return pagina(cabeca({ titulo: GUIAS.indice.titulo, descricao: GUIAS.indice.descricao, url, jsonld }), `<main id="content" class="sk"><div class="wrap lj-estreita">
${migalhas([['Kits de skills', '/'], ['Guias']])}
<h1>${esc(GUIAS.indice.h1)}</h1>
<p class="sk-sub">Textos curtos, com exemplos para copiar. Servem para quem usa o ChatGPT, o Claude ou o Gemini, com ou sem kit.</p>
${listaGuias(GUIAS.guias)}
</div></main>`);
}

function paginaGuia(g, kits) {
  const url = `${LOJA}/guias/${g.slug}`;
  const k = g.kit ? kits.find((x) => x.slug === g.kit) : null;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'Article', headline: g.h1, description: g.descricao, datePublished: GUIAS.data, dateModified: GUIAS.data, inLanguage: 'pt-BR', mainEntityOfPage: url, image: `${SITE}/assets/v4/og-20261113.jpg`, author: ORGANIZACAO, publisher: ORGANIZACAO },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Kits de skills', `${LOJA}/`], ['Guias', `${LOJA}/guias`], [g.h1, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
  ];
  const oferta = k
    ? `<aside class="lj-guia-kit"><h2>Quer isso pronto?</h2><p>O <a href="/${k.slug}">${esc(k.nome)}</a> traz ${k.skills.length} skills em português, por ${preco(k.centavos)} em pagamento único. A conta na IA não está incluída.</p></aside>`
    : `<aside class="lj-guia-kit"><h2>Skills prontas</h2><p>Na <a href="/">loja de kits</a> há skills em português para vídeo, mascote, vendas, atendimento, currículo e aula.</p></aside>`;
  return pagina(cabeca({ titulo: g.titulo, descricao: g.descricao, url, jsonld }), `<main id="content" class="sk"><article class="wrap lj-estreita lj-guia">
${migalhas([['Kits de skills', '/'], ['Guias', '/guias'], [g.h1]])}
<h1>${esc(g.h1)}</h1>
<p class="sk-menor">Escrito pela DC Solutions em <time datetime="${GUIAS.data}">${DATA_GUIAS}</time></p>
${corpoGuia(g.slug)}
${oferta}
<h2>Leia também</h2>
${listaGuias(g.relacionados.map(guia))}
<p class="sk-nota">Produto independente, sem vínculo com as empresas citadas.</p>
</article></main>`);
}

// Skill grátis (#2338): a página mostra o mesmo SKILL.md que o build copia para download
export const GRATIS = 'gratis/ata-de-reuniao';
export const GRATIS_ARQUIVO = 'content/skills/gratis/ata-de-reuniao/SKILL.md';
const SCRIPT_GRATIS = `<script>(function(){var b=document.getElementById('copiar-skill'),t=document.getElementById('skill');b.addEventListener('click',function(){navigator.clipboard.writeText(t.textContent).then(function(){b.textContent='Copiado'},function(){getSelection().selectAllChildren(t)})})})();</script>`;
function paginaGratis() {
  const url = `${LOJA}/${GRATIS}`;
  const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
  const h1 = 'Ata de reunião: skill de IA grátis';
  const descricao = 'Cole as anotações de uma reunião e receba a ata com decisões, tarefas, prazos e pendências. Skill grátis em português, licença MIT.';
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Kits de skills', `${LOJA}/`], ['Guias', `${LOJA}/guias`], [h1, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) }];
  return pagina(cabeca({ titulo: h1, descricao, url, jsonld }), `<main id="content" class="sk"><article class="wrap lj-estreita lj-guia">
${migalhas([['Kits de skills', '/'], ['Guias', '/guias'], ['Skill grátis de ata']])}
<h1>${esc(h1)}</h1>
<p class="sk-menor">Em português, licença MIT, da DC Solutions</p>
<p>Cole as anotações ou a transcrição de uma reunião e receba uma ata com decisões, tarefas, responsáveis, prazos e o que ficou em aberto, mais uma mensagem curta para o grupo.</p>
<p>Copie o texto abaixo, cole numa conversa nova do ChatGPT, do Claude ou do Gemini e mande as anotações com a data da reunião. Para guardar na conta, veja <a href="/guias/como-instalar-skills">como instalar skills</a>.</p>
<p class="lj-botoes"><button class="btn btn-anil" id="copiar-skill" type="button">Copiar o texto</button><a class="btn btn-linha" href="/${GRATIS}/SKILL.md" download="SKILL.md">Baixar o SKILL.md</a></p>
<pre class="lj-exemplo" id="skill">${esc(ler(GRATIS_ARQUIVO))}</pre>
<h2>Antes de usar</h2>
<ul><li>A IA pode errar. Confira a ata e as datas antes de enviar.</li><li>Ela não grava nem transcreve a reunião: você precisa do texto.</li><li>Antes de colar, tire dados pessoais e veja se a sua empresa permite usar IA com esse conteúdo.</li></ul>
<h2>Licença MIT</h2>
<p>Pode usar, mudar e compartilhar, mantendo o aviso abaixo. Esta skill foi escrita à parte e não faz parte dos kits à venda.</p>
<pre class="lj-exemplo" lang="en">${esc(ler(GRATIS_ARQUIVO.replace('SKILL.md', 'LICENSE')))}</pre>
<p class="sk-nota">Produto independente, sem vínculo com OpenAI, Anthropic ou Google.</p>
</article></main>`, SCRIPT_GRATIS);
}

// /llms.txt da loja (#2338), em português, todo tirado do catálogo
export function llmsLoja(kits, ligada) {
  const t = totais(kits);
  const item = (k) => `- [${k.nome}](${endereco(k)}): ${reais(k.centavos)}, ${k.skills.length} skills. ${k.resumo}${avisos(k).map((a) => ' ' + a).join('')}\n`;
  const [, naoServe] = PERGUNTAS.find(([p]) => p === 'Para quem não serve?');
  return `# Kits de skills · DC Solutions

> Loja da DC SOLUTIONS LTDA (Brasil) com skills em português: textos de instruções que ensinam uma IA de conversa a fazer uma tarefa sempre do mesmo jeito. São ${t.kits} kits e ${t.skills} skills, para usar no ChatGPT, no Claude, no Gemini e em outras IAs de conversa. Produto independente, sem vínculo com as empresas de IA citadas.

${ligada ? `Pagamento único${comCartao ? ', por Pix ou cartão de crédito à vista' : ' por Pix'}, sem mensalidade.` : INDISPONIVEL} A conta na IA não está incluída.

## Kits

${avulsos(kits).map(item).join('')}
## Pacotes

${kits.filter(ehPacote).map(item).join('')}
## Para quem serve e para quem não serve

- Serve para quem já usa (ou quer usar) uma IA de conversa e quer pedidos prontos para as tarefas descritas em cada kit.
- Não serve ${naoServe.replace(/^Para /, 'para ')}

## Formato, entrega e garantia

- Cada compra traz um PDF com guia de uso e um ZIP com as mesmas skills.
- O download é liberado na página do pedido, depois do ${comCartao ? 'pagamento' : 'Pix'} confirmado.
- Desistência em até 7 dias corridos, com o valor de volta: ${LOJA}/condicoes#garantia
- Contato: contato@dcsolutions.app

## Guias

${GUIAS.guias.map((g) => `- [${g.h1}](${LOJA}/guias/${g.slug}): ${g.descricao}\n`).join('')}
## Páginas

- [Todos os kits](${LOJA}/)
- [Condições da compra, reembolso e privacidade](${LOJA}/condicoes)
`;
}

export const llmsSkills = (kits, ligada) => `\n## Guides about AI skills (in Portuguese)\n\n${GUIAS.guias.map((g) => `- [${g.h1}](${LOJA}/guias/${g.slug}): ${g.descricao}\n`).join('')}\n## Skill kits (in Portuguese)\n\n${totais(kits).kits} kits, ${totais(kits).skills} skills in total: PDF files with ready-made instructions ("skills") for any AI chat assistant (ChatGPT, Gemini, Claude and others), sold by DC Solutions at skills.dcsolutions.app. ${ligada ? `Paid once by ${comCartao ? 'Pix or credit card' : 'Pix'}; refund within 7 days by email.` : 'Purchase on this website is not open yet.'} Independent product, not affiliated with any AI company.\n\n- [All skill kits](${LOJA}/)\n` +
  kits.map((k) => `- [${k.nome}](${endereco(k)}): ${reais(k.centavos)}. ${k.resumo}\n`).join('') +
  `- [Purchase terms, refund and privacy](${LOJA}/condicoes)\n`;
