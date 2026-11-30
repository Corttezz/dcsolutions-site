// Camada de dados do painel (só leitura da cópia do agent-data.db). Usada pelo painel e pelo MCP.
import { statSync, existsSync } from 'node:fs';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const COPIA_LOCAL = path.join(os.homedir(), 'painel/data/painel.db');
const COPIA_SHARED = '/srv/agentes/shared/orquestracao/painel-copia/painel.db';
export const DB = process.env.PAINEL_DB || (existsSync(COPIA_LOCAL) ? COPIA_LOCAL : COPIA_SHARED);
export const CRIATIVOS = '/srv/agentes/shared/orquestracao/trafego-central/criativos';
export const PRODUTOS = ['fytform', 'iqnorth', 'partiugringa', 'h2h', 'runemoire'];
export function withDb(fn) {
  const db = new DatabaseSync(DB, { readOnly: true });
  try { return fn(db); } finally { db.close(); }
}
export const q = (db, sql, ...p) => db.prepare(sql).all(...p);
export const has = (db, t) => !!q(db, "select 1 from sqlite_master where name=?", t).length;
export const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
export const div = (a, b) => (b ? a / b : null);

export function periodo(u) {
  const de = u.searchParams.get('de'), ate = u.searchParams.get('ate');
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const a = ok(ate) ? ate : hoje, d = ok(de) ? de : a.slice(0, 8) + '01';
  const dias = Math.round((Date.parse(a) - Date.parse(d)) / 864e5) + 1;
  const pa = new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
  const pd = new Date(Date.parse(d) - dias * 864e5).toISOString().slice(0, 10);
  let p = u.searchParams.get('p') || 'todos';
  if (!PRODUTOS.includes(p)) p = 'todos';
  return { de: d, ate: a, pde: pd, pate: pa, dias, p };
}
export const prodSql = (p, col = 'produto') => (p === 'todos' ? '' : ` and ${col}='${p}'`);

