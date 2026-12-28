// Vitrine de skills (#2163): /skills, uma página por kit, condições da compra, formulário e casca da página do pedido.
// Os textos vêm de content/skills/catalogo.json. Os PDFs NÃO entram no git (o repo é público): o build lê de
// SKILLS_PDF_DIR (e os pacotes instaláveis de SKILLS_ZIP_DIR) e grava worker/skills-dados.js (ignorado pelo git), que só o Worker lê.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const SITE = 'https://dcsolutions.app';
export const PDF_DIR_PADRAO = '/srv/agentes/shared/orquestracao/dcsolutions/skills-vitrine/saida';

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
  combo: { slug: 'pacote', pdf: 'combo/Pacote-5-Kits-30-Skills.pdf' },
};

// o nome do download vai no cabeçalho HTTP: só ASCII
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '');

// quantidades sempre tiradas do catálogo: kits avulsos e skills somadas
export function totais(kits) {
  const soltos = kits.filter((k) => k.id !== 'combo');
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
  const combo = kits.find((k) => k.id === 'combo');
  const soltos = kits.filter((k) => k !== combo);
  const porKit = [...new Set(soltos.map((k) => k.skills.length))];
  const total = soltos.reduce((s, k) => s + k.skills.length, 0);
  const en = (c) => 'R$' + (c / 100).toFixed(2);
  const precos = [...new Set(soltos.map((k) => k.centavos))];
  return {
    SK_CONTEUDO: porKit.length === 1 ? `${soltos.length} kits with ${porKit[0]} skills each, or all ${total} in one bundle` : `${soltos.length} kits with ${total} skills, or all of them in one bundle`,
    SK_PRECOS: `${precos.length > 1 ? 'From ' : ''}${en(Math.min(...precos))} per kit · ${en(combo.centavos)} for the bundle`,
    SK_ALT: `Cover of the bundle with ${soltos.length} kits and ${total} skills, in Portuguese.`,
  };
}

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
  const dados = Object.fromEntries(kits.map((k) => [k.slug, { nome: k.nome, centavos: k.centavos, arquivo: k.arquivo, pacote: k.arquivo.replace(/\.pdf$/, '-skills.zip'), skills: k.skills.length }]));
  fs.mkdirSync(path.join(raiz, 'worker'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'worker', 'skills-dados.js'),
    '// gerado por ferramentas/build.mjs: não vai para o git\nexport const KITS = ' + JSON.stringify(dados) + ';\nexport const PDFS = ' + JSON.stringify(pdfs) + ';\nexport const ZIPS = ' + JSON.stringify(zips) + ';\n// chaves com que as páginas foram montadas\nexport const BUILD = ' + JSON.stringify({ compra: !!compraLigada, email: !!emailLigado }) + ';\n');
  return Object.keys(pdfs).length;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// o exemplo do catálogo só usa <b>
const comNegrito = (s) => esc(s).replace(/&lt;(\/?)b&gt;/g, '<$1b>');
// título: o número não se separa da palavra seguinte ("4 kits")
const titulo = (s) => esc(s).replace(/(\d+) /g, '$1&nbsp;');
export const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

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
<meta property="og:site_name" content="DC Solutions">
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

// o que o kit de vídeo entrega e o que fica de fora
const SOBRE_VIDEO = `<h2>Sobre o kit de vídeo</h2>
<p>O kit entrega roteiro, descrições de imagem, legenda e texto do post. A skill de animação em código grava um vídeo com personagens, cenários, legenda, música e efeitos, direto no navegador do computador. Os personagens fazem uma vozinha de desenho, sem palavras: a fala aparece na legenda. Para os outros estilos, você usa um gerador de imagem ou vídeo à parte, que não está incluído.</p>`;

