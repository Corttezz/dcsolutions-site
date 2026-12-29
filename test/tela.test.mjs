// Telas dos kits num Chrome de verdade, com compra simulada (#2163): texto dos botões legível, foco no campo com erro e
// "Já paguei, conferir". uso: COMPRA_SKILLS=1 node ferramentas/build.mjs && PUPPETEER=<pasta com puppeteer-core> node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import worker from '../worker/index.js';
import { BUILD, KITS } from '../worker/skills-dados.js';
import { mundo, RAIZ } from '../ferramentas/mock-skills.mjs';

const O = 'https://dcsolutions.app';
const L = 'https://skills.dcsolutions.app';
const pasta = process.env.PUPPETEER || path.join(process.env.HOME || '', 'dcsolutions-dev-a5982e41/tools-shot');
const puppeteer = createRequire(path.join(pasta, 'x.js'))('puppeteer-core');
const comCompra = fs.existsSync(path.join(RAIZ, 'dist/skills/comprar'));

async function abrir(navegador, m) {
  const p = await navegador.newPage();
  await p.setRequestInterception(true);
  p.on('request', async (q) => {
    const u = new URL(q.url());
    if (u.protocol === 'data:') return q.continue();
    if (u.origin !== O && u.origin !== L) return q.abort();
    const r = await worker.fetch(new Request(u, { method: q.method(), headers: { ...q.headers(), origin: u.origin, 'cf-connecting-ip': '192.0.2.1' }, body: q.postData() }), m.env);
    q.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  return p;
}

// contraste entre o texto e o fundo de cada botão da página
const botoes = (p) => p.$$eval('.btn', (els) => els.map((e) => {
  const lum = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const s = getComputedStyle(e);
  const [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x);
  return { texto: e.textContent.trim(), contraste: (a + 0.05) / (b + 0.05) };
}));

test('telas dos kits no navegador', { timeout: 120000 }, async (t) => {
  const navegador = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
  t.after(() => navegador.close());
  const m = mundo();
  const p = await abrir(navegador, m);
  const legiveis = async (nome, minimo = 1) => {
    const l = await botoes(p);
    assert.ok(l.length >= minimo, `${nome}: sem botão`);
    for (const b of l) assert.ok(b.texto && b.contraste >= 4.5, `${nome}: botão "${b.texto}" ilegível (contraste ${b.contraste.toFixed(2)})`);
  };
  const novoPedido = async () => {
    const r = await worker.fetch(new Request(O + '/api/skills/pedido', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json' }, body: JSON.stringify({ kit: 'vendedor', nome: 'Maria de Teste', email: `m${m.cobrancas.size}@example.com`, cpf: '52998224725' }) }), m.env);
    return { url: (await r.json()).url, cobranca: [...m.cobrancas.values()].at(-1) };
  };

  for (const [status, nome] of [['PENDING', 'pendente'], ['RECEIVED', 'pago'], ['OVERDUE', 'vencido']]) {
    const { url, cobranca } = await novoPedido();
    cobranca.status = status;
    await p.goto(O + url);
    await legiveis(nome);
  }
  await p.goto(O + '/skills/pedido/inventado');
  await legiveis('pedido não encontrado');

  // "Já paguei, conferir": avisa que ainda não confirmou e, depois de pago, mostra o download
  const { url, cobranca } = await novoPedido();
  await p.goto(O + url);
  await p.click('#conferir');
  await p.waitForFunction(() => /ainda não foi confirmado/.test(document.getElementById('conferido').textContent));
  cobranca.status = 'RECEIVED';
  // depois de pago, o botão do PDF aparece na tela mesmo que a pessoa estivesse no fim da página
  await p.setViewport({ width: 390, height: 700 });
  await p.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  assert.ok(await p.evaluate(() => window.scrollY > 0));
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.evaluate(() => document.getElementById('conferir').click())]);
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(await p.$eval('a[href$="/pdf"]', (a) => { const c = a.getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight; }), 'botão do PDF fora da tela');

  // voltar à aba confere de novo
  const outro = await novoPedido();
  await p.goto(O + outro.url);
  outro.cobranca.status = 'RECEIVED';
  await Promise.all([p.waitForNavigation({ timeout: 5000 }), p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))]);
  assert.ok(await p.$('a[href$="/pdf"]'));

  await t.test('compra: erro leva o foco ao campo', { skip: !comCompra && 'build sem a compra' }, async () => {
    for (const k of Object.keys(KITS)) { await p.goto(`${L}/${k}`); await legiveis(k); }
    for (const [campo, dados, texto] of [['cpf', { cpf: '11111111111' }, /não é válido/], ['email', { email: 'x@y' }, /e-mail/i]]) {
      await p.goto(L + '/comprar/vendedor');
      await legiveis('comprar');
      for (const [id, v] of Object.entries({ nome: 'Maria de Teste', email: 'maria@example.com', cpf: '52998224725', ...dados })) await p.type('#' + id, v);
      await p.click('#compra button');
      await p.waitForSelector('#erro:not([hidden])');
      assert.match(await p.$eval('#erro', (e) => e.textContent), texto);
      assert.equal(await p.evaluate(() => document.activeElement.id), campo);
      await p.keyboard.type('1');
      assert.ok(await p.$eval('#erro', (e) => e.hidden), 'o erro antigo continua na tela');
    }
  });

  await t.test('compra com cartão: campos aparecem, erro no campo, CVV apagado, nada no armazenamento e pedido pago', { skip: !(comCompra && BUILD.cartao) && 'build sem cartão' }, async () => {
    const violacoes = [];
    p.on('console', (msg) => { if (/Content Security Policy/i.test(msg.text())) violacoes.push(msg.text()); });
    for (const width of [390, 1280]) {
      await p.setViewport({ width, height: 844 });
      await p.goto(L + '/comprar/vendedor');
      assert.ok(await p.$eval('#dados-cartao', (e) => e.hidden && e.disabled));
      assert.match(await p.$eval('#compra button', (e) => e.textContent), /Gerar o Pix/);
      await p.click('input[value="cartao"]');
      assert.match(await p.$eval('#compra button', (e) => e.textContent), /Pagar R\$ 29,90 no cartão/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral ' + width);
      await legiveis('cartão ' + width);
    }
    const dados = { nome: 'Maria de Teste', email: 'cartao@example.com', cpf: '52998224725', 'cartao-numero': '4539656048392220', 'cartao-validade': '12/35', 'cartao-cvv': '737', 'cartao-titular': 'CLIENTE RECUSADO', cep: '01310100', 'numero-endereco': '100', telefone: '11988887777' };
    for (const [id, v] of Object.entries(dados)) await p.type('#' + id, v);
    await p.click('#compra button');
    await p.waitForSelector('#erro:not([hidden])');
    assert.match(await p.$eval('#erro', (e) => e.textContent), /não foi aprovado/);
    assert.equal(await p.$eval('#cartao-cvv', (e) => e.value), '');
    await p.$eval('#cartao-titular', (e) => { e.value = 'MARIA DE TESTE'; });
    await p.type('#cartao-cvv', '737');
    await Promise.all([p.waitForNavigation(), p.click('#compra button')]);
    assert.ok(await p.$('a[href$="/pdf"]'));
    assert.deepEqual(await p.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]), [0, 0, '']);
    await p.goBack();
    assert.equal(await p.$eval('#cartao-numero', (e) => e.value), '', 'voltar não traz o número');
    assert.deepEqual(violacoes, []);
  });

  await t.test('loja no celular e no computador: botão na primeira tela, galeria, barra fixa e sem rolagem lateral', async () => {
    const erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    for (const [width, height] of [[390, 844], [1280, 800]]) {
      await p.setViewport({ width, height });
      for (const c of ['', 'condicoes', 'guias/melhores-skills', 'gratis/ata-de-reuniao', ...Object.keys(KITS), ...(comCompra ? ['comprar/pacote', 'comprar/criacao'] : [])]) {
        await p.goto(`${L}/${c}`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral: ${c} ${width}`);
        if (comCompra && KITS[c]) assert.ok(await p.$eval('#comprar', (a) => a.getBoundingClientRect().bottom <= innerHeight), `botão fora da primeira tela: ${c} ${width}`);
      }
    }
    await p.setViewport({ width: 390, height: 844 });
    await p.goto(L + '/vendedor');
    await p.$eval('.lj-slides', (s) => s.scrollTo({ left: s.clientWidth * 2, behavior: 'instant' }));
    await p.waitForFunction(() => document.querySelector('.lj-contador').textContent === '3/9');
    if (comCompra) {
      assert.ok(await p.$eval('.lj-barra', (b) => b.hidden));
      await p.evaluate(() => window.scrollTo({ top: 3000, behavior: 'instant' }));
      await p.waitForFunction(() => !document.querySelector('.lj-barra').hidden);
    }
    await p.setViewport({ width: 1280, height: 800 });
    await p.goto(L + '/vendedor');
    await p.click('.lj-miniaturas button[data-i="3"]');
    await p.waitForFunction(() => document.querySelector('.lj-contador').textContent === '4/9');
    assert.deepEqual(erros, []);
  });
});
