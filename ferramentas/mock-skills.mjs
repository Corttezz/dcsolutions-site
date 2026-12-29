// Asaas, Resend, Durable Object e ASSETS falsos para os testes e a prévia dos kits (#2163). Nada sai da máquina.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pedidos } from '../worker/pedidos.js';

export const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(RAIZ, 'dist');
const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
const QR = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const resposta = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status });

export const ASSETS = {
  async fetch(req) {
    const p = decodeURIComponent(new URL(req.url).pathname);
    const f = [p, p + '.html', path.join(p, 'index.html')].map((x) => path.join(DIST, x)).find((x) => x.startsWith(DIST) && fs.existsSync(x) && fs.statSync(x).isFile());
    if (!f) return new Response(fs.readFileSync(path.join(DIST, '404.html')), { status: 404, headers: { 'Content-Type': 'text/html' } });
    return new Response(fs.readFileSync(f), { status: 200, headers: { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' } });
  },
};

export function mundo(extra = {}) {
  const m = { clientes: new Map(), cobrancas: new Map(), emails: [], chamadas: [], resendForaDoAr: false, asaasForaDoAr: false, cartoes: [] };
  let n = 0;

  m.asaasFetch = async (endereco, { method = 'GET', body } = {}) => {
    const u = new URL(endereco);
    const caminho = u.pathname.replace(/^\/v3/, '');
    m.chamadas.push(`${method} ${caminho}`);
    if (m.asaasForaDoAr) return resposta({ errors: [{ code: 'fora' }] }, 500);
    const corpo = body ? JSON.parse(body) : null;
    if (method === 'POST' && caminho === '/customers') {
      const c = { id: 'cus_' + ++n, ...corpo };
      m.clientes.set(c.id, c);
      return resposta(c);
    }
    if (method === 'POST' && caminho === '/payments') {
      const { creditCard, creditCardHolderInfo, remoteIp, ...resto } = corpo;
      const c = { id: 'pay_' + ++n, status: 'PENDING', deleted: false, ...resto };
      if (corpo.billingType === 'CREDIT_CARD') {
        m.cartoes.push({ creditCard, creditCardHolderInfo, remoteIp });
        // o desfecho do simulado vem do nome do titular (ou é a recusa dos cartões de teste da documentação do Asaas)
        const nome = String(creditCard.holderName).toUpperCase();
        if (nome.includes('SEM RESPOSTA NADA')) throw new DOMException('tempo esgotado', 'TimeoutError');
        if (nome.includes('RECUSADO') || ['5184019740373151', '4916561358240741'].includes(creditCard.number)) return resposta({ errors: [{ code: 'invalid_creditCard', description: 'Transação não autorizada. Saldo insuficiente.' }] }, 400);
        c.status = nome.includes('ANALISE') ? 'AWAITING_RISK_ANALYSIS' : nome.includes('REPROVADO') ? 'REPROVED_BY_RISK_ANALYSIS' : 'CONFIRMED';
        m.cobrancas.set(c.id, c);
        if (nome.includes('SEM RESPOSTA')) throw new DOMException('tempo esgotado', 'TimeoutError');
        return resposta(c);
      }
      m.cobrancas.set(c.id, c);
      return resposta(c);
    }
    let r;
    if (method === 'DELETE' && (r = /^\/payments\/([^/]+)$/.exec(caminho)) && m.cobrancas.has(r[1])) {
      m.cobrancas.get(r[1]).deleted = true;
      return resposta({ deleted: true, id: r[1] });
    }
    if (caminho === '/payments') return resposta({ data: [...m.cobrancas.values()].filter((c) => c.externalReference === u.searchParams.get('externalReference')) });
    if ((r = /^\/payments\/([^/]+)\/pixQrCode$/.exec(caminho))) return resposta({ encodedImage: QR, payload: '00020126-PIX-DE-TESTE-' + r[1] });
    if ((r = /^\/customers\/([^/]+)$/.exec(caminho)) && m.clientes.has(r[1])) return resposta(m.clientes.get(r[1]));
    return resposta({ errors: [{ code: 'not_found' }] }, 404);
  };

  const chavesEnviadas = new Set();
  m.resendFetch = async (endereco, { headers, body }) => {
    if (m.resendForaDoAr) return resposta({ name: 'fora' }, 500);
    if (!chavesEnviadas.has(headers['Idempotency-Key'])) m.emails.push(JSON.parse(body));
    chavesEnviadas.add(headers['Idempotency-Key']);
    return resposta({ id: 'email_' + ++n });
  };

  // armazenamento do Durable Object em memória (copia os valores, como o de verdade)
  const dados = new Map();
  m.armazenamento = {
    dados,
    alarme: null,
    async get(k) { return structuredClone(dados.get(k)); },
    async put(k, v) { dados.set(k, structuredClone(v)); },
    async delete(k) { return dados.delete(k); },
    async list({ prefix }) { return new Map([...dados].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])); },
    async getAlarm() { return this.alarme; },
    async setAlarm(t) { this.alarme = t; },
  };

  m.env = {
    ASSETS,
    VITRINE_V2: '1', VITRINE_V3: '1', VITRINE_V4: '1',
    COMPRA_SKILLS: '1', EMAIL_SKILLS: '1', CARTAO_SKILLS: '1', LIM_PEDIDOS: '1000', LIM_CARTAO: '1000', LIM_RECUSAS: '1000',
    ASAAS_API_KEY: 'chave-falsa', PEDIDO_SEGREDO: 'segredo-de-teste', ASAAS_WEBHOOK_TOKEN: 'token-de-teste', RESEND_API_KEY: 're_falsa',
    ASAAS_FETCH: (...a) => m.asaasFetch(...a),
    RESEND_FETCH: (...a) => m.resendFetch(...a),
    ...extra,
  };
  m.objeto = new Pedidos({ storage: m.armazenamento }, m.env);
  m.env.PEDIDOS = { idFromName: (x) => x, get: () => ({ fetch: (u, i) => m.objeto.fetch(new Request(u, i)) }) };

  // roda o alarme como se o relógio tivesse chegado nele
  m.alarme = async () => {
    for (const [k, p] of m.armazenamento.dados) if (k.startsWith('p:')) m.armazenamento.dados.set(k, { ...p, proxima: 0 });
    m.armazenamento.alarme = null;
    await m.objeto.alarm();
  };
  return m;
}
