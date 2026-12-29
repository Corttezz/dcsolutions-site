// Prévia dos kits com compra simulada (#2163): nenhuma cobrança nem e-mail de verdade.
// uso: COMPRA_SKILLS=1 node ferramentas/build.mjs && node ferramentas/preview-mock.mjs [porta]
// Sem EMAIL_SKILLS=1 (no build e aqui) a prévia roda como a venda sem e-mail.
// Cartão simulado: 4539 6560 4839 2220 aprova; 5184 0197 4037 3151 recusa; o nome do titular muda o desfecho
// (RECUSADO, ANALISE, REPROVADO, SEM RESPOSTA, SEM RESPOSTA NADA).
// Controle das cobranças e caixa de e-mails: /_mock
import http from 'http';
import worker from '../worker/index.js';
import { mundo } from './mock-skills.mjs';

const porta = Number(process.argv[2] || 8793);
const m = mundo({ LIM_PEDIDOS: process.env.LIM_PEDIDOS || '30', ...(process.env.EMAIL_SKILLS === '1' ? {} : { EMAIL_SKILLS: '0', RESEND_API_KEY: undefined, ASAAS_WEBHOOK_TOKEN: undefined }) });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const ESTADOS = { reprovar: { status: 'REPROVED_BY_RISK_ANALYSIS' }, pagar: { status: 'RECEIVED' }, pendente: { status: 'PENDING' }, vencer: { status: 'OVERDUE' }, estornar: { status: 'REFUNDED' }, contestar: { status: 'CHARGEBACK_REQUESTED' }, 'outro-valor': { status: 'RECEIVED', value: 1 } };

function painel() {
  const linhas = [...m.cobrancas.values()].map((c) => `<tr><td>${esc(c.id)}</td><td>${esc(c.description)}</td><td>${c.value}</td><td>${c.status}</td><td>${Object.keys(ESTADOS).map((a) => `<a href="/_mock/${a}/${c.id}">${a}</a>`).join(' · ')} · <a href="/_mock/aviso/${c.id}">mandar aviso do Asaas</a></td></tr>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>mock</title><body style="font:14px sans-serif">
<h1>Asaas falso</h1><p>Mudar o estado não avisa o Worker: use "mandar aviso" ou a conferência periódica.</p>
<table border="1" cellpadding="6">${linhas}</table>
<p><a href="/_mock/alarme">rodar a conferência periódica</a> · <a href="/_mock/resend">Resend ${m.resendForaDoAr ? 'FORA do ar (religar)' : 'no ar (derrubar)'}</a></p>
<h2>E-mails enviados: ${m.emails.length}</h2>${m.emails.map((e, i) => `<p><a href="/_mock/email/${i}">${esc(e.subject)}</a> para ${esc(e.to[0])}</p>`).join('')}`;
}

http.createServer(async (rq, rs) => {
  const origem = 'http://' + rq.headers.host;
  const corpo = [];
  for await (const p of rq) corpo.push(p);
  const url = new URL(rq.url, origem);
  const [, raiz, acao, id] = url.pathname.split('/');
  const fim = (status, tipo, texto) => { rs.writeHead(status, { 'Content-Type': tipo + '; charset=utf-8' }); rs.end(texto); };
  if (raiz === '_mock') {
    if (acao === 'email') return fim(200, 'text/html', (m.emails[id]?.html || '').replaceAll('https://dcsolutions.app', origem));
    if (acao === 'alarme') await m.alarme();
    if (acao === 'resend') m.resendForaDoAr = !m.resendForaDoAr;
    const c = m.cobrancas.get(id);
    if (c && ESTADOS[acao]) Object.assign(c, ESTADOS[acao]);
    if (c && acao === 'aviso') await worker.fetch(new Request(origem + '/api/skills/asaas', { method: 'POST', headers: { 'asaas-access-token': m.env.ASAAS_WEBHOOK_TOKEN }, body: JSON.stringify({ payment: c }) }), m.env);
    if (acao) { rs.writeHead(302, { Location: '/_mock' }); return rs.end(); }
    return fim(200, 'text/html', painel());
  }
  const req = new Request(url, { method: rq.method, headers: { 'cf-connecting-ip': rq.socket.remoteAddress || '127.0.0.1', ...rq.headers }, body: corpo.length ? Buffer.concat(corpo) : undefined });
  const r = await worker.fetch(req, m.env);
  rs.writeHead(r.status, Object.fromEntries(r.headers));
  rs.end(Buffer.from(await r.arrayBuffer()));
}).listen(porta, '127.0.0.1', () => console.log('prévia em http://127.0.0.1:' + porta + ' (controle em /_mock)'));
