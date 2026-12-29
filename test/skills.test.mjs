// Kits de skills (#2163): compra por Pix ou cartão e e-mail, tudo simulado. uso: node ferramentas/build.mjs && node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import worker from '../worker/index.js';
import { BUILD, KITS } from '../worker/skills-dados.js';
import { montarRecibo } from '../worker/email.js';
import { mundo, RAIZ } from '../ferramentas/mock-skills.mjs';
import { porSecao, lerKits, totais, reais } from '../ferramentas/skills.mjs';

const O = 'https://dcsolutions.app';
const L = 'https://skills.dcsolutions.app';
const comprador = { nome: 'Maria de Teste', email: 'maria@example.com', cpf: '529.982.247-25' };
const PROIBIDO = /Jo[aã]o Pereira|\bCEP\b|invoiceUrl|asaas\.com|telefone|\(\d{2}\) ?9?\d{4}-\d{4}/i;

let ip = 0;
const ir = (m, caminho, opcoes = {}) => worker.fetch(new Request(O + caminho, opcoes), m.env);
const loja = (m, caminho, opcoes = {}) => worker.fetch(new Request(L + caminho, opcoes), m.env);
const pedir = (m, corpo, cab = {}) => ir(m, '/api/skills/pedido', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.' + ++ip, ...cab }, body: JSON.stringify(corpo) });
async function novo(m, kit = 'vendedor', extra = {}) {
  const r = await pedir(m, { kit, ...comprador, ...extra });
  assert.equal(r.status, 200);
  const { url } = await r.json();
  const cobranca = [...m.cobrancas.values()].at(-1);
  return { url, cobranca, uuid: cobranca.externalReference.slice('dcskills:'.length) };
}
const aviso = (m, ref, token = 'token-de-teste') => ir(m, '/api/skills/asaas', { method: 'POST', headers: { 'asaas-access-token': token }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { externalReference: ref } }) });
const estado = async (m, url) => (await (await ir(m, url + '/status')).json()).estado;
async function semPdf(m, url) {
  for (const [acao, tipo] of [['/pdf', 'pdf'], ['/zip', 'zip']]) {
    const r = await ir(m, url + acao);
    assert.notEqual(r.status, 200, url + acao);
    assert.ok(!(r.headers.get('content-type') || '').includes(tipo), url + acao);
  }
}

test('pedido novo: preço do catálogo, referência dcskills, cliente novo sem avisos e sem "H2H"', async () => {
  const m = mundo();
  const { cobranca } = await novo(m, 'vendedor', { preco: 0.01, value: 0.01, centavos: 1 });
  const cliente = m.clientes.get(cobranca.customer);
  assert.equal(Math.round(cobranca.value * 100), KITS.vendedor.centavos, 'valor trocado no navegador é ignorado');
  assert.equal(cobranca.billingType, 'PIX');
  assert.match(cobranca.externalReference, /^dcskills:[0-9a-f-]{36}$/);
  assert.match(cliente.externalReference, /^dcskills:c:[A-Za-z0-9_-]{24}$/);
  assert.equal(cliente.notificationDisabled, true);
  assert.ok(!('callback' in cobranca));
  assert.doesNotMatch(JSON.stringify(cobranca), /h2h/i);
  assert.deepEqual(m.chamadas.filter((c) => c.startsWith('GET /customers')), [], 'nunca busca cliente');
  assert.doesNotMatch(JSON.stringify([...m.armazenamento.dados]), /maria|52998224725|529\.982/i, 'a fila não guarda dado pessoal');
});

test('pendente: mostra o Pix, sem PDF e sem e-mail', async () => {
  const m = mundo();
  const { url, uuid } = await novo(m);
  assert.equal(await estado(m, url), 'aguardando');
  const html = await (await ir(m, url)).text();
  assert.match(html, /copia e cola/);
  assert.doesNotMatch(html, PROIBIDO);
  await semPdf(m, url);
  await aviso(m, 'dcskills:' + uuid);
  await m.alarme();
  assert.equal(m.emails.length, 0);
});