export function kpis(db, de, ate, p) {
  const v = q(db, `select coalesce(sum(receita_brl),0) receita, coalesce(sum(reembolsos_brl),0) reembolsos, coalesce(sum(novos_pagantes),0) novos,
    coalesce(sum(renovacoes),0) renovacoes, coalesce(sum(cadastros),0) cadastros, coalesce(sum(pedidos_pagos),0) pedidos, coalesce(sum(pix_pendentes),0) pix
    from v_vendas_dia where dia between ? and ?${prodSql(p)}`, de, ate)[0];
  const g = gastoPorProduto(db, de, ate);
  const gasto = Object.entries(g).filter(([k]) => p === 'todos' || k === p).reduce((s, [, x]) => s + x.gasto, 0);
  // ROAS e CAC só sobre produtos que têm anúncio no período
  const comAds = Object.entries(g).filter(([k, x]) => x.gasto > 0 && (p === 'todos' || k === p)).map(([k]) => k);
  let recAds = 0, novosAds = 0;
  if (comAds.length) {
    const x = q(db, `select coalesce(sum(receita_brl),0) r, coalesce(sum(novos_pagantes),0) n from v_vendas_dia where dia between ? and ? and produto in (${comAds.map((s) => `'${s}'`).join(',')})`, de, ate)[0];
    recAds = x.r; novosAds = x.n;
  }
  let mrr = 0, ativas = 0;
  if (has(db, 'v_recorrencia')) {
    const rows = q(db, `select produto, assinaturas_ativas a, mrr_brl m from v_recorrencia r where dia=(select max(dia) from v_recorrencia where produto=r.produto and dia<=?)${prodSql(p)}`, ate);
    for (const x of rows) { mrr += x.m; ativas += x.a; }
  }
  return { receita: r2(v.receita), reembolsos: r2(v.reembolsos), novos: v.novos, renovacoes: v.renovacoes, cadastros: v.cadastros, pedidos: v.pedidos, pix: v.pix,
    gasto: r2(gasto), roas: r2(div(recAds, gasto)), cac: r2(div(gasto, novosAds)), mrr: r2(mrr), ativas, liquida: r2(v.receita - v.reembolsos) };
}
export function gastoPorProduto(db, de, ate) {
  const out = {};
  for (const x of q(db, 'select produto, sum(gasto_brl) g, sum(impressoes) i, sum(cliques_link) c from midia_meta_campanha_dia where dia between ? and ? group by 1', de, ate)) out[x.produto] = { gasto: x.g || 0, impressoes: x.i || 0, cliques: x.c || 0 };
  for (const x of q(db, 'select produto, sum(custo_brl) g, sum(impressoes) i, sum(cliques) c from midia_google_campanha_dia where dia between ? and ? group by 1', de, ate)) {
    const o = out[x.produto] || (out[x.produto] = { gasto: 0, impressoes: 0, cliques: 0 });
    o.gasto += x.g || 0; o.impressoes += x.i || 0; o.cliques += x.c || 0;
  }
  return out;
}
export function serieDia(db, de, ate, p) {
  const rec = Object.fromEntries(q(db, `select dia, sum(receita_brl) r, sum(novos_pagantes) n, sum(cadastros) c, sum(reembolsos_brl) re from v_vendas_dia where dia between ? and ?${prodSql(p)} group by 1`, de, ate).map((x) => [x.dia, x]));
  const gas = {};
  for (const x of q(db, `select dia, sum(gasto_brl) g from midia_meta_campanha_dia where dia between ? and ?${prodSql(p)} group by 1`, de, ate)) gas[x.dia] = (gas[x.dia] || 0) + x.g;
  for (const x of q(db, `select dia, sum(custo_brl) g from midia_google_campanha_dia where dia between ? and ?${prodSql(p)} group by 1`, de, ate)) gas[x.dia] = (gas[x.dia] || 0) + x.g;
  const out = [];
  for (let t = Date.parse(de); t <= Date.parse(ate); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10), x = rec[d] || {};
    out.push({ dia: d, receita: r2(x.r || 0), novos: x.n || 0, cadastros: x.c || 0, reembolsos: r2(x.re || 0), gasto: r2(gas[d] || 0) });
  }
  return out;
}
export function statusProduto(db, p) {
  return q(db, `select produto, item, estado, detalhe, dia, atualizado_em from status_produtos s where dia=(select max(dia) from status_produtos where produto=s.produto and item=s.item)${prodSql(p)} order by produto, item`);
}
export function ultimoDia(db) {
  return { vendas: q(db, 'select max(dia) d from vendas_diarias')[0].d, copia: statSync(DB).mtime.toISOString() };
}

export function inicio(db, P) {
  const atual = kpis(db, P.de, P.ate, P.p), prev = kpis(db, P.pde, P.pate, P.p);
  const g = gastoPorProduto(db, P.de, P.ate);
  const st = statusProduto(db, 'todos');
  const cards = PRODUTOS.filter((p) => P.p === 'todos' || p === P.p).map((p) => {
    const k = kpis(db, P.de, P.ate, p), kp = kpis(db, P.pde, P.pate, p);
    const s = serieDia(db, P.de, P.ate, p).map((x) => x.receita);
    const sts = st.filter((x) => x.produto === p);
    return { produto: p, kpi: k, prev: kp, serie: s, gasto: r2(g[p]?.gasto || 0), status: sts.map((x) => ({ item: x.item, estado: x.estado })) };
  });
  return { periodo: P, atual, prev, serie: serieDia(db, P.de, P.ate, P.p), cards, base: ultimoDia(db) };
}