// demonstração no lugar da capa; não toca sozinha
const demo = () => `<figure class="sk-demo"><video controls playsinline preload="metadata" width="720" height="1280" poster="${midia('animacao-demo-poster.webp')}" aria-label="Demonstração: desenho animado curto de uma marmitaria, com legenda."><source src="${midia('animacao-demo.mp4')}" type="video/mp4"></video>
<figcaption class="sk-menor">Demonstração feita com o modelo do kit e renderizada quadro a quadro. Na gravação pelo navegador, o resultado varia conforme o computador: num teste nosso, com a máquina carregada, o vídeo saiu em 720x1280 e com cerca de 10 quadros por segundo.</figcaption></figure>`;

const PRECISA = `<h2>O que você precisa</h2>
<p>Uma conta no Claude, que tem plano gratuito com limite de uso. A conta não está incluída.</p>
<p>Para salvar como skill permanente, ligue a criação de arquivos e a execução de código nas configurações do Claude. Se preferir, basta colar o texto na conversa.</p>
<h2>Para quem não serve</h2>
<p>Para quem procura um programa instalável, um curso em vídeo ou resultado garantido. A IA pode errar: confira nomes, valores e prazos antes de usar.</p>`;

const duvidas = `<h2>Dúvidas comuns</h2>
<h3>O que é uma skill?</h3>
<p>Um texto de instruções que ensina a IA a fazer uma tarefa sempre do mesmo jeito.</p>
<h3>Funciona em outras IAs?</h3>
<p>O texto pode ser colado em outras IAs de conversa, mas foi escrito para o Claude.</p>
<h3>Posso usar no meu negócio?</h3>
<p>Sim. Só não pode revender nem distribuir o arquivo.</p>
<p class="sk-nota">Produto independente, sem vínculo com a Anthropic.</p>`;

const INDISPONIVEL = 'A compra pelo site ainda não está aberta.';

const offer = (k, ligada) => ({
  '@type': 'Offer', price: (k.centavos / 100).toFixed(2), priceCurrency: 'BRL', url: `${SITE}/skills/${k.slug}`,
  availability: 'https://schema.org/' + (ligada ? 'InStock' : 'OutOfStock'),
  seller: { '@id': `${SITE}/#organization` },
});