test('pago com a página fechada: 1 e-mail pelo aviso; aviso repetido e alarme não mandam outro', async () => {
  const m = mundo();
  const { url, uuid, cobranca } = await novo(m);
  cobranca.status = 'RECEIVED';
  for (let i = 0; i < 3; i++) assert.equal((await aviso(m, 'dcskills:' + uuid)).status, 200);
  await m.alarme();
  assert.equal(m.emails.length, 1);
  const e = m.emails[0];
  assert.deepEqual(e.to, [comprador.email]);
  assert.equal(e.attachments, undefined);
  assert.ok(e.html.includes(`href="${O}${url}"`) && e.text.includes(O + url));
  assert.doesNotMatch(e.html + e.text, /\/pdf|\.pdf/i);
  assert.doesNotMatch(e.html + e.text, PROIBIDO);
  const pdf = await ir(m, url + '/pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
});

test('avisos ao mesmo tempo: um e-mail só', async () => {
  const m = mundo();
  const { uuid, cobranca } = await novo(m);
  cobranca.status = 'CONFIRMED';
  await Promise.all([aviso(m, 'dcskills:' + uuid), aviso(m, 'dcskills:' + uuid), m.alarme()]);
  assert.equal(m.emails.length, 1);
});

test('sem aviso do Asaas, a conferência periódica manda o e-mail', async () => {
  const m = mundo();
  const { cobranca } = await novo(m);
  assert.ok(m.armazenamento.alarme > Date.now(), 'alarme marcado');
  await m.alarme();
  assert.equal(m.emails.length, 0);
  assert.ok(m.armazenamento.alarme, 'remarca enquanto houver pendente');
  cobranca.status = 'RECEIVED';
  await m.alarme();
  assert.equal(m.emails.length, 1);
});

for (const [nome, mudanca, esperado] of [
  ['vencido', { status: 'OVERDUE' }, 'vencido'],
  ['estornado', { status: 'REFUNDED' }, 'estornado'],
  ['estorno pedido', { status: 'RECEIVED', refunds: [{ status: 'PENDING' }] }, 'estornado'],
  ['contestado', { status: 'CHARGEBACK_REQUESTED' }, 'contestado'],
  ['recebido com contestação aberta', { status: 'RECEIVED', chargeback: { status: 'REQUESTED' } }, 'contestado'],
  ['cobrança apagada', { status: 'RECEIVED', deleted: true }, 'nao_encontrado'],
  ['cobrança de outro valor', { status: 'RECEIVED', value: 1 }, 'nao_encontrado'],
  ['cobrança de outro produto', { status: 'RECEIVED', externalReference: 'h2h:123' }, 'nao_encontrado'],
]) {
  test(`${nome}: sem e-mail e sem PDF`, async () => {
    const m = mundo();
    const { url, uuid, cobranca } = await novo(m);
    Object.assign(cobranca, mudanca);
    assert.equal(await estado(m, url), esperado);
    await semPdf(m, url);
    await aviso(m, 'dcskills:' + uuid);
    await m.alarme();
    assert.equal(m.emails.length, 0);
    assert.doesNotMatch(await (await ir(m, url)).text(), PROIBIDO);
  });
}

test('id inventado, link adulterado e PDF por endereço direto não abrem nada', async () => {
  const m = mundo();
  const { url, cobranca } = await novo(m);
  cobranca.status = 'RECEIVED';
  const [kit, uuid, centavos, sig] = url.split('/').at(-1).split('.');
  for (const t of [`${kit}.${crypto.randomUUID()}.${centavos}.${sig}`, `pacote.${uuid}.${centavos}.${sig}`, `${kit}.${uuid}.1.${sig}`, 'constructor.x.1.y', 'qualquer-coisa']) {
    assert.equal((await ir(m, '/skills/pedido/' + t)).status, 404, t);
    await semPdf(m, '/skills/pedido/' + t);
  }
  for (const p of ['/skills/vendedor.pdf', '/Kit-Vendedor-Online.pdf', '/assets/v4/skills/Kit-Vendedor-Online.pdf', '/saida/vendedor/Kit-Vendedor-Online.pdf', '/skills/_pedido', '/worker/skills-dados.js', '/skills/vendedor.zip', '/vendedor.zip', '/instalaveis/combo.zip', '/assets/v4/skills/vendedor.zip']) {
    assert.equal((await ir(m, p)).status, 404, p);
  }
});

test('aviso com token errado é recusado; de outro produto é ignorado sem consultar nada', async () => {
  const m = mundo();
  const { uuid, cobranca } = await novo(m);
  cobranca.status = 'RECEIVED';
  assert.equal((await aviso(m, 'dcskills:' + uuid, 'outro')).status, 401);
  assert.equal((await aviso(m, 'dcskills:' + uuid, '')).status, 401);
  const antes = m.chamadas.length;
  for (const ref of ['h2h:abc', 'iqn-1', null, undefined, 'dcskills:c:abc', 'dcskills:nao-e-id']) assert.equal((await aviso(m, ref)).status, 200);
  assert.equal(m.chamadas.length, antes);
  assert.equal(m.emails.length, 0);
});

test('Resend fora do ar: o download continua e o e-mail sai depois', async () => {
  const m = mundo();
  const { url, uuid, cobranca } = await novo(m);
  cobranca.status = 'RECEIVED';
  m.resendForaDoAr = true;
  assert.equal((await aviso(m, 'dcskills:' + uuid)).status, 200);
  assert.equal(m.emails.length, 0);
  assert.equal((await ir(m, url + '/pdf')).status, 200);
  m.resendForaDoAr = false;
  await m.alarme();
  await m.alarme();
  assert.equal(m.emails.length, 1);
});

test('pago há dias e sem recibo continua na conferência', async () => {
  const m = mundo();
  const { uuid, cobranca } = await novo(m);
  cobranca.status = 'RECEIVED';
  m.resendForaDoAr = true;
  await aviso(m, 'dcskills:' + uuid);
  const p = m.armazenamento.dados.get('p:' + uuid);
  p.criado -= 5 * 86400000;
  m.resendForaDoAr = false;
  await m.alarme();
  assert.equal(m.emails.length, 1);
});

test('e-mail desligado: nada é enviado, e quem comprou assim não recebe depois', async () => {
  const m = mundo({ EMAIL_SKILLS: '0' });
  const { url, uuid, cobranca } = await novo(m);
  cobranca.status = 'RECEIVED';
  await aviso(m, 'dcskills:' + uuid);
  await m.alarme();
  assert.equal(m.emails.length, 0);
  assert.doesNotMatch(await (await ir(m, url)).text(), /vai para o seu e-mail/);
  m.env.EMAIL_SKILLS = '1';
  await m.alarme();
  assert.equal(m.emails.length, 0);
});

// frases que só valem com o recibo ligado
const PROMETE_EMAIL = /enviamos por e-mail|vai para o seu e-mail|recibo|Resend|receipt|send you|(enviar|enviado|receber[aá]?)[^.<]{0,40}por e-mail/i;

test('venda sem e-mail: paga, baixa pelo link (hoje e depois), zero envio e nenhum texto promete e-mail', { skip: BUILD.email && 'build com o e-mail' }, async () => {
  const m = mundo({ EMAIL_SKILLS: '0', RESEND_API_KEY: undefined, ASAAS_WEBHOOK_TOKEN: undefined });
  const paginas = [...['/', '/about', '/privacy', '/terms', '/llms.txt'].map((p) => [ir, p]), ...['/', '/condicoes', ...Object.keys(KITS).flatMap((k) => ['/' + k, ...(BUILD.compra ? ['/comprar/' + k] : [])])].map((p) => [loja, p])];
  for (const [abre, p] of paginas) {
    const r = await abre(m, p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(await r.text(), PROMETE_EMAIL, p);
  }
  const { url, cobranca } = await novo(m);
  assert.doesNotMatch(await (await ir(m, url)).text(), PROMETE_EMAIL, 'pedido pendente');
  cobranca.status = 'RECEIVED';
  const html = await (await ir(m, url)).text();
  assert.match(html, /Baixar o PDF/);
  assert.match(html, /Guarde o link deste pedido/);
  assert.ok(html.includes(`value="${O}${url}"`) && html.includes('>Copiar link</button>'));
  assert.doesNotMatch(html, PROMETE_EMAIL, 'pedido pago');
  assert.equal((await ir(m, url + '/pdf')).status, 200);
  const antes = m.chamadas.length;
  await m.alarme();
  assert.equal(m.chamadas.length, antes, 'sem consulta periódica ao Asaas');
  m.armazenamento.dados.clear(); // o link não depende da fila, que apaga o pedido depois de 30 dias
  assert.equal((await ir(m, url + '/pdf')).status, 200);
  assert.equal(m.emails.length, 0);
});

test('cobrança dupla: o mesmo pedido volta enquanto o Pix está aberto; pago, gera outro', async () => {
  const m = mundo();
  const a = await novo(m);
  const b = await (await pedir(m, { kit: 'vendedor', ...comprador, email: 'MARIA@example.com' })).json();
  assert.equal(b.url, a.url);
  assert.equal(m.cobrancas.size, 1);
  a.cobranca.status = 'RECEIVED';
  const c = await novo(m);
  assert.notEqual(c.url, a.url);
  assert.equal(m.cobrancas.size, 2);
});

test('dois cliques ao mesmo tempo geram uma cobrança só', async () => {
  const m = mundo();
  const r = await Promise.all([pedir(m, { kit: 'vendedor', ...comprador }), pedir(m, { kit: 'vendedor', ...comprador })]);
  assert.ok(r.some((x) => x.status === 200) && r.every((x) => x.status === 200 || x.status === 409), r.map((x) => x.status).join());
  assert.equal(m.cobrancas.size, 1);
  // enquanto a primeira ainda está criando a cobrança, a segunda recebe o pedido de espera
  const lento = mundo();
  const falso = lento.asaasFetch;
  let soltar;
  const porta = new Promise((ok) => (soltar = ok));
  lento.asaasFetch = async (...a) => { await porta; return falso(...a); };
  const primeira = pedir(lento, { kit: 'vendedor', ...comprador });
  await new Promise((ok) => setTimeout(ok, 50));
  assert.equal((await pedir(lento, { kit: 'vendedor', ...comprador })).status, 409);
  soltar();
  assert.equal((await primeira).status, 200);
  assert.equal(lento.cobrancas.size, 1);
});

test('falha no Asaas libera a trava e permite tentar de novo', async () => {
  const m = mundo();
  m.asaasForaDoAr = true;
  assert.equal((await pedir(m, { kit: 'vendedor', ...comprador })).status, 502);
  m.asaasForaDoAr = false;
  await novo(m);
});

test('compra desligada, sem fila, origem de fora, dados ruins e limite por rede', async () => {
  for (const extra of [{ COMPRA_SKILLS: '0' }, { ASAAS_API_KEY: undefined }]) {
    assert.equal((await pedir(mundo(extra), { kit: 'vendedor', ...comprador })).status, 503);
  }
  const semFila = mundo();
  delete semFila.env.PEDIDOS;
  assert.equal((await pedir(semFila, { kit: 'vendedor', ...comprador })).status, 503);
  const m = mundo();
  assert.equal((await pedir(m, { kit: 'vendedor', ...comprador }, { Origin: 'https://outro.site' })).status, 403);
  for (const ruim of [{ kit: 'nao-existe' }, { kit: 'vendedor', cpf: '111.111.111-11' }, { kit: 'vendedor', email: 'x@y' }, { kit: 'vendedor', nome: 'Maria' }]) {
    assert.equal((await pedir(m, { ...comprador, ...ruim })).status, 400);
  }
  assert.equal(m.cobrancas.size, 0);
  const l = mundo({ LIM_PEDIDOS: '3' });
  const st = [];
  for (let i = 0; i < 5; i++) st.push((await pedir(l, { kit: 'nao-existe' }, { 'CF-Connecting-IP': '9.9.9.9' })).status);
  assert.deepEqual(st, [400, 400, 400, 429, 429]);
});

// padrão de e-mails dos produtos (orquestracao/padroes/emails-padrao.md)
test('e-mail segue o padrão da casa', () => {
  const r = montarRecibo({ kit: 'Kit Vendedor Online', centavos: 2990, pedido: crypto.randomUUID(), url: O + '/skills/pedido/x', pagoEm: '2026-12-28' });
  const tudo = r.assunto + r.html + r.texto;
  assert.doesNotMatch(tudo, /dia\(s\)|—|\p{Extended_Pictographic}(?<!©)|gradient|letter-spacing|→|➜/u);
  assert.doesNotMatch(r.assunto, /!/);
  assert.match(r.html, /<html lang="pt-BR">/);
  assert.match(r.html, /width="600"/);
  assert.match(r.html, /content="light"/);
  assert.doesNotMatch(r.html, /<style|class=/);
  assert.equal((r.html.match(/<a /g) || []).length, 1, 'um botão só');
  assert.ok(r.html.includes('icone-192.png') && r.html.includes('DC Solutions'));
  assert.ok(r.html.includes(`© ${new Date().getFullYear()}`));
  assert.match(tudo, /R\$ 29,90/);
  assert.match(tudo, /reembolso em até 7 dias/);
  assert.doesNotMatch(tudo, PROIBIDO);
});

test('páginas públicas: sem endereço, telefone ou link de fatura', async () => {
  const m = mundo();
  for (const [abre, p] of [...['/', '/privacy', '/terms'].map((p) => [ir, p]), ...['/', '/condicoes', ...Object.keys(KITS).map((k) => '/' + k)].map((p) => [loja, p])]) {
    const r = await abre(m, p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(await r.text(), /Jo[aã]o Pereira|invoiceUrl|asaas\.com\/i\//i, p);
  }
});

test('pedido que não libera o arquivo não promete download nem e-mail', async () => {
  for (const status of ['REFUNDED', 'CHARGEBACK_REQUESTED', 'OVERDUE']) {
    const m = mundo();
    const { url, cobranca } = await novo(m);
    cobranca.status = status;
    const html = await (await ir(m, url)).text();
    assert.doesNotMatch(html, /baixa o arquivo|vai para o seu e-mail|Guarde o link/, status);
    assert.match(html, /contato@dcsolutions\.app/, status);
  }
});

test('erro de dado diz o campo e o que está errado', async () => {
  const m = mundo();
  const erro = async (extra) => (await pedir(m, { kit: 'vendedor', ...comprador, ...extra })).json();
  assert.equal((await erro({ nome: 'Maria' })).campo, 'nome');
  assert.equal((await erro({ nome: 'Padaria', cpf: '112223330001' })).campo, 'cpf'); // CNPJ incompleto com razão social
  assert.equal((await erro({ email: 'x@y' })).campo, 'email');
  assert.match((await erro({ cpf: '123' })).erro, /11 números e o CNPJ tem 14\. Você informou 3/);
  assert.match((await erro({ cpf: '63.680.570/0001-91' })).erro, /Esse CNPJ não é válido/);
  assert.equal((await erro({ cpf: '111.111.111-11' })).campo, 'cpf');
});

test('rodapé em português lista os kits e /about cita os kits', async () => {
  const m = mundo();
  const rodape = (await (await loja(m, '/')).text()).split('<footer')[1];
  for (const k of Object.keys(KITS)) assert.ok(rodape.includes(`href="${L}/${k}"`), k);
  assert.doesNotMatch(rodape, /Fotos ilustrativas/);
  assert.match(await (await ir(m, '/about')).text(), /href="https:\/\/skills\.dcsolutions\.app\/"/);
});

test('compra com CNPJ e razão social', async () => {
  const m = mundo();
  const r = await pedir(m, { kit: 'vendedor', nome: 'Empresa', email: comprador.email, cpf: '63.680.570/0001-90' });
  assert.equal(r.status, 200);
  assert.equal([...m.clientes.values()][0].cpfCnpj, '63680570000190');
});

test('os 11 PDFs: nome sem acento no download, só depois de pago', async () => {
  const slugs = Object.keys(KITS);
  assert.deepEqual(slugs.sort(), ['animacao', 'atendimento', 'criacao', 'emprego', 'equipe', 'estilos', 'habito', 'pacote', 'personagem', 'professor', 'vendedor']);
  for (const k of slugs) {
    const m = mundo();
    const r = await pedir(m, { kit: k, ...comprador });
    const { url } = await r.json();
    await semPdf(m, url);
    [...m.cobrancas.values()][0].status = 'RECEIVED';
    const pdf = await ir(m, url + '/pdf');
    assert.equal(pdf.status, 200, k);
    const nome = /filename="([^"]+)"/.exec(pdf.headers.get('content-disposition'))[1];
    assert.match(nome, /^[A-Za-z0-9-]+\.pdf$/, k);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF', k);
  }
});

test('quantidades saem do catálogo: 9 kits, 60 skills, 2 pacotes', async () => {
  const kits = lerKits(RAIZ);
  assert.deepEqual(totais(kits), { kits: 9, skills: 60 });
  const pacotes = kits.filter((k) => k.kits);
  assert.deepEqual(pacotes.map((p) => [p.slug, p.skills.length]), [['pacote', 30], ['criacao', 36]]);
  for (const p of pacotes) {
    assert.deepEqual(p.skills.map((s) => s.id).sort(), p.kits.flatMap((id) => kits.find((k) => k.id === id).skills.map((s) => s.id)).sort(), p.id);
  }
  const m = mundo();
  for (const [abre, p] of [[ir, '/'], [loja, '/'], [ir, '/llms.txt']]) {
    const t = await (await abre(m, p)).text();
    assert.match(t, /60 skills/, p);
  }
  for (const [abre, p] of [[ir, '/'], [ir, '/about'], [ir, '/privacy'], [ir, '/terms'], [ir, '/llms.txt'], [loja, '/'], [loja, '/condicoes']]) {
    assert.doesNotMatch(await (await abre(m, p)).text(), /\b16 skills|\b4 kits|for Claude|Abra no Claude/i, p);
  }
  assert.match(fs.readFileSync(path.join(RAIZ, 'PRODUCT.md'), 'utf8'), /9 kits with 60 skills plus two bundles/);
});

test('vídeo e gerador: avisos nas páginas certas e nada de teste em outras IAs nos kits de criação', async () => {
  const m = mundo();
  for (const p of ['animacao', 'pacote', 'criacao']) assert.match(await (await loja(m, '/' + p)).text(), /use Chrome ou Edge no computador/, p);
  for (const p of ['animacao', 'estilos', 'equipe', 'personagem', 'habito', 'criacao']) {
    const t = await (await loja(m, '/' + p)).text();
    assert.doesNotMatch(t, /testad[ao]s? (no|na|em) (ChatGPT|Gemini|Claude|outras IAs)/i, p);
  }
});

test('pacote instalável: só no pedido pago, o do kit certo, e a venda não promete instalação', async () => {
  const origem = process.env.SKILLS_ZIP_DIR || '/srv/agentes/shared/orquestracao/dcsolutions/skills-vitrine-9kits/instalaveis';
  const ids = { vendedor: 'vendedor', atendimento: 'whatsapp', emprego: 'emprego', professor: 'professor', animacao: 'animacao', estilos: 'estilos', equipe: 'equipe', personagem: 'personagem', habito: 'habito', pacote: 'combo', criacao: 'criacao' };
  for (const [kit, id] of Object.entries(ids)) {
    const m = mundo();
    const r = await pedir(m, { kit, ...comprador });
    const { url } = await r.json();
    await semPdf(m, url);
    assert.doesNotMatch(await (await ir(m, url)).text(), /\/zip|Como usar as skills/, 'pendente');
    [...m.cobrancas.values()][0].status = 'RECEIVED';
    const html = await (await ir(m, url)).text();
    assert.match(html, /Baixar as skills \(\.zip\)/);
    assert.match(html, /um por um/);
    assert.match(html, /Como usar as skills na sua IA/);
    assert.doesNotMatch(html, /Claude/);
    const z = await ir(m, url + '/zip');
    assert.equal(z.status, 200, kit);
    assert.equal(z.headers.get('content-type'), 'application/zip');
    assert.match(z.headers.get('cache-control'), /no-store/);
    assert.match(z.headers.get('content-disposition'), /filename="[A-Za-z0-9-]+-skills\.zip"/);
    assert.ok(Buffer.from(await z.arrayBuffer()).equals(fs.readFileSync(path.join(origem, id + '.zip'))), kit);
    const venda = await (await loja(m, '/' + kit)).text();
    assert.doesNotMatch(venda, /\binstal(?:ar|e)\b/i, kit);
    assert.match(venda, /<div class="sk-exemplo">/, 'exemplo inteiro: ' + kit);
  }
});

test('vídeo do kit de vídeo: toca só a pedido, CSP libera e o servidor atende Range', async () => {
  const m = mundo();
  const r = await loja(m, '/animacao');
  const html = await r.text();
  assert.match(r.headers.get('Content-Security-Policy'), /media-src 'self'/);
  const video = /<video [^>]*>/.exec(html)[0];
  assert.match(video, /controls playsinline preload="metadata"/);
  assert.doesNotMatch(video, /autoplay/);
  assert.match(html, /vozinha de desenho, sem palavras/);
  assert.doesNotMatch(html, /sem som|\b3D\b|voz humana/i);
  const src = /<source src="([^"]+)"/.exec(html)[1];
  const inteiro = await ir(m, src);
  const n = (await inteiro.arrayBuffer()).byteLength;
  assert.equal(inteiro.headers.get('Accept-Ranges'), 'bytes');
  for (const [range, ini, fim] of [['bytes=0-1', 0, 1], ['bytes=100-', 100, n - 1], ['bytes=-50', n - 50, n - 1]]) {
    const p = await ir(m, src, { headers: { Range: range } });
    assert.equal(p.status, 206);
    assert.equal(p.headers.get('Content-Range'), `bytes ${ini}-${fim}/${n}`);
    assert.equal((await p.arrayBuffer()).byteLength, fim - ini + 1);
  }
  assert.equal((await ir(m, src, { headers: { Range: `bytes=${n}-` } })).status, 416);
});

