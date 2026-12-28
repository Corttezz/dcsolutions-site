// Compra e entrega dos kits de skills (#2163). Sem banco: o pedido é o próprio endereço, assinado, e a verdade é a cobrança
// no Asaas. A conta do Asaas é dividida com outros produtos: aqui só se cria cliente e cobrança novos, e só se lê
// cobrança com o nosso prefixo. O CPF vai direto ao Asaas: nunca é guardado, registrado em log ou posto em URL.
import { KITS, PDFS } from './skills-dados.js';

export const PREFIXO = 'dcskills:';
const CONTATO = '<a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>';
const enc = new TextEncoder();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');

async function assinar(segredo, texto) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', chave, enc.encode(texto)));
  return btoa(String.fromCharCode(...b.slice(0, 18))).replace(/\+/g, '-').replace(/\//g, '_');
}
const iguais = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
export async function montarToken(segredo, kit, uuid, centavos) {
  return `${kit}.${uuid}.${centavos}.${await assinar(segredo, `${kit}|${uuid}|${centavos}`)}`;
}
export async function lerToken(segredo, token) {
  const m = /^([a-z]+)\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,6})\.([A-Za-z0-9_-]{24})$/.exec(token);
  if (!m || !Object.hasOwn(KITS, m[1])) return null;
  const [, kit, uuid, centavos, sig] = m;
  if (!iguais(sig, await assinar(segredo, `${kit}|${uuid}|${centavos}`))) return null;
  return { kit, uuid, centavos: Number(centavos) };
}

