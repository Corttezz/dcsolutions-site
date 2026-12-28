// Cliente do Asaas dos kits de skills (#2163). A conta é dividida com outros produtos: aqui só se cria cliente e
// cobrança novos, e só se lê cobrança com o nosso prefixo.
export const PREFIXO = 'dcskills:';

export async function asaas(env, metodo, caminho, corpo) {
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
export const registrar = (etapa, e) => console.log('skills', etapa, e?.status || e?.name || '', e?.codigo || '');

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
