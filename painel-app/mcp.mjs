// Servidor MCP (Streamable HTTP, JSON-RPC sem estado) só de leitura sobre o agent-data.db.
// Token: Authorization: Bearer <token>; só o hash sha256 fica em mcp.json (fora do git).
import { readFileSync, existsSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUTOS, withDb, q, periodo, inicio, produto, ads, criativos, saude, kpis, r2, midiaDetalhe, trafego, perfilVendas, alertas, operacao } from './dados.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CFG = existsSync(path.join(DIR, 'mcp.json')) ? JSON.parse(readFileSync(path.join(DIR, 'mcp.json'), 'utf8')) : { hash: '' };
const BASE_URL = 'https://painel.dcsolutions.app';
const sha = (s) => createHash('sha256').update(s).digest();

export function tokenOk(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m || !CFG.hash) return false;
  const a = sha(m[1]), b = Buffer.from(CFG.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

const P_ARGS = {
  produto: { type: 'string', enum: [...PRODUTOS, 'todos'], description: 'fytform, iqnorth, partiugringa, h2h, runemoire ou todos (padrão)' },
  de: { type: 'string', description: 'Data inicial AAAA-MM-DD (padrão: dia 1 do mês atual)' },
  ate: { type: 'string', description: 'Data final AAAA-MM-DD (padrão: hoje, horário de Brasília)' },
};
const mkP = (a = {}) => {
  const u = new URL('http://x/');
  for (const k of ['de', 'ate']) if (a[k]) u.searchParams.set(k, String(a[k]));
  if (a.produto) u.searchParams.set('p', String(a.produto));
  return periodo(u);
};
const obj = (props, req = []) => ({ type: 'object', properties: props, required: req, additionalProperties: false });
const lim = (n, d = 50, max = 500) => Math.min(Math.max(parseInt(n) || d, 1), max);
const pw = (P) => (P.p === 'todos' ? '' : ` and produto='${P.p}'`);

// tabelas liberadas na consulta SQL: agregados diários e views. Fora: quadro_avisos, contas_sociais etc.
const OK_TABELA = /^(v_\w+|vendas_diarias|midia_\w+|ga4_\w*|gsc_\w*|status_produtos|partiugringa_\w+|fytform_\w+|iqnorth_\w+|h2h_\w+|runemoire_\w+)$/;
const PROIBIDO = /\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|reindex|load_extension|trigger)\b/i;
function sqlSelect(db, sql, limite) {
  const s = String(sql || '').trim().replace(/;+\s*$/, '');
  if (!/^(select|with)\b/i.test(s) || s.includes(';') || PROIBIDO.test(s) || /--|\/\*/.test(s)) throw new Error('Só uma consulta SELECT, sem ponto e vírgula nem comentário.');
  const tabs = [...s.matchAll(/\b(?:from|join)\s+"?([A-Za-z_]\w*)"?/gi)].map((m) => m[1]);
  const ctes = new Set([...s.matchAll(/\b([A-Za-z_]\w*)\s+as\s*\(/gi)].map((m) => m[1]));
  for (const t of tabs) if (!ctes.has(t) && !OK_TABELA.test(t)) throw new Error(`Tabela não liberada: ${t}. Use list_tabelas.`);
  return db.prepare(`select * from (${s}) limit ${lim(limite, 100, 1000)}`).all();
}

const TOOLS = [
  { name: 'visao_geral', description: 'Visão executiva DC Solutions: KPIs do período contra o anterior (receita, novos pagantes, cadastros, Pix pendentes, reembolsos, gasto de anúncio, ROAS, CAC, MRR), cards por produto, série diária.', schema: obj({ de: P_ARGS.de, ate: P_ARGS.ate }), run: (db, a) => inicio(db, mkP({ ...a, produto: 'todos' })) },
  { name: 'resumo_produto', description: 'Tudo de um produto no período: KPIs vs período anterior, série, funil, recorrência, origens GA4, SEO (GSC), UTM, status, lojas.', schema: obj({ produto: P_ARGS.produto, de: P_ARGS.de, ate: P_ARGS.ate }, ['produto']), run: (db, a) => { if (!PRODUTOS.includes(a.produto)) throw new Error('produto inválido'); return produto(db, mkP(a), a.produto); } },
  { name: 'vendas', description: 'Vendas (receita confirmada, novos pagantes, renovações, pedidos, reembolsos, Pix pendentes, cadastros). agrupar=dia|produto|utm.', schema: obj({ ...P_ARGS, agrupar: { type: 'string', enum: ['dia', 'produto', 'utm'] } }), run: (db, a) => {
    const P = mkP(a), g = a.agrupar || 'dia';
    const col = g === 'produto' ? 'produto' : g === 'utm' ? 'produto, utm_source, utm_medium, utm_campaign' : 'dia';
    const tb = g === 'utm' ? 'v_utm' : 'v_vendas_dia';
    const extra = g === 'utm' ? '' : ', sum(renovacoes) renovacoes, round(sum(reembolsos_brl),2) reembolsos_brl, sum(pix_pendentes) pix_pendentes';
    return q(db, `select ${col}, round(sum(receita_brl),2) receita_brl, sum(novos_pagantes) novos_pagantes, sum(pedidos_pagos) pedidos_pagos, sum(cadastros) cadastros${extra} from ${tb} where dia between ? and ?${pw(P)} group by ${col} order by ${g === 'dia' ? 'dia' : 'receita_brl desc'}`, P.de, P.ate);
  } },
  { name: 'funil', description: 'Funil por produto (etapas e pessoas distintas somadas no período).', schema: obj({ ...P_ARGS }), run: (db, a) => { const P = mkP(a); return q(db, `select produto, etapa, min(ordem) ordem, sum(pessoas) pessoas from v_funil where dia between ? and ?${pw(P)} group by 1,2 order by 1,3`, P.de, P.ate); } },
  { name: 'recorrencia', description: 'Recorrência por dia: assinaturas ativas, MRR, novas, cancelamentos, estornos, chargebacks, a receber.', schema: obj({ ...P_ARGS }), run: (db, a) => { const P = mkP(a); return q(db, `select * from v_recorrencia where dia between ? and ?${pw(P)} order by produto, dia`, P.de, P.ate); } },
  { name: 'midia_detalhe', description: 'Mídia Meta detalhada: posicionamento, idade×gênero, hora do dia, país/dispositivo, fadiga (frequência e rankings de qualidade/engajamento/conversão por anúncio) e termos Google.', schema: obj({ ...P_ARGS }), run: (db, a) => midiaDetalhe(db, mkP(a)) },
  { name: 'trafego', description: 'Tráfego e SEO: GA4 (origem/meio, páginas mais vistas, países, dispositivos, eventos) e Search Console (cliques, impressões, CTR, posição, consultas, páginas).', schema: obj({ ...P_ARGS }), run: (db, a) => trafego(db, mkP(a)) },
  { name: 'perfil_vendas', description: 'Perfil de vendas: ticket médio, conversão cadastro→pagante, taxa de reembolso, Pix pendentes, receita por dia da semana e por produto.', schema: obj({ ...P_ARGS }), run: (db, a) => perfilVendas(db, mkP(a)) },
  { name: 'operacao', description: 'Operação dos produtos: Pix gerado vs pago, e-mails (entrega, bounce), uptime, coortes semanais, LTV, tempo até 1ª compra, vendas por hora/plano/método, lojas (Play/App Store), reembolsos por motivo, dispositivos, uso de recursos e site do Runemoire.', schema: obj({ ...P_ARGS }), run: (db, a) => operacao(db, mkP(a)) },
  { name: 'alertas', description: 'Alertas ativos do painel: queda de conversão ou receita, gasto sem venda, ROAS<1, frequência alta de anúncio, Google Ads sem entrega, fonte desatualizada, status bloqueado.', schema: obj({ ate: P_ARGS.ate }), run: (db, a) => alertas(db, a.ate) },
  { name: 'midia_campanhas', description: 'Meta Ads e Google Ads por campanha (gasto, impressões, cliques, CTR, CPC, CPM, resultados, CPA) e por produto (gasto, receita, ROAS, CAC). Só leitura.', schema: obj({ ...P_ARGS }), run: (db, a) => { const r = ads(db, mkP(a)); return { ...r, nota: 'Google Ads: custo zero na API (campanhas de marca sem veiculação).' }; } },
  { name: 'midia_anuncios', description: 'Anúncios/criativos com métricas (gasto, CTR, CPA, ROAS, hook rate) e miniatura. miniatura é URL em painel.dcsolutions.app (exige login do painel); arquivo_local é o JPG na DCSOL, que os agentes lá podem abrir.', schema: obj({ ...P_ARGS, limite: { type: 'integer' } }), run: (db, a) => { const r = criativos(db, mkP(a)); const itens = r.itens.sort((x, y) => (y.gasto || 0) - (x.gasto || 0)).slice(0, lim(a.limite, 30, 200)).map((i) => ({ ...i, arquivo_local: i.miniatura && i.miniatura.startsWith('/criativos/') ? `/srv/agentes/shared/orquestracao/trafego-central${i.miniatura}` : null, miniatura: i.miniatura && i.miniatura.startsWith('/') ? BASE_URL + i.miniatura : i.miniatura })); return { periodo: r.periodo, total: r.itens.length, itens }; } },
  { name: 'ga4', description: 'Google Analytics 4: sessões, usuários, novos e eventos-chave por origem/meio ou por dia.', schema: obj({ ...P_ARGS, agrupar: { type: 'string', enum: ['origem', 'dia'] } }), run: (db, a) => { const P = mkP(a), g = a.agrupar === 'dia' ? 'dia' : 'origem_meio'; return q(db, `select produto, ${g}, sum(sessoes) sessoes, sum(usuarios) usuarios, sum(usuarios_novos) novos, sum(eventos_chave) eventos_chave from ga4_dia where dia between ? and ?${pw(P)} and origem_meio<>'(sem dados)' group by 1,2 order by 1, sessoes desc`, P.de, P.ate); } },
  { name: 'gsc', description: 'Search Console por site/produto: cliques, impressões, CTR e posição média por dia (atraso de ~2 dias).', schema: obj({ ...P_ARGS }), run: (db, a) => { const P = mkP(a); return q(db, `select produto, dia, cliques, impressoes, ctr, posicao_media from gsc_dia where dia between ? and ?${pw(P)} order by produto, dia`, P.de, P.ate); } },
  { name: 'saude_dados', description: 'Frescor de cada fonte do agent-data.db (último dia, linhas, atraso, estado).', schema: obj({}), run: (db) => saude(db) },
  { name: 'comparar_periodos', description: 'Compara dois períodos (KPIs) de um produto ou de todos. Padrão: período atual contra o anterior de mesmo tamanho.', schema: obj({ produto: P_ARGS.produto, de: P_ARGS.de, ate: P_ARGS.ate, de_b: { type: 'string', description: 'início do período B' }, ate_b: { type: 'string', description: 'fim do período B' } }), run: (db, a) => {
    const P = mkP(a), A = kpis(db, P.de, P.ate, P.p), B = kpis(db, a.de_b || P.pde, a.ate_b || P.pate, P.p);
    const delta = Object.fromEntries(Object.keys(A).map((k) => [k, typeof A[k] === 'number' && typeof B[k] === 'number' ? { a: A[k], b: B[k], dif: r2(A[k] - B[k]), pct: B[k] ? r2((A[k] - B[k]) * 100 / B[k]) : null } : { a: A[k], b: B[k] }]));
    return { produto: P.p, a: { de: P.de, ate: P.ate }, b: { de: a.de_b || P.pde, ate: a.ate_b || P.pate }, delta };
  } },
  { name: 'status_produtos', description: 'Último status de cada produto (itens, estado, detalhe).', schema: obj({ produto: P_ARGS.produto }), run: (db, a) => q(db, `select produto, item, estado, detalhe, dia from status_produtos s where dia=(select max(dia) from status_produtos where produto=s.produto and item=s.item)${a.produto && PRODUTOS.includes(a.produto) ? ` and produto='${a.produto}'` : ''} order by produto, item`) },
  { name: 'list_tabelas', description: 'Tabelas liberadas para consulta_sql, com colunas e número de linhas.', schema: obj({}), run: (db) => q(db, "select name from sqlite_master where type in ('table','view') order by name").map((x) => x.name).filter((n) => OK_TABELA.test(n)).map((n) => ({ tabela: n, linhas: db.prepare(`select count(*) c from "${n}"`).get().c, colunas: q(db, `pragma table_info("${n}")`).map((c) => c.name) })) },
  { name: 'consulta_sql', description: 'SELECT livre (só leitura, uma instrução, sem comentários) nas tabelas de list_tabelas. Limite padrão 100, máximo 1000. Só contagens e somas.', schema: obj({ sql: { type: 'string' }, limite: { type: 'integer' } }, ['sql']), run: (db, a) => sqlSelect(db, a.sql, a.limite) },
];
export const TOOLS_PUB = TOOLS;
export function chamar(nome, args) {
  const t = BY[nome];
  if (!t) throw new Error('ferramenta desconhecida: ' + nome);
  return withDb((db) => t.run(db, args || {}));
}
const BY = Object.fromEntries(TOOLS.map((t) => [t.name, t]));
const INFO = { name: 'dcsolutions-dados', version: '1.0.0' };

function rpc(msg) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (id === undefined) return null; // notificações
  switch (method) {
    case 'initialize': return ok({ protocolVersion: params?.protocolVersion || '2025-03-26', capabilities: { tools: {} }, serverInfo: INFO, instructions: 'Dados agregados dos produtos DC Solutions (vendas, funil, recorrência, Meta/Google Ads, criativos, GA4, Search Console). Somente leitura; nenhuma ferramenta altera campanha ou gasta dinheiro. Sem dado pessoal de cliente. Datas AAAA-MM-DD; valores em BRL.' });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.schema, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } })) });
    case 'tools/call': {
      const t = BY[params?.name];
      if (!t) return err(-32602, 'ferramenta desconhecida');
      try {
        const out = withDb((db) => t.run(db, params.arguments || {}));
        return ok({ content: [{ type: 'text', text: JSON.stringify(out) }] });
      } catch (e) { return ok({ isError: true, content: [{ type: 'text', text: String(e.message) }] }); }
    }
    default: return err(-32601, 'método não suportado');
  }
}

export async function mcpHandler(req, res, send) {
  if (!tokenOk(req)) return send(res, 401, '{"erro":"token inválido"}', undefined, { 'www-authenticate': 'Bearer' });
  if (req.method === 'DELETE') return send(res, 200, '{}');
  if (req.method !== 'POST') return send(res, 405, '{"erro":"use POST"}', undefined, { allow: 'POST' });
  let b = ''; for await (const c of req) { b += c; if (b.length > 100000) return send(res, 413, '{}'); }
  let m; try { m = JSON.parse(b); } catch { return send(res, 400, '{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"JSON inválido"}}'); }
  const lote = Array.isArray(m);
  const outs = (lote ? m : [m]).map(rpc).filter(Boolean);
  if (!outs.length) return send(res, 202, '');
  return send(res, 200, JSON.stringify(lote ? outs : outs[0]));
}