async function asaas(env, metodo, caminho, corpo) {
  const base = env.ASAAS_ENV === 'production' ? 'https://api.asaas.com/v3' : env.ASAAS_BASE_URL || 'https://api-sandbox.asaas.com/v3';
  const f = env.ASAAS_FETCH || fetch;
  const r = await f(base + caminho, {
    method: metodo,
    headers: { access_token: env.ASAAS_API_KEY, 'Content-Type': 'application/json', 'User-Agent': 'dcsolutions-site' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  let dados = null;
  try { dados = await r.json(); } catch { /* resposta sem JSON */ }
  if (!r.ok || !dados) {
    const e = new Error('asaas');
    e.status = r.status;
    e.codigo = dados?.errors?.[0]?.code || '';
    throw e;
  }
  return dados;
}
// só o status e o código do erro: o corpo pode ter dado do comprador
const registrar = (etapa, e) => console.log('skills', etapa, e?.status || e?.name || '', e?.codigo || '');

// Estado do pedido a partir da cobrança. Só 'pago' libera o PDF.
export async function consultar(env, pedido) {
  const ref = PREFIXO + pedido.uuid;
  const lista = await asaas(env, 'GET', `/payments?externalReference=${encodeURIComponent(ref)}&limit=10`);
  const nossas = (lista.data || []).filter((p) => p.externalReference === ref && !p.deleted && Math.round(Number(p.value) * 100) === pedido.centavos);
  if (!nossas.length) return { estado: 'nao_encontrado' };
  const c = nossas[0];
  const contestada = ['CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL'].includes(c.status) || (c.chargeback && c.chargeback.status !== 'REVERSED');
  if (contestada) return { estado: 'contestado', cobranca: c };
  if (['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'].includes(c.status) || (c.refunds || []).some((r) => r.status !== 'CANCELLED')) return { estado: 'estornado', cobranca: c };
  if (c.status === 'RECEIVED' || c.status === 'CONFIRMED') return { estado: 'pago', cobranca: c };
  if (c.status === 'PENDING') return { estado: 'aguardando', cobranca: c };
  if (c.status === 'OVERDUE') return { estado: 'vencido', cobranca: c };
  return { estado: 'em_analise', cobranca: c };
}

export function cpfValido(v) {
  const d = String(v).replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dig = (n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dig(9) === Number(d[9]) && dig(10) === Number(d[10]);
}

// limite de criação de pedido: o da Cloudflare (LIM_SKILLS) e uma contagem na memória deste isolado, de reserva
const tentativas = new Map();
async function passouDoLimite(env, ip) {
  const max = Number(env.LIM_PEDIDOS || 5);
  const agora = Date.now();
  const l = (tentativas.get(ip) || []).filter((t) => agora - t < 600000);
  l.push(agora);
  if (tentativas.size > 5000) tentativas.clear();
  tentativas.set(ip, l);
  if (l.length > max) return true;
  if (env.LIM_SKILLS) return !(await env.LIM_SKILLS.limit({ key: ip })).success;
  return false;
}

const amanha = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + 86400000));
const json = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

async function criarPedido(req, env, url) {
  if (env.COMPRA_SKILLS !== '1' || !env.ASAAS_API_KEY || !env.PEDIDO_SEGREDO) return json(503, { erro: 'A compra pelo site não está aberta no momento.' });
  if (req.headers.get('Origin') !== url.origin || !/^application\/json/.test(req.headers.get('Content-Type') || '')) return json(403, { erro: 'Pedido recusado. Atualize a página e tente de novo.' });
  if (await passouDoLimite(env, req.headers.get('CF-Connecting-IP') || 'local')) return json(429, { erro: 'Muitas tentativas seguidas. Aguarde alguns minutos.' });
  let b;
  try {
    const t = await req.text();
    if (t.length > 2000) throw new Error('grande');
    b = JSON.parse(t);
  } catch { return json(400, { erro: 'Dados inválidos.' }); }
  const kit = typeof b?.kit === 'string' && Object.hasOwn(KITS, b.kit) ? b.kit : null;
  const nome = typeof b?.nome === 'string' ? b.nome.trim().replace(/\s+/g, ' ') : '';
  const email = typeof b?.email === 'string' ? b.email.trim() : '';
  const cpf = typeof b?.cpf === 'string' ? b.cpf.replace(/\D/g, '') : '';
  if (!kit || !PDFS[kit]) return json(400, { erro: 'Kit não encontrado.' });
  if (nome.length < 3 || nome.length > 100 || !/\p{L}.* .*\p{L}/u.test(nome)) return json(400, { erro: 'Informe nome e sobrenome.' });
  if (email.length > 150 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email)) return json(400, { erro: 'Confira o e-mail.' });
  if (!cpfValido(cpf)) return json(400, { erro: 'Confira o CPF.' });
  const uuid = crypto.randomUUID();
  const ref = PREFIXO + uuid;
  const { centavos, nome: nomeKit } = KITS[kit]; // o preço é sempre o do catálogo no servidor
  try {
    const cliente = await asaas(env, 'POST', '/customers', { name: nome, email, cpfCnpj: cpf, externalReference: ref, notificationDisabled: true });
    await asaas(env, 'POST', '/payments', { customer: cliente.id, billingType: 'PIX', value: centavos / 100, dueDate: amanha(), description: `${nomeKit} (PDF) - DC Solutions`, externalReference: ref });
  } catch (e) {
    registrar('criar', e);
    return json(502, { erro: e.status === 400 ? 'O pagamento não aceitou os dados. Confira o nome, o e-mail e o CPF.' : 'Não foi possível gerar o Pix agora. Tente de novo em instantes.' });
  }
  return json(200, { url: '/skills/pedido/' + (await montarToken(env.PEDIDO_SEGREDO, kit, uuid, centavos)) });
}

const linkDoPedido = `<p class="sk-guardar"><b>Guarde o link desta página.</b> É por ele que você volta ao pedido e baixa o arquivo. <button class="sk-copiar" id="copiar-link" type="button">Copiar o link</button></p>
<p class="sk-menor">Dúvidas ou reembolso em até 7 dias: ${CONTATO} · <a href="/skills/condicoes">Condições</a></p>`;

async function conteudo(env, token, pedido, r) {
  const k = KITS[pedido.kit];
  const cab = `<h1>Seu pedido</h1><p>${esc(k.nome)} · ${reais(pedido.centavos)}</p>`;
  const estado = (titulo, texto) => `${cab}<div id="estado" data-e="${r.estado}"><h2>${titulo}</h2>${texto}</div>${linkDoPedido}`;
  const novo = `<p><a class="btn btn-anil" href="/skills/${pedido.kit}">Voltar ao kit</a></p>`;
  if (r.estado === 'pago') return estado('Pagamento confirmado', `<p><a class="btn btn-anil" href="/skills/pedido/${token}/pdf" download>Baixar o PDF</a></p>`);
  if (r.estado === 'vencido') return estado('Este Pix venceu', `<p>O pagamento não foi identificado no prazo. Se quiser o kit, faça um novo pedido.</p>${novo}`);
  if (r.estado === 'estornado') return estado('Pagamento estornado', `<p>O valor deste pedido foi devolvido, ou a devolução está em andamento. O download foi desativado.</p>`);
  if (r.estado === 'contestado') return estado('Pagamento contestado', `<p>Este pagamento está em contestação. O download fica desativado. Fale com ${CONTATO}.</p>`);
  if (r.estado === 'em_analise') return estado('Pagamento em análise', `<p>Ainda não há confirmação. Atualize esta página mais tarde ou fale com ${CONTATO}.</p>`);
  let pix = null;
  try { pix = await asaas(env, 'GET', `/payments/${encodeURIComponent(r.cobranca.id)}/pixQrCode`); } catch (e) { registrar('pix', e); }
  const qr = pix && /^[A-Za-z0-9+/=]+$/.test(pix.encodedImage || '')
    ? `<img class="sk-qr" src="data:image/png;base64,${pix.encodedImage}" width="240" height="240" alt="QR Code do Pix deste pedido">
<label for="pix">Pix copia e cola</label><textarea id="pix" rows="4" readonly>${esc(pix.payload)}</textarea>
<p><button class="btn btn-anil" id="copiar-pix" type="button">Copiar o código Pix</button></p>`
    : '<p>O código Pix não carregou. Atualize a página.</p>';
  return estado('Aguardando o pagamento', `<p>Pague pelo aplicativo do seu banco. Esta página libera o download sozinha quando o pagamento for confirmado.</p>${qr}<p class="sk-menor">Valor: ${reais(pedido.centavos)}. No banco, o recebedor aparece como DC SOLUTIONS LTDA.</p>`);
}

async function pagina(env, url, status, html) {
  const casca = await env.ASSETS.fetch(new Request(new URL('/skills/_pedido', url)));
  return new Response((await casca.text()).replace('[[CONTEUDO]]', () => html), { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
const naoEncontrado = (env, url) => pagina(env, url, 404, `<h1>Pedido não encontrado</h1><p>Confira se o link está completo. Se você pagou e não consegue abrir o pedido, fale com ${CONTATO}.</p><p><a class="btn btn-anil" href="/skills">Ver os kits</a></p>`);
const semConsulta = (env, url) => pagina(env, url, 503, `<h1>Seu pedido</h1><p>Não foi possível consultar o pagamento agora. Atualize a página em instantes. Se continuar, fale com ${CONTATO}.</p>`);

async function pedidoRota(env, url, token, acao) {
  if (!env.PEDIDO_SEGREDO || !env.ASAAS_API_KEY) return acao === 'status' ? json(503, { estado: 'erro' }) : semConsulta(env, url);
  const pedido = await lerToken(env.PEDIDO_SEGREDO, token);
  if (!pedido) return acao === 'status' ? json(404, { estado: 'nao_encontrado' }) : naoEncontrado(env, url);
  let r;
  try { r = await consultar(env, pedido); } catch (e) {
    registrar('consultar', e);
    return acao === 'status' ? json(503, { estado: 'erro' }) : semConsulta(env, url);
  }
  if (acao === 'status') return json(r.estado === 'nao_encontrado' ? 404 : 200, { estado: r.estado });
  if (r.estado === 'nao_encontrado') return naoEncontrado(env, url);
  if (acao === 'pdf') {
    if (r.estado !== 'pago' || !PDFS[pedido.kit]) return pagina(env, url, 403, await conteudo(env, token, pedido, r));
    const bytes = Uint8Array.from(atob(PDFS[pedido.kit]), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${KITS[pedido.kit].arquivo}"` } });
  }
  return pagina(env, url, 200, await conteudo(env, token, pedido, r));
}

// devolve null quando o endereço não é da compra (o site segue normal). `seg`: cabeçalhos de segurança do site.
export async function rotaSkills(req, env, url, seg) {
  const p = url.pathname;
  let res;
  if (p === '/api/skills/pedido') {
    res = req.method === 'POST' ? await criarPedido(req, env, url) : json(405, { erro: 'Método não aceito.' });
  } else if (p.startsWith('/skills/pedido')) {
    const m = /^\/skills\/pedido\/([A-Za-z0-9._-]+)(?:\/(status|pdf))?$/.exec(p);
    if (req.method !== 'GET' && req.method !== 'HEAD') res = json(405, { erro: 'Método não aceito.' });
    else res = m ? await pedidoRota(env, url, m[1], m[2]) : await naoEncontrado(env, url);
  } else return null;
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(seg)) h.set(k, v);
  h.set('Cache-Control', 'private, no-store');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  h.set('Referrer-Policy', 'no-referrer');
  return new Response(res.body, { status: res.status, headers: h });
}