export function produto(db, P, p) {
  const K = kpis(db, P.de, P.ate, p), KP = kpis(db, P.pde, P.pate, p);
  const funil = q(db, `select etapa, min(ordem) ordem, sum(pessoas) pessoas from v_funil where dia between ? and ? and produto=? group by etapa order by ordem`, P.de, P.ate, p);
  const rec = q(db, 'select dia, assinaturas_ativas ativas, mrr_brl mrr, novas, cancelamentos, estornos_brl estornos, chargebacks, a_receber_brl a_receber from v_recorrencia where produto=? and dia between ? and ? order by dia', p, P.de, P.ate);
  const origem = q(db, `select origem_meio origem, sum(sessoes) sessoes, sum(usuarios) usuarios, sum(usuarios_novos) novos, sum(eventos_chave) eventos from ga4_dia where produto=? and dia between ? and ? and origem_meio<>'(sem dados)' group by 1 order by 2 desc limit 12`, p, P.de, P.ate);
  const ga = q(db, 'select dia, sum(sessoes) sessoes from ga4_dia where produto=? and dia between ? and ? group by 1 order by 1', p, P.de, P.ate);
  const seo = q(db, 'select dia, cliques, impressoes, ctr, posicao_media posicao from gsc_dia where produto=? and dia between ? and ? order by dia', p, P.de, P.ate);
  const lojas = has(db, 'h2h_lojas_dia') && p === 'h2h' ? q(db, 'select dia, loja, instalacoes, instalacoes_ativas, avaliacao_media from h2h_lojas_dia where dia between ? and ? order by dia', P.de, P.ate) : [];
  const utm = q(db, `select utm_source origem, utm_medium meio, utm_campaign campanha, sum(novos_pagantes) novos, sum(pedidos_pagos) pedidos, round(sum(receita_brl),2) receita, sum(cadastros) cadastros from v_utm where produto=? and dia between ? and ? group by 1,2,3 order by receita desc, cadastros desc limit 15`, p, P.de, P.ate);
  let site = [];
  if (p === 'runemoire' && has(db, 'runemoire_site_diario')) site = q(db, 'select dia, visitas, cadastros from runemoire_site_diario where dia between ? and ? order by dia', P.de, P.ate);
  let ab = [];
  if (p === 'partiugringa') ab = q(db, 'select experimento, variante, evento, tela, sum(pessoas) pessoas, sum(eventos) eventos from partiugringa_ab where dia between ? and ? group by 1,2,3,4 order by 1,2,3', P.de, P.ate);
  return { periodo: P, produto: p, kpi: K, prev: KP, serie: serieDia(db, P.de, P.ate, p), funil, recorrencia: rec, origem, ga, seo, lojas, utm, site, ab, status: statusProduto(db, p), base: ultimoDia(db) };
}