const PAGINAS = ['', 'condicoes', ...Object.keys(KITS), ...(BUILD.compra ? Object.keys(KITS).map((k) => 'comprar/' + k) : [])];

test('loja no endereço próprio: caminhos curtos, endereços antigos redirecionam em 1 salto', async () => {
  const m = mundo();
  for (const p of PAGINAS) {
    const r = await loja(m, '/' + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('Content-Security-Policy'), /default-src/);
    assert.doesNotMatch(await r.text(), /href="\/skills/, p);
    for (const antigo of ['/skills' + (p ? '/' + p : ''), '/skills/' + p + (p ? '.html' : '')]) {
      for (const abre of [ir, loja]) {
        const x = await abre(m, antigo + '?utm_source=a');
        assert.equal(x.status, 301, antigo);
        assert.equal(x.headers.get('Location'), `${L}/${p}?utm_source=a`, antigo);
      }
    }
  }
  assert.equal((await loja(m, '/vendedor/')).headers.get('Location'), L + '/vendedor');
  for (const p of ['/nao-existe', '/skills/_pedido', '/_pedido', '/vendedor.pdf', '/blog/', '/worker/skills-dados.js', '/constructor']) assert.equal((await loja(m, p)).status, 404, p);
  assert.equal((await ir(m, '/skills/_404')).status, 404);
  assert.match(await (await loja(m, '/robots.txt')).text(), /Sitemap: https:\/\/skills\.dcsolutions\.app\/sitemap\.xml/);
  const mapa = await (await loja(m, '/sitemap.xml')).text();
  assert.ok(mapa.includes(`<loc>${L}/vendedor</loc>`));
  assert.ok(!(await (await ir(m, '/sitemap.xml')).text()).includes('/skills'));
  assert.equal((await loja(m, '/privacy')).headers.get('Location'), O + '/privacy');
});

test('aviso do Asaas e links de pedido antigos: respondem nos dois endereços, sem redirecionamento', async () => {
  const m = mundo();
  const { url, cobranca, uuid } = await novo(m);
  cobranca.status = 'RECEIVED';
  assert.equal(new URL(url, O).origin, O);
  for (const abre of [ir, loja]) {
    const caminho = new URL(url, O).pathname;
    assert.equal((await abre(m, caminho)).status, 200);
    assert.equal((await abre(m, caminho + '/status')).status, 200);
    assert.equal((await abre(m, caminho + '/pdf')).status, 200);
    assert.equal((await abre(m, caminho + '/zip')).status, 200);
    const a = await abre(m, '/api/skills/asaas', { method: 'POST', headers: { 'asaas-access-token': 'token-de-teste' }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { externalReference: 'dcskills:' + uuid } }) });
    assert.equal(a.status, 200);
  }
  const r = await loja(m, '/api/skills/pedido', { method: 'POST', headers: { Origin: L, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.9.9.9' }, body: JSON.stringify({ kit: 'emprego', ...comprador }) });
  assert.equal(r.status, 200);
  assert.match((await r.json()).url, /^\/skills\/pedido\//);
});

test('gatilhos só os verdadeiros, conta do pacote pelo catálogo e galeria completa', async () => {
  // o preço está escrito nas fotos dos pacotes: se mudar, as fotos precisam ser refeitas
  for (const k of Object.keys(KITS)) assert.equal(KITS[k].centavos, ['pacote', 'criacao'].includes(k) ? 7990 : 2990, k);
  const galeria = JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/skills/galeria.json'), 'utf8'));
  const m = mundo();
  for (const p of ['', ...Object.keys(KITS)]) {
    const html = await (await loja(m, '/' + p)).text();
    const corpo = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    assert.doesNotMatch(corpo, /estrela|avalia[çc][õo]es de clientes|vendidos|restam|últimas unidades|só hoje|por tempo limitado|<del>|<s>|line-through/i, p);
    for (const f of p ? galeria[p] : []) assert.ok(corpo.includes(`fotos/${p}/${f.arquivo}?v=`), p + '/' + f.arquivo);
    for (const [, src] of html.matchAll(/(?:src|content)="(?:https:\/\/skills\.dcsolutions\.app)?(\/assets\/[^"?\s]+)/g)) assert.equal((await loja(m, src)).status, 200, src);
  }
  const inicio = await (await loja(m, '/')).text();
  assert.equal([...inicio.matchAll(/R\$&nbsp;149,50\. No pacote, <b>R\$&nbsp;69,60 a menos \(46%\)/g)].length, 2);
  assert.equal([...inicio.matchAll(/R\$&nbsp;15,98/g)].length, 2);
});

test('início por seções (sem seção vazia) e um bloco por skill, com imagem, na página de cada kit', () => {
  const kits = lerKits(RAIZ);
  const secoes = porSecao(kits);
  const inicio = fs.readFileSync(path.join(RAIZ, 'dist/skills.html'), 'utf8');
  assert.deepEqual([...inicio.matchAll(/class="lj-grupo" id="([a-z]+)"/g)].map((m) => m[1]), secoes.map((s) => s.id));
  assert.deepEqual(secoes.map((s) => s.id), ['video', 'personagem', 'apps', 'negocios', 'carreira', 'pacotes']);
  for (const k of kits) {
    const html = fs.readFileSync(path.join(RAIZ, 'dist/skills', k.slug + '.html'), 'utf8');
    const blocos = [...html.matchAll(/<li class="lj-skill[^"]*"><img [^>]*loading="lazy"/g)];
    assert.equal(blocos.length, k.skills.length, k.slug);
  }
  assert.throws(() => porSecao([{ id: 'x', secao: 'outra' }]), /sem seção/);
});

test('faixa do pacote: a imagem acompanha os pacotes oferecidos, com versão própria para celular', async () => {
  const m = mundo();
  for (const [slug, n] of [['animacao', 'd'], ['vendedor', 'b'], ['personagem', 'c']]) {
    const faixa = /<section class="lj-leve">[\s\S]*?<\/section>/.exec(await (await loja(m, '/' + slug)).text())[0];
    assert.match(faixa, new RegExp(`<source media="\\(max-width: 760px\\)" srcset="[^"]*banner-${n}\\.fone\\.webp`), slug);
    assert.match(faixa, new RegExp(`src="[^"]*banner-${n}\\.webp`), slug);
  }
});

test('SEO da loja (#2338): título e descrição únicos, dados estruturados, llms.txt e chave do IndexNow', async () => {
  const seo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/skills/seo.json'), 'utf8'));
  assert.deepEqual(Object.keys(seo).sort(), ['', ...Object.keys(KITS)].sort());
  const m = mundo();
  const attr = (s) => s.replace(/&/g, '&amp;');
  for (const [p, s] of Object.entries(seo)) {
    const html = await (await loja(m, '/' + p)).text();
    const descricao = BUILD.cartao ? s.descricao.replace('pagamento único por Pix', 'pagamento único, por Pix ou cartão') : s.descricao;
    for (const t of [`<title>${attr(s.titulo)}</title>`, `name="description" content="${attr(descricao)}"`, `property="og:title" content="${attr(s.titulo)}"`, `property="og:description" content="${attr(descricao)}"`, `<p class="lj-busca">${s.linha}</p>`]) assert.ok(html.includes(t), p + ': ' + t);
    if (p) assert.ok(s.descricao.includes(reais(KITS[p].centavos)), 'preço da descrição: ' + p);
    const dados = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((x) => JSON.parse(x[1]));
    assert.deepEqual(dados.map((d) => d['@type']), p ? ['Product', 'BreadcrumbList'] : ['WebSite', 'Organization', 'ItemList'], p);
    if (p) assert.equal(dados[0].offers.hasMerchantReturnPolicy.merchantReturnDays, 7);
    assert.doesNotMatch(JSON.stringify(dados), /aggregateRating|review/i);
  }
  const r = await loja(m, '/llms.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('Content-Type'), /^text\/plain; charset=utf-8/);
  const txt = await r.text();
  for (const k of Object.keys(KITS)) assert.ok(txt.includes(`(${L}/${k}): ${reais(KITS[k].centavos)}`), k);
  assert.doesNotMatch(txt, /crian[çc]a|infantil/i);
  assert.equal((await loja(m, '/8a85d1fa6de1961caec4e6d27adba135.txt')).status, 200);
});

test('guias (#2338): índice e 8 guias prontos, no sitemap e nos llms.txt, com links que existem', async () => {
  const { GUIAS } = await import('../ferramentas/skills.mjs');
  assert.equal(GUIAS.guias.length, 8);
  const ler = (p) => fs.readFileSync(new URL('../dist/' + p, import.meta.url), 'utf8');
  const mapa = ler('skills/_sitemap.xml');
  const slugs = new Set(GUIAS.guias.map((g) => g.slug));
  const paginas = [['guias', ler('skills/guias.html')], ...GUIAS.guias.map((g) => [`guias/${g.slug}`, ler(`skills/guias/${g.slug}.html`)])];
  for (const [url, html] of paginas) {
    assert.ok(mapa.includes(`/${url}</loc>`), url);
    assert.ok(ler('skills/_llms.txt').includes('/guias/'));
    assert.equal((html.match(/<h1>/g) || []).length, 1, url);
    assert.doesNotMatch(html, /infantil|crian[çc]a/i, url);
    assert.doesNotMatch(html, /AggregateRating|"Review"/, url);
    for (const [, s] of html.matchAll(/href="\/guias\/([a-z-]+)"/g)) assert.ok(slugs.has(s), `${url} -> ${s}`);
    for (const [, j] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(j);
  }
  for (const g of GUIAS.guias) {
    assert.ok(ler('llms.txt').includes(`/guias/${g.slug}`), g.slug);
    assert.equal(g.relacionados.length, 2, g.slug);
    assert.ok(g.relacionados.every((r) => slugs.has(r) && r !== g.slug), g.slug);
  }
});

test('skill grátis (#2338): página, download igual ao arquivo, e nenhum link interno do guia dá 404', async () => {
  const m = mundo();
  const fonte = fs.readFileSync(new URL('../content/skills/gratis/ata-de-reuniao/SKILL.md', import.meta.url));
  const pagina = await loja(m, '/gratis/ata-de-reuniao');
  assert.equal(pagina.status, 200);
  assert.match(await pagina.text(), /MIT License/);
  const arq = await loja(m, '/gratis/ata-de-reuniao/SKILL.md');
  assert.equal(arq.status, 200);
  assert.match(arq.headers.get('Content-Disposition'), /attachment; filename="SKILL.md"/);
  assert.deepEqual(Buffer.from(await arq.arrayBuffer()), fonte);
  const guia = await (await loja(m, '/guias/melhores-skills')).text();
  assert.doesNotMatch(guia, /github\.com\/Corttezz/);
  assert.match(guia, /href="\/gratis\/ata-de-reuniao"/);
  for (const [, h] of guia.matchAll(/<a [^>]*href="(\/[^"#?]*)/g)) assert.equal((await loja(m, h)).status, 200, h);
  assert.ok(fs.readFileSync(new URL('../dist/skills/_sitemap.xml', import.meta.url), 'utf8').includes('/gratis/ata-de-reuniao</loc>'));
});

// ---- cartão de crédito (#2163, critério 8) ----

const CARTAO = { titular: 'MARIA DE TESTE', numero: '4539 6560 4839 2220', validade: '12/35', cvv: '737' };
const DADOS = { cep: '01310-100', numeroEndereco: '100', telefone: '(11) 98888-7777' };
const SEGREDOS = /4539\s?6560\s?4839\s?2220|4539656048392220|\b737\b|MARIA DE TESTE|01310-?100|98888-?7777/;
const comCartao = (titular = CARTAO.titular, extra = {}, envio = crypto.randomUUID()) => ({ kit: 'vendedor', ...comprador, meio: 'cartao', envio, cartao: { ...CARTAO, titular, ...extra }, ...DADOS });
const pagarCartao = async (m, titular, extra, envio) => {
  const r = await pedir(m, comCartao(titular, extra, envio));
  return { status: r.status, ...(await r.json()) };
};
const cobrancas = (m) => [...m.cobrancas.values()];
const posts = (m) => m.chamadas.filter((c) => c === 'POST /payments').length;
// junta tudo o que o Worker escreveu no log durante a chamada
async function comLog(fn) {
  const antes = console.log, erro = console.error, linhas = [];
  console.log = console.error = (...a) => linhas.push(a.map(String).join(' '));
  try { await fn(); } finally { console.log = antes; console.error = erro; }
  return linhas.join('\n');
}

test('cartão aprovado: à vista, preço do servidor, IP do comprador, baixa só com a cobrança confirmada', async () => {
  const m = mundo();
  let r;
  const log = await comLog(async () => { r = await pedir(m, { ...comCartao(), value: 1, installmentCount: 12 }, { 'CF-Connecting-IP': '203.0.113.9' }); });
  assert.equal(r.status, 200);
  const { url } = await r.json();
  const [c] = cobrancas(m);
  assert.equal(c.billingType, 'CREDIT_CARD');
  assert.equal(Math.round(c.value * 100), KITS.vendedor.centavos);
  assert.ok(!('installmentCount' in c));
  assert.equal(m.cartoes[0].remoteIp, '203.0.113.9');
  assert.deepEqual(m.cartoes[0].creditCard, { holderName: 'MARIA DE TESTE', number: '4539656048392220', expiryMonth: '12', expiryYear: '2035', ccv: '737' });
  assert.equal(m.cartoes[0].creditCardHolderInfo.postalCode, '01310100');
  assert.equal(await estado(m, url), 'pago');
  assert.equal((await ir(m, url + '/pdf')).status, 200);
  const html = await (await ir(m, url)).text();
  await aviso(m, c.externalReference);
  await aviso(m, c.externalReference);
  await m.alarme();
  assert.equal(m.emails.length, 1);
  assert.match(m.emails[0].text, /por cartão de crédito/);
  for (const [onde, t] of [['fila', JSON.stringify([...m.armazenamento.dados])], ['url', url], ['página', html], ['e-mail', JSON.stringify(m.emails)], ['log', log], ['cobrança', JSON.stringify(c)]]) assert.doesNotMatch(t, SEGREDOS, onde);
});

test('cartão recusado: mensagem genérica, nada liberado, pode tentar de novo', async () => {
  const m = mundo();
  let r;
  const log = await comLog(async () => { r = await pagarCartao(m, 'CLIENTE RECUSADO'); });
  assert.equal(r.status, 402);
  assert.match(r.erro, /não foi aprovado/);
  assert.doesNotMatch(JSON.stringify(r) + log, /Saldo|autorizada|4539/);
  assert.equal(r.url, undefined);
  assert.equal(cobrancas(m).length, 0);
  assert.equal((await pagarCartao(m)).status, 200);
});

for (const [titular, esperado] of [['EM ANALISE', 'em_analise'], ['FOI REPROVADO', 'recusado']]) {
  test(`cartão ${esperado}: sem PDF e sem e-mail`, async () => {
    const m = mundo();
    const r = await pagarCartao(m, titular);
    assert.equal(r.status, 200);
    assert.equal(await estado(m, r.url), esperado);
    await semPdf(m, r.url);
    await aviso(m, cobrancas(m)[0].externalReference);
    await m.alarme();
    assert.equal(m.emails.length, 0);
    const html = await (await ir(m, r.url)).text();
    assert.doesNotMatch(html, /QR Code|copia e cola/);
    assert.doesNotMatch(html, PROIBIDO);
    assert.ok(!m.chamadas.some((c) => c.includes('pixQrCode')));
  });
}

test('cartão em análise não deixa pagar de novo; aprovado depois, libera e manda um e-mail', async () => {
  const m = mundo();
  const envio = crypto.randomUUID();
  const a = await pagarCartao(m, 'EM ANALISE', {}, envio);
  assert.equal((await pagarCartao(m, 'EM ANALISE', {}, envio)).url, a.url, 'mesma tela volta ao pedido');
  const outro = await pagarCartao(m);
  assert.equal(outro.status, 409);
  assert.equal(outro.url, undefined, 'outra tela não recebe o link do pedido');
  const pix = await pedir(m, { kit: 'vendedor', ...comprador });
  assert.equal(pix.status, 409);
  assert.equal(posts(m), 1);
  cobrancas(m)[0].status = 'CONFIRMED';
  await aviso(m, cobrancas(m)[0].externalReference);
  await m.alarme();
  assert.equal(m.emails.length, 1);
  assert.equal(await estado(m, a.url), 'pago');
});

test('tempo esgotado com a cobrança criada: consulta e segue no mesmo pedido, sem cobrar de novo', async () => {
  const m = mundo();
  const r = await pagarCartao(m, 'SEM RESPOSTA');
  assert.equal(r.status, 200);
  assert.equal(await estado(m, r.url), 'pago');
  assert.equal(posts(m), 1);
});

test('tempo esgotado sem cobrança: reserva fica; só depois da espera e de nova consulta deixa tentar', async () => {
  const m = mundo();
  const envio = crypto.randomUUID();
  const a = await pagarCartao(m, 'SEM RESPOSTA NADA', {}, envio);
  assert.equal(a.status, 502);
  assert.match(a.erro, /Não pague de novo agora/);
  assert.ok(a.pedido);
  assert.equal(await estado(m, a.pedido), 'conferindo');
  await semPdf(m, a.pedido);
  // logo em seguida conta como em andamento; depois disso, como sem resposta
  assert.equal((await pagarCartao(m)).status, 409);
  const envelhecer = (min) => { for (const [k, v] of m.armazenamento.dados) if (/^[pd]:/.test(k)) m.armazenamento.dados.set(k, { ...v, criado: v.criado - min * 60000 }); };
  envelhecer(2);
  assert.equal((await pagarCartao(m)).status, 502);
  assert.equal((await pedir(m, { kit: 'vendedor', ...comprador })).status, 502);
  assert.equal(posts(m), 1);
  envelhecer(4);
  assert.equal((await pagarCartao(m)).status, 200);
  assert.equal(posts(m), 2);
});

test('clique duplo no cartão: uma cobrança só', async () => {
  const m = mundo();
  const falso = m.asaasFetch;
  let soltar;
  const porta = new Promise((ok) => (soltar = ok));
  m.asaasFetch = async (...a) => { await porta; return falso(...a); };
  const corpo = comCartao();
  const um = pedir(m, corpo);
  await new Promise((ok) => setTimeout(ok, 50));
  assert.equal((await pedir(m, corpo)).status, 409);
  soltar();
  assert.equal((await um).status, 200);
  assert.equal(posts(m), 1);
});

test('estorno de compra no cartão desativa o download', async () => {
  const m = mundo();
  const r = await pagarCartao(m);
  cobrancas(m)[0].status = 'REFUNDED';
  assert.equal(await estado(m, r.url), 'estornado');
  await semPdf(m, r.url);
});

test('Pix aberto e depois cartão: o Pix é cancelado antes, o link é o mesmo e só um meio fica de pé', async () => {
  const m = mundo();
  const pix = await novo(m);
  const r = await pagarCartao(m);
  assert.equal(r.status, 200);
  assert.equal(r.url, pix.url);
  const [a, b] = cobrancas(m);
  assert.equal(a.deleted, true);
  assert.equal(b.billingType, 'CREDIT_CARD');
  assert.equal(b.externalReference, a.externalReference);
  assert.ok(m.chamadas.indexOf('DELETE /payments/' + a.id) < m.chamadas.lastIndexOf('POST /payments'));
  assert.equal(await estado(m, r.url), 'pago');
});

test('Pix aberto e cartão recusado: avisa que o Pix foi cancelado; novo Pix funciona', async () => {
  const m = mundo();
  await novo(m);
  const r = await pagarCartao(m, 'CLIENTE RECUSADO');
  assert.equal(r.status, 402);
  assert.match(r.erro, /Pix que estava aberto foi cancelado/);
  const de_novo = await novo(m);
  assert.equal(de_novo.cobranca.billingType, 'PIX');
  assert.equal(de_novo.cobranca.deleted, false);
});

test('Pix pago e ainda sem recibo: o cartão da mesma compra não cobra de novo', async () => {
  const m = mundo();
  const pix = await novo(m);
  pix.cobranca.status = 'RECEIVED';
  const r = await pagarCartao(m);
  assert.equal(r.status, 409);
  assert.equal(posts(m), 1);
  assert.equal(pix.cobranca.deleted, false);
});

test('Pix pago e com o recibo enviado: o cartão da mesma compra responde 409, sem cobrança nova', async () => {
  const m = mundo();
  const pix = await novo(m);
  pix.cobranca.status = 'RECEIVED';
  await aviso(m, pix.cobranca.externalReference);
  assert.equal(m.emails.length, BUILD.email ? 1 : 0);
  const r = await pagarCartao(m);
  assert.equal(r.status, 409);
  assert.match(r.erro, /Já há um pagamento deste kit/);
  assert.equal(posts(m), 1);
  // passado o prazo, é uma compra nova
  for (const [k, v] of m.armazenamento.dados) {
    if (k.startsWith('f:')) m.armazenamento.dados.set(k, { ...v, em: v.em - 11 * 60000 });
    if (k.startsWith('d:')) m.armazenamento.dados.delete(k);
  }
  assert.equal((await pagarCartao(m)).status, 200);
  assert.equal(posts(m), 2);
});

for (const [nome, comAviso] of [['com o recibo enviado', true], ['sem o aviso do Asaas', false]]) {
  test(`Pix pago ${nome}, outro Pix gerado e depois cartão: não cobra de novo`, async () => {
    const m = mundo();
    const pix = await novo(m);
    pix.cobranca.status = 'RECEIVED';
    if (comAviso) await aviso(m, pix.cobranca.externalReference);
    const outro = await novo(m);
    assert.equal((await pagarCartao(m)).status, 409);
    assert.equal(posts(m), 2);
    assert.equal(outro.cobranca.deleted, false);
  });
}

test('Pix pago e estornado, outro Pix aberto e depois cartão: cancela o Pix e cobra o cartão, sem mensagem de "em andamento"', async () => {
  const m = mundo();
  const pix = await novo(m);
  pix.cobranca.status = 'RECEIVED';
  await aviso(m, pix.cobranca.externalReference);
  const outro = await novo(m);
  pix.cobranca.status = 'REFUNDED';
  const r = await pagarCartao(m);
  assert.equal(r.status, 200, r.erro);
  assert.equal(r.url, outro.url);
  assert.equal(outro.cobranca.deleted, true);
  assert.equal(posts(m), 3);
});

test('Pix pago no instante da troca para cartão: avisa que pode já ter sido pago, sem culpar os dados', async () => {
  const m = mundo();
  await novo(m);
  const falso = m.asaasFetch;
  m.asaasFetch = async (u, i) => (i.method === 'DELETE' ? new Response(JSON.stringify({ errors: [{ code: 'invalid_action' }] }), { status: 400 }) : falso(u, i));
  const r = await pagarCartao(m);
  assert.equal(r.status, 409);
  assert.match(r.erro, /pode já ter sido pago/);
  assert.doesNotMatch(r.erro, /dados|CPF/);
  assert.equal(posts(m), 1);
});

test('cartão sem resposta e nova tentativa na mesma página: o link do pedido continua', async () => {
  const m = mundo();
  const envio = crypto.randomUUID();
  const a = await pagarCartao(m, 'SEM RESPOSTA NADA', {}, envio);
  const b = await pagarCartao(m, 'SEM RESPOSTA NADA', {}, envio);
  assert.equal(b.status, 409);
  assert.equal(b.pedido, a.pedido);
  assert.equal((await pagarCartao(m)).pedido, undefined);
  assert.equal(posts(m), 1);
});

test('tentativas repetidas de cartão são barradas por endereço e no total de recusas', async () => {
  const m = mundo({ LIM_CARTAO: undefined, LIM_RECUSAS: undefined });
  const de = (ip) => pedir(m, comCartao('CLIENTE RECUSADO'), { 'CF-Connecting-IP': ip });
  const st = [];
  for (let i = 0; i < 6; i++) st.push((await de('198.51.100.7')).status);
  assert.deepEqual(st, [402, 402, 402, 402, 402, 429]);
  for (let i = 0; i < 25; i++) assert.equal((await de('198.51.101.' + i)).status, 402);
  assert.equal((await de('198.51.102.1')).status, 429);
  assert.doesNotMatch(JSON.stringify([...m.armazenamento.dados]), /198\.51/);
  assert.equal((await pedir(m, { kit: 'vendedor', ...comprador })).status, 200, 'o Pix segue');
});

test('dados do cartão errados: diz o campo sem repetir o valor e não chama o Asaas', async () => {
  const m = mundo();
  for (const [campo, extra, dados] of [['cartao-numero', { numero: '4539 6560 4839 2221' }], ['cartao-validade', { validade: '01/20' }], ['cartao-cvv', { cvv: '1' }], ['cartao-titular', { titular: '4539' }], ['cep', {}, { cep: '1' }], ['numero-endereco', {}, { numeroEndereco: '' }], ['telefone', {}, { telefone: '1' }]]) {
    const r = await pedir(m, { ...comCartao(CARTAO.titular, extra), ...dados });
    assert.equal(r.status, 400, campo);
    const j = await r.json();
    assert.equal(j.campo, campo);
    assert.doesNotMatch(JSON.stringify(j), SEGREDOS);
  }
  assert.equal(m.chamadas.length, 0);
});

test('cartão desligado: recusa o cartão e o Pix segue igual', async () => {
  const m = mundo({ CARTAO_SKILLS: '0' });
  assert.equal((await pagarCartao(m)).status, 503);
  assert.equal(m.chamadas.length, 0);
  assert.equal((await novo(m)).cobranca.billingType, 'PIX');
});

test('formulário: cartão sem name, nada no armazenamento do navegador e CSP sem terceiros na compra e no pedido', { skip: !(BUILD.compra && BUILD.cartao) && 'build sem cartão' }, async () => {
  const m = mundo();
  const r = await loja(m, '/comprar/vendedor');
  const html = await r.text();
  for (const id of ['cartao-numero', 'cartao-validade', 'cartao-cvv', 'cartao-titular']) {
    const input = new RegExp(`<input id="${id}"[^>]*>`).exec(html)[0];
    assert.doesNotMatch(input, /\bname=/, id);
  }
  assert.match(html, /value="cartao"/);
  assert.doesNotMatch(html, /<script[^>]+src=|googletagmanager|clarity\.ms/);
  assert.doesNotMatch(html, /localStorage|sessionStorage|document\.cookie/);
  const pix = await novo(m);
  for (const x of [r, await ir(m, pix.url), await ir(m, pix.url + '/status')]) {
    const csp = x.headers.get('Content-Security-Policy');
    assert.match(csp, /connect-src 'self';/);
    assert.doesNotMatch(csp, /https:\/\//);
  }
  assert.match((await loja(m, '/vendedor')).headers.get('Content-Security-Policy'), /googletagmanager/);
});

test('textos: com cartão, a loja e as páginas do site dizem Pix ou cartão', { skip: !BUILD.cartao && 'build sem cartão' }, async () => {
  const m = mundo();
  for (const [abre, p] of [[loja, '/'], [loja, '/vendedor'], [loja, '/condicoes'], [loja, '/llms.txt'], [ir, '/llms.txt'], [ir, '/terms'], [ir, '/privacy']]) {
    const t = await (await abre(m, p)).text();
    assert.match(t, /Pix ou (no )?cartão|Pix or credit card|cartão de crédito/i, p);
    assert.doesNotMatch(t, /único por Pix\.|by Pix[,.;]|issue the Pix charge|\{\{/, p);
  }
});