function indice(kits, ligada) {
  const combo = kits.find((k) => k.slug === 'pacote');
  const soltos = kits.filter((k) => k !== combo).reduce((s, k) => s + k.centavos, 0);
  const t = totais(kits);
  // com número ímpar de kits avulsos o pacote fecha a grade; largo sozinho deixaria um card órfão
  const largo = (k) => k === combo && t.kits % 2 === 0;
  const cartao = (k) => `<li class="sk-card${largo(k) ? ' sk-largo' : ''}"><a href="/skills/${k.slug}">
<img src="${midia(k.slug + '-capa.webp')}" width="800" height="800" alt="" loading="${k.slug === 'vendedor' ? 'eager' : 'lazy'}" decoding="async">
<div><h2>${titulo(k.nome)}</h2><p>${esc(k.resumo)}</p><p class="sk-preco">${reais(k.centavos)}</p>${k === combo ? `<p class="sk-menor">Separados, os ${kits.length - 1} kits somam ${reais(soltos)}.</p>` : ''}<span class="sk-ver">Ver o que vem</span></div></a></li>`;
  const descricao = 'Kits em PDF com skills em português para o Claude: vender online, atender clientes, procurar emprego, dar aula e fazer vídeo curto. A partir de ' + reais(Math.min(...kits.map((k) => k.centavos))) + '.';
  const passos = ligada
    ? `<ol class="sk-passos"><li>Escolha o kit e informe nome, e-mail e CPF ou CNPJ.</li><li>Pague por Pix. O código aparece na página do pedido.</li><li>Pagamento confirmado, baixe o PDF na mesma página. Guarde o link dela.</li></ol>`
    : `<p>${INDISPONIVEL} Você já pode ver o que vem em cada kit e os preços.</p>`;
  return pagina(cabeca({
    titulo: 'Kits de skills para o Claude, em português · DC Solutions', descricao, url: `${SITE}/skills`,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: kits.map((k, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/skills/${k.slug}`, name: k.nome })) }],
  }), `<main id="content" class="sk">
<div class="wrap">
<h1>Kits de skills para o Claude</h1>
<p class="sk-sub">Instruções prontas que ensinam o Claude a fazer tarefas do dia a dia sempre do mesmo jeito. Cada kit é um PDF em português com as skills e um guia de uso. São ${t.kits} kits e ${t.skills} skills ao todo.</p>
<ul class="sk-grade">${kits.map(cartao).join('')}</ul>
<div class="sk-texto">
<h2>Como funciona</h2>
${passos}
${PRECISA}
${duvidas}
</div>
</div>
</main>`);
}

function paginaKit(k, kits, ligada) {
  const combo = k.slug === 'pacote';
  const grupos = combo
    ? kits.filter((x) => x !== k).map((x) => ({ titulo: x.nome, skills: x.skills }))
    : [{ titulo: null, skills: k.skills }];
  const lista = (g) => `${g.titulo ? `<h3>${esc(g.titulo)}</h3>` : ''}<ul class="sk-skills">${g.skills.map((s) => `<li><b>${esc(s.titulo)}</b><span>Exemplo de pedido: “${esc(s.exemplo)}”</span></li>`).join('')}</ul>`;
  const compra = ligada
    ? `<a class="btn btn-anil" href="/skills/comprar/${k.slug}">Comprar por ${reais(k.centavos)}</a><p class="sk-menor">Pagamento por Pix. O PDF é baixado na página do pedido. <a href="/skills/condicoes">Reembolso em até 7 dias</a>.</p>`
    : `<p class="sk-aviso">${INDISPONIVEL}</p><p class="sk-menor">Dúvidas: <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a> · <a href="/skills/condicoes">Condições, reembolso e privacidade</a></p>`;
  const imagens = combo ? ['exemplo', 'exemplo2'] : ['exemplo'];
  const modelo = combo ? kits.find((x) => x.id === 'vendedor') : k; // o pacote não tem exemplo próprio
  const exemplo = modelo.exemplo ? `<h2>${combo ? `Um exemplo do ${esc(modelo.nome)}` : 'Um exemplo'}</h2>
<div class="sk-exemplo"><div><p class="sk-rotulo">Você escreve</p><p>${esc(modelo.exemplo.de)}</p></div><div><p class="sk-rotulo">O Claude devolve</p>${modelo.exemplo.para.map((l) => `<p>${comNegrito(l)}</p>`).join('')}</div></div>` : '';
  const figuras = combo ? `<h2>Dois exemplos</h2><div class="sk-figuras">${imagens.map((n, i) => `<img src="${midia(`${k.slug}-${n}.webp`)}" width="800" height="800" alt="Exemplo ${i + 1} do pacote: o pedido escrito e o texto que o Claude devolve." loading="lazy" decoding="async">`).join('')}</div>` : '';
  const n = grupos.reduce((s, g) => s + g.skills.length, 0);
  return pagina(cabeca({
    titulo: `${k.nome}: ${n} skills em PDF para o Claude · DC Solutions`, descricao: k.resumo, url: `${SITE}/skills/${k.slug}`,
    imagem: `${SITE}/assets/v4/skills/${k.slug}-capa.webp`,
    jsonld: [
      { '@context': 'https://schema.org', '@type': 'Product', name: k.nome, description: k.resumo, image: [`${SITE}/assets/v4/skills/${k.slug}-capa.webp`], sku: 'dcskills-' + k.slug, category: 'Arquivo digital (PDF)', brand: { '@type': 'Brand', name: 'DC Solutions' }, offers: offer(k, ligada) },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'DC Solutions', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Kits de skills', item: SITE + '/skills' }, { '@type': 'ListItem', position: 3, name: k.nome, item: `${SITE}/skills/${k.slug}` }] },
    ],
  }), `<main id="content" class="sk">
<div class="wrap">
${migalhas([['DC Solutions', '/'], ['Kits de skills', '/skills'], [k.nome]])}
<div class="sk-produto">
${k.slug === 'animacao' ? demo() : `<img class="sk-capa" src="${midia(k.slug + '-capa.webp')}" width="800" height="800" alt="Capa do ${esc(k.nome)}." decoding="async">`}
<div>
<h1>${titulo(k.nome)}</h1>
<p class="sk-sub">${esc(k.resumo)}</p>
<p class="sk-menor">Arquivo digital em PDF, em português, com ${n} skills e um guia de uso.</p>
<p class="sk-preco">${reais(k.centavos)}</p>
${compra}
</div>
</div>
<div class="sk-texto">
${exemplo}
<h2>O que vem</h2>
${grupos.map(lista).join('')}
${figuras}
${combo || k.slug === 'animacao' ? SOBRE_VIDEO : ''}
${PRECISA}
${duvidas}
</div>
</div>
</main>`);
}

function condicoes(kits, ligada, email) {
  return pagina(cabeca({
    titulo: 'Condições da compra, reembolso e privacidade · Kits de skills · DC Solutions',
    descricao: 'Como funciona a compra dos kits de skills da DC Solutions: entrega do PDF, reembolso em até 7 dias, uso do nome, e-mail e CPF ou CNPJ, e contato.',
    url: `${SITE}/skills/condicoes`,
  }), `<main id="content" class="doc">
<div class="wrap">
${migalhas([['DC Solutions', '/'], ['Kits de skills', '/skills'], ['Condições']])}
<h1>Condições da compra</h1>
<p class="data">Kits de skills vendidos em dcsolutions.app · atualizado em 28 de dezembro de 2026</p>
${ligada ? '' : `<p><strong>${INDISPONIVEL}</strong> As condições abaixo valem a partir da abertura.</p>`}
<h2>Quem vende</h2>
<p>DC SOLUTIONS LTDA, CNPJ 63.680.570/0001-90. Contato: <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>.</p>
<h2>O que você compra</h2>
<p>Um arquivo PDF em português com textos de instruções (skills) para usar no Claude, e um guia de uso. São ${totais(kits).kits} kits, com ${totais(kits).skills} skills ao todo, e um pacote com todos. Não é programa nem curso, e a conta no Claude não está incluída. Gerador de imagem ou vídeo também não está incluído. Os preços são os de cada <a href="/skills">página de kit</a>, em reais, pagos uma vez.</p>
<h2>Pagamento e entrega</h2>
<p>O pagamento é por Pix, processado pelo Asaas. O PDF é liberado na página do pedido quando o pagamento é confirmado. Guarde o link dessa página: é por ele que você baixa o arquivo, inclusive depois.${email ? ' Depois do pagamento, enviamos por e-mail o recibo e o link do pedido.' : ''} Se perder o link, escreva para nós com o nome e o e-mail usados na compra.</p>
<h2>Reembolso em até 7 dias</h2>
<p>Você pode desistir da compra em até 7 dias corridos e receber o valor de volta, sem precisar explicar o motivo (artigo 49 do Código de Defesa do Consumidor). Escreva para <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a> com o link do pedido, ou com o nome e o e-mail usados na compra. Não envie o CPF nem o CNPJ por e-mail. Depois do reembolso, o download daquele pedido é desativado.</p>
<h2>Uso do arquivo</h2>
<p>Você pode usar as skills para você e no seu próprio negócio. Não pode revender nem distribuir o arquivo. Produto independente, sem vínculo com a Anthropic.</p>
<h2 id="privacidade">Privacidade na compra</h2>
<p>Pedimos nome (ou razão social), e-mail e CPF ou CNPJ. Eles são enviados ao Asaas, instituição de pagamento, para emitir a cobrança Pix em seu nome e identificar o pagamento. ${email ? 'O e-mail também é usado para enviar o recibo e o link do pedido, pelo Resend, nosso serviço de envio.' : 'O e-mail também serve para localizar a sua compra e responder a você sobre ela.'} O CPF ou CNPJ não é guardado neste site, não aparece no endereço das páginas e não vai para ferramentas de estatística. Para não gerar duas cobranças iguais, guardamos por até 1 dia um código cifrado que não permite ler o e-mail nem o CPF ou CNPJ. O Asaas e a DC Solutions (na conta do Asaas) guardam os dados da cobrança pelo tempo que as obrigações fiscais e legais exigem. A base legal é a execução do contrato de compra (artigo 7º, inciso V, da LGPD).</p>
<p>As páginas de compra e de pedido não usam cookies de estatística nem de anúncio. O site é servido pela Cloudflare, que trata o endereço IP e dados técnicos de cada acesso para entregar as páginas e evitar abuso.</p>
<p>Para pedir acesso, correção ou exclusão dos seus dados, escreva para <a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>. A <a href="/privacy">política de privacidade do site</a> está em inglês.</p>
</div>
</main>`);
}

const SCRIPT_COMPRA = `<script>(function(){var f=document.getElementById('compra'),b=f.querySelector('button'),m=document.getElementById('erro');function erro(t,c){m.textContent=t;m.hidden=false;b.disabled=false;b.textContent=b.getAttribute('data-t');var i=c&&f.elements[c];if(i){i.setAttribute('aria-invalid','true');i.focus()}}f.addEventListener('input',function(ev){ev.target.removeAttribute('aria-invalid');m.hidden=true});f.addEventListener('submit',function(ev){ev.preventDefault();m.hidden=true;b.disabled=true;b.textContent='Gerando o Pix…';fetch('/api/skills/pedido',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kit:f.getAttribute('data-kit'),nome:f.nome.value,email:f.email.value,cpf:f.cpf.value})}).then(function(r){return r.json()}).then(function(j){if(j.url)location.assign(j.url);else erro(j.erro||'Não deu certo. Tente de novo em instantes.',j.campo)}).catch(function(){erro('Sem conexão. Confira a internet e tente de novo.')})});window.addEventListener('pageshow',function(e){if(e.persisted){b.disabled=false;b.textContent=b.getAttribute('data-t')}})})();</script>`;

function comprar(k) {
  return pagina(cabeca({ titulo: `Comprar ${k.nome} · DC Solutions`, descricao: `Compra do ${k.nome} por Pix.`, noindex: true }), `<main id="content" class="doc sk-compra">
<div class="wrap">
${migalhas([['Kits de skills', '/skills'], [k.nome, `/skills/${k.slug}`], ['Compra']])}
<h1>Comprar ${titulo(k.nome)}</h1>
<p>Arquivo digital em PDF · <b>${reais(k.centavos)}</b> · pagamento por Pix.</p>
<form id="compra" method="post" data-kit="${k.slug}">
<label for="nome">Nome completo ou razão social</label>
<input id="nome" name="nome" type="text" autocomplete="name" required minlength="3" maxlength="100">
<label for="email">E-mail</label>
<input id="email" name="email" type="email" autocomplete="email" required maxlength="150">
<label for="cpf">CPF ou CNPJ</label>
<input id="cpf" name="cpf" type="text" inputmode="numeric" autocomplete="off" required maxlength="18" aria-describedby="cpf-para">
<p id="cpf-para" class="sk-menor">O Asaas exige o CPF ou CNPJ para emitir o Pix. Ele não fica guardado neste site.</p>
<p id="erro" class="sk-erro" role="alert" hidden></p>
<button class="btn btn-anil" type="submit" data-t="Gerar o Pix">Gerar o Pix</button>
</form>
<noscript><p class="sk-erro">Para comprar, ative o JavaScript do navegador.</p></noscript>
<p class="sk-menor">Ao continuar, você concorda com as <a href="/skills/condicoes">condições da compra</a>, com reembolso em até 7 dias, e com o <a href="/skills/condicoes#privacidade">uso dos seus dados</a>.</p>
</div>
</main>`, SCRIPT_COMPRA);
}

// casca da página do pedido: o Worker troca [[CONTEUDO]] pelo estado consultado no Asaas
const SCRIPT_PEDIDO = `<script>(function(){function copia(id,campo){var b=document.getElementById(id);if(!b)return;b.addEventListener('click',function(){var t=campo?document.getElementById(campo).value:location.href;navigator.clipboard.writeText(t).then(function(){b.textContent='Copiado'},function(){if(campo)document.getElementById(campo).select()})})}copia('copiar-pix','pix');copia('copiar-link','link');var e=document.getElementById('estado');if(!e||e.getAttribute('data-e')!=='aguardando')return;var n=0,t;function conferir(){return fetch(location.pathname+'/status',{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){var mudou=j.estado&&j.estado!=='aguardando'&&j.estado!=='erro';if(mudou){history.scrollRestoration='manual';location.reload()}return mudou?'mudou':j.estado},function(){return'erro'})}function proxima(){clearTimeout(t);if(++n>70)return;t=setTimeout(function(){conferir().then(function(r){if(r!=='mudou')proxima()})},n<12?8000:30000)}function retomar(){n=0;proxima();return conferir()}document.addEventListener('visibilitychange',function(){if(!document.hidden)retomar()});var b=document.getElementById('conferir'),a=document.getElementById('conferido');if(b)b.addEventListener('click',function(){b.disabled=true;a.textContent='Conferindo…';retomar().then(function(r){if(r==='mudou')return;b.disabled=false;a.textContent=r==='aguardando'?'O pagamento ainda não foi confirmado. Tente de novo em instantes.':'Não foi possível conferir agora. Tente de novo em instantes.'})});proxima()})();</script>`;

const cascaPedido = () => pagina(cabeca({ titulo: 'Seu pedido · DC Solutions', descricao: 'Página do pedido.', noindex: true }), `<main id="content" class="doc sk-compra">
<div class="wrap">
[[CONTEUDO]]
</div>
</main>`, SCRIPT_PEDIDO);

// [fonte, saída, rodapé, tipo]. 'pt4' tem analytics como o resto do site; 'priv' (compra e pedido) não tem.
export function paginasSkills(kits, ligada, email) {
  const P = (html, dst, tipo = 'pt4') => [{ html }, dst, 'partes/rodape-pt.html', tipo];
  return [
    P(indice(kits, ligada), 'skills.html'),
    ...kits.map((k) => P(paginaKit(k, kits, ligada), `skills/${k.slug}.html`)),
    P(condicoes(kits, ligada, email), 'skills/condicoes.html'),
    ...(ligada ? kits.map((k) => P(comprar(k), `skills/comprar/${k.slug}.html`, 'priv')) : []),
    P(cascaPedido(), 'skills/_pedido.html', 'priv'),
  ];
}

export const urlsSkills = (kits) => ['skills', ...kits.map((k) => `skills/${k.slug}`), 'skills/condicoes'];

export const llmsSkills = (kits, ligada) => `\n## Skill kits (in Portuguese)\n\n${totais(kits).kits} kits, ${totais(kits).skills} skills in total: PDF files with ready-made instructions ("skills") for Claude, sold by DC Solutions on this website. ${ligada ? 'Paid once by Pix; refund within 7 days by email.' : 'Purchase on this website is not open yet.'} Independent product, not affiliated with Anthropic.\n\n- [All skill kits](${SITE}/skills)\n` +
  kits.map((k) => `- [${k.nome}](${SITE}/skills/${k.slug}): ${reais(k.centavos)}. ${k.resumo}\n`).join('') +
  `- [Purchase terms, refund and privacy](${SITE}/skills/condicoes)\n`;