export function ads(db, P) {
  const K = kpis(db, P.de, P.ate, P.p), KP = kpis(db, P.pde, P.pate, P.p);
  const meta = q(db, `select campanha_id id, campanha_nome nome, produto, 'meta' rede, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(leads) leads, sum(cadastros) cadastros, sum(checkouts) checkouts, sum(compras) compras
    from midia_meta_campanha_dia where dia between ? and ?${prodSql(P.p)} group by 1,2,3`, P.de, P.ate);
  const goo = q(db, `select campanha_id id, campanha_nome nome, produto, 'google' rede, sum(custo_brl) gasto, sum(impressoes) impressoes, sum(cliques) cliques, 0 leads, 0 cadastros, 0 checkouts, sum(conversoes) compras
    from midia_google_campanha_dia where dia between ? and ?${prodSql(P.p)} group by 1,2,3`, P.de, P.ate);
  const camp = [...meta, ...goo].map(enriq);
  const rede = {};
  for (const c of camp) { const r = rede[c.rede] || (rede[c.rede] = { rede: c.rede, gasto: 0, impressoes: 0, cliques: 0, resultados: 0 }); r.gasto += c.gasto; r.impressoes += c.impressoes; r.cliques += c.cliques; r.resultados += c.resultados; }
  const anuncios = q(db, `select anuncio_id id, max(peca) nome, produto, rede, campanha_id, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(leads) leads, sum(cadastros) cadastros, sum(checkouts) checkouts, sum(compras) compras
    from midia_resultados_diarios where dia between ? and ? and anuncio_id<>''${prodSql(P.p)} group by 1,3,4,5 order by gasto desc`, P.de, P.ate).map(enriq);
  const prods = gastoPorProduto(db, P.de, P.ate);
  const porProduto = Object.entries(prods).filter(([k]) => P.p === 'todos' || k === P.p).map(([k, x]) => {
    const kk = kpis(db, P.de, P.ate, k);
    return { produto: k, gasto: r2(x.gasto), impressoes: x.impressoes, cliques: x.cliques, receita: kk.receita, novos: kk.novos, roas: kk.roas, cac: kk.cac };
  });
  return { periodo: P, atual: K, prev: KP, serie: serieDia(db, P.de, P.ate, P.p), redes: Object.values(rede).map((r) => ({ ...r, gasto: r2(r.gasto), ctr: r2(div(r.cliques * 100, r.impressoes)), cpc: r2(div(r.gasto, r.cliques)), cpm: r2(div(r.gasto * 1000, r.impressoes)) })), campanhas: camp, anuncios, porProduto, base: ultimoDia(db) };
}
export function enriq(x) {
  const res = (x.leads || 0) + (x.cadastros || 0) + (x.compras || 0);
  return { ...x, gasto: r2(x.gasto || 0), impressoes: x.impressoes || 0, cliques: x.cliques || 0, resultados: res, ctr: r2(div((x.cliques || 0) * 100, x.impressoes)), cpc: r2(div(x.gasto, x.cliques)), cpm: r2(div((x.gasto || 0) * 1000, x.impressoes)), cpa: r2(div(x.gasto, res)) };
}

export function criativos(db, P) {
  const base = q(db, `select anuncio_id id, max(peca) nome, produto, rede, campanha_id, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(leads) leads, sum(cadastros) cadastros, sum(checkouts) checkouts, sum(compras) compras, sum(receita_brl) receita, min(dia) desde, max(dia) ate
    from midia_resultados_diarios where dia between ? and ? and anuncio_id<>''${prodSql(P.p)} group by 1,3,4,5`, P.de, P.ate);
  const cat = Object.fromEntries(q(db, 'select anuncio_id, peca, tipo, angulo, texto_principal, titulo, cta, estado from midia_criativos').map((x) => [x.anuncio_id || x.peca, x]));
  const catPeca = Object.fromEntries(q(db, 'select peca, tipo, angulo, texto_principal, titulo, cta, estado from midia_criativos').map((x) => [x.peca, x]));
  let thumbs = {}, extra = {};
  if (has(db, 'midia_meta_anuncio_dia')) {
    for (const x of q(db, `select anuncio_id, max(thumbnail_url) thumb, max(anuncio_nome) nome, max(status) status, sum(video_3s) v3, sum(impressoes) imp, sum(gasto) g, sum(receita_compras) rc, sum(compras) c, sum(cliques) cl, sum(resultados) res from midia_meta_anuncio_dia where dia between ? and ? group by 1`, P.de, P.ate)) { thumbs[x.anuncio_id] = x.thumb; extra[x.anuncio_id] = x; }
  }
  const itens = base.map((b) => {
    const e = enriq(b), c = cat[b.id] || catPeca[b.nome] || {}, ex = extra[b.id];
    const tb = thumbs[b.id], tbLocal = tb && !/^https?:/.test(tb) ? `/criativos/${path.basename(tb)}` : tb;
    const miniatura = (tbLocal && (/^https?:/.test(tbLocal) || existsSync(path.join(CRIATIVOS, path.basename(tbLocal)))) ? tbLocal : null) || (existsSync(path.join(CRIATIVOS, `${b.id}.jpg`)) ? `/criativos/${b.id}.jpg` : null);
    const hook = ex && ex.imp && ex.v3 ? r2(div(ex.v3 * 100, ex.imp)) : null;
    const receita = ex?.rc ?? b.receita ?? null;
    return { ...e, tipo: c.tipo || null, angulo: c.angulo || null, titulo: c.titulo || null, texto: c.texto_principal || null, estado: c.estado || null, miniatura, hook, receita: r2(receita), roas: receita && e.gasto ? r2(receita / e.gasto) : null, status: ex?.status || null };
  });
  return { periodo: P, itens, comMiniatura: itens.filter((i) => i.miniatura).length, base: ultimoDia(db) };
}

export const FONTES = [
  ['Vendas diárias', 'vendas_diarias', 'dia', 'atualizado_em', 'produto', 1],
  ['Meta Ads (conta)', 'midia_meta_conta_dia', 'dia', 'atualizado_em', null, 1],
  ['Meta Ads (campanhas)', 'midia_meta_campanha_dia', 'dia', 'atualizado_em', 'produto', 1],
  ['Meta Ads (anúncios)', 'midia_meta_anuncio_dia', 'dia', 'atualizado_em', 'produto', 1],
  ['Anúncios por dia (legado)', 'midia_resultados_diarios', 'dia', 'lido_em', 'produto', 2],
  ['Google Ads', 'midia_google_campanha_dia', 'dia', 'atualizado_em', 'produto', 1],
  ['Google Analytics (GA4)', 'ga4_dia', 'dia', null, 'produto', 2],
  ['Search Console', 'gsc_dia', 'dia', null, 'produto', 3],
  ['Funil Fytform', 'fytform_funil_dia', 'dia', 'atualizado_em', null, 1],
  ['Recorrência Fytform', 'fytform_recorrencia_dia', 'dia', 'atualizado_em', null, 1],
  ['Funil IQNorth', 'iqnorth_funil_dia', 'dia', 'atualizado_em', null, 1],
  ['Recorrência IQNorth', 'iqnorth_recorrencia_dia', 'dia', 'atualizado_em', null, 1],
  ['Funil PartiuGringa', 'partiugringa_funil_dia', 'dia', 'atualizado_em', null, 1],
  ['Recorrência PartiuGringa', 'partiugringa_recorrencia_dia', 'dia', 'atualizado_em', null, 1],
  ['Testes A/B PartiuGringa', 'partiugringa_ab', 'dia', 'atualizado_em', null, 2],
  ['Funil H2H', 'h2h_funil_dia', 'dia', 'atualizado_em', null, 2],
  ['Recorrência H2H', 'h2h_recorrencia_dia', 'dia', 'atualizado_em', null, 2],
  ['Lojas H2H', 'h2h_lojas_dia', 'dia', 'atualizado_em', null, 2],
  ['Site Runemoire', 'runemoire_site_diario', 'dia', 'atualizado_em', null, 1],
  ['Status dos produtos', 'status_produtos', 'dia', 'atualizado_em', null, 1],
];
export function saude(db) {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const fontes = FONTES.map(([nome, t, cd, cu, , lim]) => {
    if (!has(db, t)) return { nome, tabela: t, linhas: 0, ultimo_dia: null, gravado_em: null, estado: 'sem_tabela', atraso: null };
    const r = q(db, `select count(*) n, max(${cd}) d${cu ? `, max(${cu}) u` : ''} from ${t}`)[0];
    const atraso = r.d ? Math.round((Date.parse(hoje) - Date.parse(r.d)) / 864e5) : null;
    const estado = !r.n ? 'sem_dados' : atraso > lim + 1 ? 'atrasado' : 'ok';
    return { nome, tabela: t, linhas: r.n, ultimo_dia: r.d, gravado_em: r.u || null, estado, atraso };
  });
  return { hoje, fontes, base: ultimoDia(db) };
}

