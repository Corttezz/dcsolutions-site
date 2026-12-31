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
  let siteInfo = null;
  if (p === 'runemoire' && has(db, 'runemoire_site_diario')) site = q(db, 'select dia, visitas, cadastros from runemoire_site_diario where dia between ? and ? order by dia', P.de, P.ate);
  // #1616: visitas humanas do PartiuGringa (aberturas de página HTML sem robôs nem checagens nossas, analytics da Cloudflare, dia de Brasília); requisições HTTP ficam só no uptime, como dado técnico
  if (p === 'partiugringa' && has(db, 'partiugringa_site_visitas_dia')) {
    site = q(db, `select v.dia, v.paginas_humanas visitas, v.visitantes_humanos visitantes, v.paginas_robos robos, coalesce(f.pessoas, 0) cadastros
      from partiugringa_site_visitas_dia v left join partiugringa_funil_dia f on f.dia = v.dia and f.etapa = 'cadastro' where v.dia between ? and ? order by v.dia`, P.de, P.ate);
    siteInfo = { titulo: 'Visitas humanas e cadastros no site', fonte: 'partiugringa.com · Cloudflare (páginas HTML sem robôs e sem checagens nossas, dia de Brasília)' };
  }
  let ab = [];
  if (p === 'partiugringa') ab = q(db, 'select experimento, variante, evento, tela, sum(pessoas) pessoas, sum(eventos) eventos from partiugringa_ab where dia between ? and ? group by 1,2,3,4 order by 1,2,3', P.de, P.ate);
  return { periodo: P, produto: p, kpi: K, prev: KP, serie: serieDia(db, P.de, P.ate, p), funil, recorrencia: rec, origem, ga, seo, lojas, utm, site, siteInfo, ab, status: statusProduto(db, p), base: ultimoDia(db) };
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
  ['Vendas detalhe Fytform', 'fytform_vendas_detalhe_dia', 'dia', 'atualizado_em', null, 40],
  ['Pix Fytform', 'fytform_pix_dia', 'dia', 'atualizado_em', null, 1],
  ['E-mail Fytform', 'fytform_email_dia', 'dia', 'atualizado_em', null, 1],
  ['Uptime Fytform', 'fytform_api_uptime_dia', 'dia', 'atualizado_em', null, 1],
  ['Churn e LTV Fytform', 'fytform_churn_ltv', 'dia', 'atualizado_em', null, 1],
  ['Pix PartiuGringa', 'partiugringa_pix_dia', 'dia', 'atualizado_em', null, 1],
  ['Uso PartiuGringa', 'partiugringa_uso_dia', 'dia', 'atualizado_em', null, 7],
  ['Uptime PartiuGringa', 'partiugringa_site_uptime_dia', 'dia', 'atualizado_em', null, 1],
  ['Visitas humanas PartiuGringa', 'partiugringa_site_visitas_dia', 'dia', 'atualizado_em', null, 1],
  ['Vendas detalhe H2H', 'h2h_vendas_detalhe_dia', 'dia', 'atualizado_em', null, 3],
  ['Pix H2H', 'h2h_pix_dia', 'dia', 'atualizado_em', null, 1],
  ['Reembolsos H2H', 'h2h_reembolsos_dia', 'dia', 'atualizado_em', null, 1],
  ['E-mail H2H', 'h2h_email_dia', 'dia', 'atualizado_em', null, 1],
  ['Coortes H2H', 'h2h_coorte_semana', 'dia', 'atualizado_em', null, 1],
  ['LTV H2H', 'h2h_ltv_dia', 'dia', 'atualizado_em', null, 1],
  ['Uptime H2H', 'h2h_uptime_dia', 'dia', 'atualizado_em', null, 1],
  ['Site Runemoire (detalhe)', 'runemoire_site_detalhe_dia', 'dia', 'atualizado_em', null, 7],
  ['Uptime Runemoire', 'runemoire_site_uptime_dia', 'dia', 'atualizado_em', null, 1],
  ['Vendas detalhe IQNorth', 'iqnorth_vendas_detalhe_dia', 'dia', 'atualizado_em', null, 40],
  ['Pix IQNorth', 'iqnorth_pix_dia', 'dia', 'atualizado_em', null, 1],
  ['E-mail IQNorth', 'iqnorth_email_dia', 'dia', 'atualizado_em', null, 1],
  ['Idioma e dispositivo IQNorth', 'iqnorth_idioma_dispositivo_dia', 'dia', 'atualizado_em', null, 2],
  ['Páginas IQNorth', 'iqnorth_paginas_dia', 'dia', 'atualizado_em', null, 2],
  ['Coortes IQNorth', 'iqnorth_coortes', 'semana_cadastro', 'atualizado_em', null, 14],
  ['Churn e LTV IQNorth', 'iqnorth_churn_ltv', 'dia', 'atualizado_em', null, 1],
  ['Uptime IQNorth', 'iqnorth_site_uptime_dia', 'dia', 'atualizado_em', null, 1],
  ['Gasto Meta por posicionamento', 'midia_meta_posicionamento_dia', 'dia', 'atualizado_em', null, 1],
  ['Meta por idade e gênero', 'midia_meta_demografia_dia', 'dia', 'atualizado_em', null, 1],
  ['Meta por hora', 'midia_meta_hora_dia', 'dia', 'atualizado_em', null, 1],
  ['Meta frequência e rankings', 'midia_meta_anuncio_fadiga_dia', 'dia', 'atualizado_em', null, 1],
  ['GA4 páginas', 'ga4_paginas_dia', 'dia', null, null, 2],
  ['Search Console consultas', 'gsc_consultas_dia', 'dia', null, null, 3],
  ['Status dos produtos', 'status_produtos', 'dia', 'atualizado_em', null, 1],
];
const META_QUEBRAS = /^midia_meta_(posicionamento|demografia|hora|anuncio_fadiga)_dia$/;
export function saude(db) {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const fontes = FONTES.map(([nome, t, cd, cu, , lim]) => {
    if (!has(db, t)) return { nome, tabela: t, linhas: 0, ultimo_dia: null, gravado_em: null, estado: 'sem_tabela', atraso: null };
    const r = q(db, `select count(*) n, max(${cd}) d${cu ? `, max(${cu}) u` : ''} from ${t}`)[0];
    const atraso = r.d ? Math.round((Date.parse(hoje) - Date.parse(r.d)) / 864e5) : null;
    let estado = !r.n ? 'sem_dados' : atraso > lim + 1 ? 'atrasado' : 'ok';
    // quebras da Meta só têm linha quando há entrega: sem impressão depois do último dia, não é atraso
    if (estado === 'atrasado' && META_QUEBRAS.test(t) && has(db, 'midia_meta_conta_dia') && !q(db, 'select 1 from midia_meta_conta_dia where dia>? and impressoes>0 limit 1', r.d).length
      && q(db, 'select 1 from midia_meta_conta_dia where dia>=? limit 1', addDias(hoje, -2)).length) estado = 'sem_entrega';
    return { nome, tabela: t, linhas: r.n, ultimo_dia: r.d, gravado_em: r.u || null, estado, atraso };
  });
  return { hoje, fontes, base: ultimoDia(db) };
}


// ---------- v3: detalhes de mídia, tráfego, perfil de vendas e alertas ----------
const tab = (db, t) => has(db, t);
export function midiaDetalhe(db, P) {
  const w = `dia between ? and ?${prodSql(P.p)}`, a = [P.de, P.ate];
  const calc = (x) => ({ ...x, gasto: r2(x.gasto || 0), ctr: r2(div((x.cliques || 0) * 100, x.impressoes)), cpc: r2(div(x.gasto, x.cliques)), cpm: r2(div((x.gasto || 0) * 1000, x.impressoes)), cpa: r2(div(x.gasto, x.resultados)) });
  const posicionamento = tab(db, 'midia_meta_posicionamento_dia') ? q(db, `select plataforma, posicionamento, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(resultados) resultados from midia_meta_posicionamento_dia where ${w} group by 1,2 order by gasto desc`, ...a).map(calc) : [];
  const demografia = tab(db, 'midia_meta_demografia_dia') ? q(db, `select idade, genero, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(resultados) resultados from midia_meta_demografia_dia where ${w} group by 1,2 order by idade, genero`, ...a).map(calc) : [];
  const hora = tab(db, 'midia_meta_hora_dia') ? q(db, `select hora_0_23 hora, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(resultados) resultados from midia_meta_hora_dia where ${w} group by 1 order by 1`, ...a).map(calc) : [];
  const pais = tab(db, 'midia_meta_pais_dispositivo_dia') ? q(db, `select pais, dispositivo, sum(gasto_brl) gasto, sum(impressoes) impressoes, sum(cliques_link) cliques, sum(resultados) resultados from midia_meta_pais_dispositivo_dia where ${w} group by 1,2 order by gasto desc`, ...a).map(calc) : [];
  const fadiga = tab(db, 'midia_meta_anuncio_fadiga_dia') ? q(db, `select anuncio_id id, max(anuncio_nome) nome, produto, sum(impressoes) impressoes, max(alcance) alcance, round(avg(frequencia),2) frequencia, max(frequencia) freq_max,
      (select quality_ranking from midia_meta_anuncio_fadiga_dia f2 where f2.anuncio_id=f.anuncio_id and f2.quality_ranking<>'' order by dia desc limit 1) qualidade,
      (select engagement_rate_ranking from midia_meta_anuncio_fadiga_dia f2 where f2.anuncio_id=f.anuncio_id and f2.engagement_rate_ranking<>'' order by dia desc limit 1) engajamento,
      (select conversion_rate_ranking from midia_meta_anuncio_fadiga_dia f2 where f2.anuncio_id=f.anuncio_id and f2.conversion_rate_ranking<>'' order by dia desc limit 1) conversao
      from midia_meta_anuncio_fadiga_dia f where ${w} group by 1,3 order by freq_max desc`, ...a) : [];
  const google = tab(db, 'midia_google_termos_dia') ? q(db, `select termo, sum(custo_brl) gasto, sum(impressoes) impressoes, sum(cliques) cliques, sum(conversoes) resultados from midia_google_termos_dia where ${w} group by 1 order by gasto desc limit 30`, ...a).map(calc) : [];
  return { periodo: P, posicionamento, demografia, hora, pais, fadiga, termosGoogle: google, base: ultimoDia(db) };
}

export function trafego(db, P) {
  const w = `dia between ? and ?${prodSql(P.p)}`, a = [P.de, P.ate];
  const fonte = q(db, `select origem_meio origem, sum(sessoes) sessoes, sum(usuarios) usuarios, sum(usuarios_novos) novos, sum(eventos_chave) eventos_chave from ga4_dia where ${w} group by 1 order by sessoes desc`, ...a);
  const serieGa = q(db, `select dia, sum(sessoes) sessoes, sum(usuarios) usuarios from ga4_dia where ${w} group by 1 order by 1`, ...a);
  const paginas = tab(db, 'ga4_paginas_dia') ? q(db, `select produto, pagina, sum(visualizacoes) visualizacoes, sum(usuarios) usuarios, round(sum(tempo_engajado_s)*1.0/nullif(sum(usuarios),0),1) tempo_medio_s from ga4_paginas_dia where ${w} group by 1,2 order by visualizacoes desc limit 25`, ...a) : [];
  const paises = tab(db, 'ga4_pais_dispositivo_dia') ? q(db, `select pais, sum(sessoes) sessoes, sum(usuarios) usuarios, sum(eventos_chave) eventos_chave from ga4_pais_dispositivo_dia where ${w} group by 1 order by sessoes desc limit 15`, ...a) : [];
  const dispositivos = tab(db, 'ga4_pais_dispositivo_dia') ? q(db, `select dispositivo, sum(sessoes) sessoes, sum(usuarios) usuarios, sum(eventos_chave) eventos_chave from ga4_pais_dispositivo_dia where ${w} group by 1 order by sessoes desc`, ...a) : [];
  const eventos = tab(db, 'ga4_eventos_dia') ? q(db, `select produto, evento, sum(contagem) contagem from ga4_eventos_dia where ${w} group by 1,2 order by contagem desc limit 20`, ...a) : [];
  const gsc = q(db, `select sum(cliques) cliques, sum(impressoes) impressoes, round(sum(posicao_media*impressoes)*1.0/nullif(sum(impressoes),0),1) posicao from gsc_dia where ${w}`, ...a)[0];
  gsc.ctr = r2(div(gsc.cliques * 100, gsc.impressoes));
  const serieGsc = q(db, `select dia, sum(cliques) cliques, sum(impressoes) impressoes from gsc_dia where ${w} group by 1 order by 1`, ...a);
  const consultas = tab(db, 'gsc_consultas_dia') ? q(db, `select produto, consulta, sum(cliques) cliques, sum(impressoes) impressoes, round(sum(posicao_media*impressoes)*1.0/nullif(sum(impressoes),0),1) posicao from gsc_consultas_dia where ${w} group by 1,2 order by cliques desc, impressoes desc limit 30`, ...a).map((x) => ({ ...x, ctr: r2(div(x.cliques * 100, x.impressoes)) })) : [];
  const paginasGsc = tab(db, 'gsc_paginas_dia') ? q(db, `select produto, pagina, sum(cliques) cliques, sum(impressoes) impressoes, round(sum(posicao*impressoes)*1.0/nullif(sum(impressoes),0),1) posicao from gsc_paginas_dia where ${w} group by 1,2 order by cliques desc, impressoes desc limit 20`, ...a).map((x) => ({ ...x, ctr: r2(div(x.cliques * 100, x.impressoes)) })) : [];
  return { periodo: P, fonte, serieGa, paginas, paises, dispositivos, eventos, gsc, serieGsc, consultas, paginasGsc, base: ultimoDia(db) };
}

export function perfilVendas(db, P) {
  const w = `dia between ? and ?${prodSql(P.p)}`, a = [P.de, P.ate];
  const nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const semana = q(db, `select cast(strftime('%w',dia) as int) d, sum(receita_brl) receita, sum(pedidos_pagos) pedidos, sum(novos_pagantes) novos, sum(cadastros) cadastros from v_vendas_dia where ${w} group by 1 order by 1`, ...a)
    .map((x) => ({ dia_semana: nomes[x.d], ...x, receita: r2(x.receita), ticket: r2(div(x.receita, x.pedidos)) }));
  const t = q(db, `select sum(receita_brl) r, sum(pedidos_pagos) p, sum(reembolsos_brl) re, sum(pix_pendentes) px, sum(novos_pagantes) n, sum(cadastros) c from v_vendas_dia where ${w}`, ...a)[0];
  return { periodo: P, semana, ticket_medio: r2(div(t.r, t.p)), taxa_reembolso: r2(div(t.re * 100, t.r)), pix_pendentes: t.px, conversao_cadastro_pagante: r2(div(t.n * 100, t.c)),
    por_produto: q(db, `select produto, sum(receita_brl) receita, sum(pedidos_pagos) pedidos, sum(novos_pagantes) novos, sum(cadastros) cadastros, sum(reembolsos_brl) reembolsos, sum(pix_pendentes) pix from v_vendas_dia where ${w} group by 1 order by receita desc`, ...a)
      .map((x) => ({ ...x, receita: r2(x.receita), reembolsos: r2(x.reembolsos), ticket: r2(div(x.receita, x.pedidos)), conversao: r2(div(x.novos * 100, x.cadastros)) })) };
}

const addDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export function alertas(db, ate) {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const fim = ate || hoje, ini7 = addDias(fim, -6), pfim = addDias(fim, -7), pini = addDias(fim, -13);
  const out = [];
  const add = (nivel, tipo, produto, titulo, detalhe) => out.push({ nivel, tipo, produto, titulo, detalhe });
  const nome = { fytform: 'Fytform', iqnorth: 'IQNorth', partiugringa: 'PartiuGringa', h2h: 'H2H', runemoire: 'Runemoire' };
  const g7 = gastoPorProduto(db, ini7, fim);
  for (const p of PRODUTOS) {
    const a = kpis(db, ini7, fim, p), b = kpis(db, pini, pfim, p);
    const ca = div(a.novos * 100, a.cadastros), cb = div(b.novos * 100, b.cadastros);
    if (b.cadastros >= 10 && cb > 0 && ca != null && ca < cb * 0.7) add('alto', 'queda_conversao', p, `${nome[p]}: conversão caiu`, `Cadastro→pagante ${r2(ca)}% nos últimos 7 dias contra ${r2(cb)}% nos 7 anteriores.`);
    const gasto = g7[p]?.gasto || 0;
    if (gasto >= 20 && a.novos === 0 && a.receita === 0) add('alto', 'gasto_sem_venda', p, `${nome[p]}: gasto sem venda`, `R$ ${r2(gasto)} em anúncio nos últimos 7 dias e nenhuma venda registrada.`);
    else if (gasto >= 20 && a.receita > 0 && a.receita < gasto) add('medio', 'roas_baixo', p, `${nome[p]}: receita menor que o gasto`, `Gasto R$ ${r2(gasto)} contra receita R$ ${a.receita} em 7 dias (ROAS ${r2(a.receita / gasto)}).`);
    if (b.receita > 50 && a.receita < b.receita * 0.5) add('medio', 'queda_receita', p, `${nome[p]}: receita caiu mais da metade`, `R$ ${a.receita} nos últimos 7 dias contra R$ ${b.receita} nos 7 anteriores.`);
    if (a.pix >= 3) add('baixo', 'pix_pendente', p, `${nome[p]}: Pix pendentes`, `${a.pix} Pix gerados e não pagos nos últimos 7 dias.`);
  }
  if (tab(db, 'midia_meta_anuncio_fadiga_dia')) {
    for (const x of q(db, `select anuncio_nome n, produto, max(frequencia) f from midia_meta_anuncio_fadiga_dia where dia between ? and ? group by 1,2 having f>=3`, ini7, fim)) add('medio', 'frequencia_alta', x.produto, `Anúncio com frequência ${r2(x.f)}`, `${x.n} já foi visto ${r2(x.f)} vezes por pessoa. Risco de fadiga: troque o criativo.`);
    for (const x of q(db, `select anuncio_nome n, produto from midia_meta_anuncio_fadiga_dia where dia between ? and ? and (quality_ranking like 'BELOW%' or conversion_rate_ranking like 'BELOW%') group by 1,2`, ini7, fim)) add('baixo', 'ranking_baixo', x.produto, 'Anúncio abaixo da média no ranking da Meta', `${x.n}: qualidade ou conversão abaixo da média.`);
  }
  const goo = q(db, `select produto, sum(custo_brl) g, sum(impressoes) i from midia_google_campanha_dia where dia between ? and ? group by 1`, ini7, fim);
  if (goo.length && goo.every((x) => !x.g && !x.i)) add('medio', 'google_zerado', null, 'Google Ads sem entrega', `As ${goo.length} campanhas ativas têm 0 impressões e R$ 0 de custo nos últimos 7 dias.`);
  for (const f of saude(db).fontes) {
    if (f.estado === 'atrasado') add(f.atraso > 7 ? 'alto' : 'medio', 'fonte_atrasada', null, `Fonte desatualizada: ${f.nome}`, `Último dia ${f.ultimo_dia} (${f.atraso} dias de atraso). A rotina diária pode ter falhado.`);
    else if (f.estado === 'sem_dados' || f.estado === 'sem_tabela') add('baixo', 'fonte_vazia', null, `Fonte sem dados: ${f.nome}`, 'Ainda não chegou nenhuma linha. Pedido em aberto com o dono do produto.');
  }
  if (tab(db, 'status_produtos')) for (const s of statusProduto(db, 'todos')) if (s.estado === 'bloqueado' || s.estado === 'pendente') add(s.estado === 'bloqueado' ? 'medio' : 'baixo', 'status', s.produto, `${nome[s.produto] || s.produto}: ${s.item.replace(/_/g, ' ')} ${s.estado}`, s.detalhe);
  try {
    const op = operacao(db, { de: ini7, ate: fim, p: 'todos' });
    for (const u of op.uptime) if (u.total >= 6 && u.pct < 99) add(u.pct < 95 && u.total - u.ok >= 2 ? 'alto' : 'medio', 'uptime', u.produto, `${nome[u.produto]}: ${u.alvo} fora do ar às vezes`, `Disponibilidade ${u.pct}% nos últimos 7 dias (${u.ok} de ${u.total} ok).`);
    for (const e of op.email) if (e.enviados >= 10 && e.taxa_entrega != null && e.taxa_entrega < 95) add('medio', 'email', e.produto, `${nome[e.produto]}: e-mails não chegando`, `Entrega de ${e.taxa_entrega}% em 7 dias (${e.bounces} bounces).`);
    for (const x of op.pix) if (x.gerados >= 5 && x.taxa != null && x.taxa < 25) add('baixo', 'pix_taxa', x.produto, `${nome[x.produto]}: poucos Pix pagos`, `${x.pagos} pagos de ${x.gerados} gerados (${x.taxa}%) em 7 dias.`);
  } catch {}
  const ordem = { alto: 0, medio: 1, baixo: 2 };
  return { ate: fim, alertas: out.sort((x, y) => ordem[x.nivel] - ordem[y.nivel]) };
}

// ---------- v3: operação (Pix, e-mail, uptime, coortes, lojas, uso) vinda dos Leads ----------
// #1042: só há porcentagem se todos os dias encerrados (Brasília) do período, desde 01/12, estiverem completos.
// Dia completo = linha gravada depois que o dia acabou (atualizado_em >= 03:00Z do dia seguinte). Hoje fica fora;
// ontem só é exigido a partir das 08:00 de Brasília (hora da leitura diária), antes disso conta se já estiver completo.
// Devolve null quando o período termina antes de 01/12.
function uptimeApiFytform(db, de, ate) {
  const INICIO = '2026-12-01';
  if (ate < INICIO) return null;
  const br = new Date(Date.now() - 3 * 3600e3).toISOString();
  const ontem = addDias(br.slice(0, 10), -1), antesDas8 = br.slice(11, 13) < '08';
  const primeiro = de > INICIO ? de : INICIO, ultimo = ate < ontem ? ate : ontem;
  let linhas = [];
  try { linhas = q(db, 'select dia, requisicoes, respostas_ok, atualizado_em from fytform_api_uptime_dia where dia between ? and ?', primeiro, ultimo); } catch {}
  const completos = new Map(linhas.filter((l) => Date.parse(l.atualizado_em) >= Date.parse(`${addDias(l.dia, 1)}T03:00:00Z`)).map((l) => [l.dia, l]));
  let ok = 0, total = 0, falta = false;
  for (let d = primeiro; d <= ultimo; d = addDias(d, 1)) {
    const l = completos.get(d);
    if (l) { ok += l.respostas_ok; total += l.requisicoes; } else if (d !== ontem || !antesDas8) falta = true;
  }
  const base = { produto: 'fytform', alvo: 'API' };
  if (falta || !total) return { ...base, ok: null, total: null, ms: null, ultimo: null, pct: null };
  return { ...base, ok, total, ms: null, ultimo: [...completos.keys()].sort().pop(), pct: r2(div(ok * 100, total)) };
}

export function operacao(db, P) {
  const de = P.de, ate = P.ate, W = 'dia between ? and ?';
  const lista = (sql, ...p) => { try { return q(db, sql, ...p); } catch { return []; } };
  const pix = [];
  for (const [prod, t] of [['fytform', 'fytform_pix_dia'], ['partiugringa', 'partiugringa_pix_dia'], ['h2h', 'h2h_pix_dia'], ['iqnorth', 'iqnorth_pix_dia']]) if (tab(db, t) && (P.p === 'todos' || P.p === prod))
    for (const x of lista(`select sum(gerados) gerados, sum(pagos) pagos, sum(expirados) expirados from ${t} where ${W}`, de, ate)) pix.push({ produto: prod, ...x, taxa: r2(div((x.pagos || 0) * 100, x.gerados)) });
  const email = [];
  if (tab(db, 'fytform_email_dia') && (P.p === 'todos' || P.p === 'fytform')) for (const x of lista(`select sum(enviados) enviados, sum(entregues) entregues, sum(abertos) abertos, sum(cliques) cliques, sum(bounces) bounces from fytform_email_dia where ${W}`, de, ate)) email.push({ produto: 'fytform', ...x, taxa_entrega: r2(div((x.entregues || 0) * 100, x.enviados)) });
  if (tab(db, 'partiugringa_email_dia') && (P.p === 'todos' || P.p === 'partiugringa')) for (const x of lista(`select sum(enviados) enviados, sum(erros) bounces from partiugringa_email_dia where ${W}`, de, ate)) email.push({ produto: 'partiugringa', ...x, entregues: null, abertos: null, cliques: null, taxa_entrega: null });
  if (tab(db, 'iqnorth_email_dia') && (P.p === 'todos' || P.p === 'iqnorth')) for (const x of lista(`select sum(enviados) enviados, sum(bounces) bounces, sum(abertos) abertos, sum(cliques) cliques from iqnorth_email_dia where ${W}`, de, ate)) if (x.enviados != null) email.push({ produto: 'iqnorth', ...x, entregues: null, taxa_entrega: null });
  const uptime = [];
  // #1017: uptime do IQNorth pelo analytics de Workers da Cloudflare (sem checagem periódica no site; iqnorth_uptime_dia ficou só com o histórico até 30/11)
  if (tab(db, 'iqnorth_site_uptime_dia') && (P.p === 'todos' || P.p === 'iqnorth')) for (const x of lista(`select 'site' alvo, sum(sucesso + desconexoes) ok, sum(requisicoes) total, null ms, max(dia) ultimo from iqnorth_site_uptime_dia where ${W}`, de, ate)) if (x.total) uptime.push({ produto: 'iqnorth', ...x, pct: r2(div(x.ok * 100, x.total)) });
  const incl = (p) => P.p === 'todos' || P.p === p;
  if (tab(db, 'h2h_email_dia') && incl('h2h')) for (const x of lista(`select sum(enviados) enviados, sum(entregues) entregues, sum(abertos) abertos, sum(cliques) cliques, sum(bounces) bounces from h2h_email_dia where ${W}`, de, ate)) if (x.enviados != null) email.push({ produto: 'h2h', ...x, taxa_entrega: r2(div((x.entregues || 0) * 100, x.enviados)) });
  if (tab(db, 'h2h_uptime_dia') && incl('h2h')) for (const x of lista(`select rota alvo, sum(checagens - falhas) ok, sum(checagens) total, round(sum(latencia_media_ms * (checagens - falhas)) / nullif(sum(case when latencia_media_ms is not null then checagens - falhas end), 0)) ms, max(dia) ultimo from h2h_uptime_dia where ${W} group by rota`, de, ate)) if (x.total) uptime.push({ produto: 'h2h', ...x, pct: r2(div(x.ok * 100, x.total)) });
  // #1042: uptime da API do Fytform pelo analytics HTTP da Cloudflare (api.fytform.com, respostas sem 5xx), lido 1x por dia na rotina das 08:00, em fytform_api_uptime_dia;
  // período com dia faltando ou parcial fica "sem dado" (ok, total e pct nulos; ver uptimeApiFytform). fytform_uptime_dia (checagem de 5 min, #898) ficou só com o histórico até 30/11.
  if (tab(db, 'fytform_uptime_dia') && incl('fytform')) for (const x of lista(`select 'API (checagem até 30/11)' alvo, sum(checagens_ok) ok, sum(checagens_total) total, round(avg(latencia_media_ms)) ms, max(dia) ultimo from fytform_uptime_dia where ${W} and dia <= '2026-11-30'`, de, ate)) if (x.total) uptime.push({ produto: 'fytform', ...x, pct: r2(div(x.ok * 100, x.total)) });
  if (incl('fytform')) { const x = uptimeApiFytform(db, de, ate); if (x) uptime.push(x); }
  // #1039: uptime do PartiuGringa (site e API) pelo analytics HTTP da Cloudflare, lido 1x por dia na rotina das 06:00; desconexões de bots não contam como falha (partiugringa_uptime_dia ficou só com o histórico até 30/11)
  if (tab(db, 'partiugringa_site_uptime_dia') && incl('partiugringa')) for (const x of lista(`select alvo || ' (requisições HTTP, dado técnico, não são visitas)' alvo, sum(requisicoes - erros) ok, sum(requisicoes) total, null ms, max(dia) ultimo from partiugringa_site_uptime_dia where ${W} group by 1`, de, ate)) if (x.total) uptime.push({ produto: 'partiugringa', ...x, pct: r2(div(x.ok * 100, x.total)) });
  if (tab(db, 'runemoire_site_uptime_dia') && incl('runemoire')) for (const x of lista(`select 'site' alvo, sum(sucesso) ok, sum(requisicoes) total, round(avg(checagem_ms)) ms, max(dia) ultimo from runemoire_site_uptime_dia where ${W}`, de, ate)) if (x.total) uptime.push({ produto: 'runemoire', ...x, pct: r2(div(x.ok * 100, x.total)) });
  const coortes = [];
  if (tab(db, 'fytform_coortes') && incl('fytform')) for (const x of lista('select semana_cadastro semana, cadastros, retidos, pagantes from fytform_coortes where semana_n=0 order by semana_cadastro desc limit 12')) coortes.push({ produto: 'fytform', semana: x.semana, cadastros: x.cadastros, pagantes: x.pagantes, conversao: r2(div(x.pagantes * 100, x.cadastros)), ltv_pagante: null, dias_1a_compra: null, churn: null });
  if (tab(db, 'partiugringa_coorte_semana') && incl('partiugringa')) for (const x of lista('select * from partiugringa_coorte_semana order by coorte_semana desc limit 12')) coortes.push({ produto: 'partiugringa', semana: x.coorte_semana, cadastros: x.cadastros, pagantes: x.pagantes, conversao: x.conversao_pct, ltv_pagante: x.ltv_pagante_brl, dias_1a_compra: x.dias_ate_1a_compra_med, churn: x.churn_pct });
  // H2H: coorte pela semana da 1ª compra (só pagantes); vale a foto do último dia observado até o fim do período
  if (tab(db, 'h2h_coorte_semana') && incl('h2h')) for (const x of lista('select c.* from h2h_coorte_semana c where c.dia=(select max(dia) from h2h_coorte_semana u where u.coorte_semana=c.coorte_semana and u.dia<=?) order by coorte_semana desc limit 12', ate)) coortes.push({ produto: 'h2h', semana: x.coorte_semana, cadastros: null, pagantes: x.clientes, conversao: null, ltv_pagante: x.ltv_brl, dias_1a_compra: null, churn: r2(100 - x.retencao_pct) });
  const ltvH2h = tab(db, 'h2h_ltv_dia') && incl('h2h') ? lista('select dia, pagantes_acum pagantes, ativos, ltv_medio_brl ltv, dias_ate_1a_compra_mediana dias from h2h_ltv_dia where dia<=? order by dia desc limit 1', ate)[0] || null : null;
  const ltv = tab(db, 'fytform_churn_ltv') && incl('fytform') ? lista(`select max(ltv_estimado_brl) ltv, max(dias_ate_1a_compra_mediana) dias_1a_compra from fytform_churn_ltv where ${W}`, de, ate)[0] : null;
  if (tab(db, 'iqnorth_coortes') && (P.p === 'todos' || P.p === 'iqnorth')) for (const x of lista('select semana_cadastro semana, max(cadastros) cadastros, max(pagantes) pagantes from iqnorth_coortes where semana_cadastro<=? group by 1 order by 1 desc limit 8', ate)) coortes.push({ produto: 'iqnorth', ...x, conversao: r2(div(x.pagantes * 100, x.cadastros)), ltv_pagante: null, dias_1a_compra: null, churn: null });
  const ltvIq = tab(db, 'iqnorth_churn_ltv') && (P.p === 'todos' || P.p === 'iqnorth') ? lista('select dia, assinaturas_ativas_inicio ativas, cancelamentos, ltv_estimado_brl ltv, dias_ate_1a_compra_mediana dias from iqnorth_churn_ltv where dia<=? order by dia desc limit 1', ate)[0] || null : null;
  const testesIq = tab(db, 'iqnorth_idioma_dispositivo_dia') && (P.p === 'todos' || P.p === 'iqnorth') ? lista(`select idioma, dispositivo, sum(testes_iniciados) iniciados, sum(testes_concluidos) concluidos, sum(pagantes) pagantes from iqnorth_idioma_dispositivo_dia where ${W} group by 1,2 order by iniciados desc limit 20`, de, ate) : [];
  const paginasIq = tab(db, 'iqnorth_paginas_dia') && (P.p === 'todos' || P.p === 'iqnorth') ? lista(`select pagina, sum(visualizacoes) visualizacoes, sum(visitantes) visitas_dia from iqnorth_paginas_dia where ${W} group by 1 order by visualizacoes desc limit 20`, de, ate) : [];
  const vendasDetalhe = [];
  for (const [prod, t, hc] of [['fytform', 'fytform_vendas_detalhe_dia', 'hora_0_23'], ['partiugringa', 'partiugringa_vendas_detalhe_dia', 'hora'], ['h2h', 'h2h_vendas_detalhe_dia', 'null'], ['iqnorth', 'iqnorth_vendas_detalhe_dia', 'hora_0_23']]) if (tab(db, t) && incl(prod))
    for (const x of lista(`select ${hc} hora, dia_semana, plano, parcelas, metodo, sum(pedidos) pedidos, sum(receita_brl) receita from ${t} where ${W} group by 1,2,3,4,5 order by receita desc`, de, ate)) vendasDetalhe.push({ produto: prod, ...x, receita: r2(x.receita) });
  const lojas = [];
  if (tab(db, 'fytform_lojas_dia') && incl('fytform')) lojas.push(...lista('select \'fytform\' produto, loja, estado, instalacoes, ativas, avaliacao_media, n_avaliacoes, detalhe from fytform_lojas_dia where dia=(select max(dia) from fytform_lojas_dia)'));
  if (tab(db, 'h2h_lojas_dia') && incl('h2h')) lojas.push(...lista('select \'h2h\' produto, loja, null estado, instalacoes, instalacoes_ativas ativas, avaliacao_media, null n_avaliacoes, null detalhe from h2h_lojas_dia where dia=(select max(dia) from h2h_lojas_dia)'));
  const reembolsos = [];
  if (tab(db, 'fytform_reembolsos_dia') && incl('fytform')) reembolsos.push(...lista(`select 'fytform' produto, motivo_categoria motivo, sum(qtde) qtde, sum(valor_brl) valor from fytform_reembolsos_dia where ${W} group by 2`, de, ate));
  if (tab(db, 'partiugringa_reembolsos_dia') && incl('partiugringa')) reembolsos.push(...lista(`select 'partiugringa' produto, motivo, sum(qtde) qtde, sum(valor_brl) valor from partiugringa_reembolsos_dia where ${W} group by 2`, de, ate));
  if (tab(db, 'h2h_reembolsos_dia') && incl('h2h')) reembolsos.push(...lista(`select 'h2h' produto, motivo_categoria motivo, sum(qtde) qtde, sum(valor_brl) valor from h2h_reembolsos_dia where ${W} and qtde>0 group by 2`, de, ate));
  if (tab(db, 'iqnorth_reembolsos_dia') && (P.p === 'todos' || P.p === 'iqnorth')) reembolsos.push(...lista(`select 'iqnorth' produto, motivo_categoria motivo, sum(qtde) qtde, sum(valor_brl) valor from iqnorth_reembolsos_dia where ${W} and qtde>0 group by 2`, de, ate));
  const dispositivos = [];
  if (tab(db, 'fytform_pais_dispositivo_dia') && incl('fytform')) dispositivos.push(...lista(`select 'fytform' produto, pais, dispositivo, sum(cadastros) cadastros, sum(pagantes) pagantes from fytform_pais_dispositivo_dia where ${W} group by 2,3 order by cadastros desc`, de, ate));
  if (tab(db, 'partiugringa_dispositivo_dia') && incl('partiugringa')) dispositivos.push(...lista(`select 'partiugringa' produto, null pais, dispositivo, sum(cadastros) cadastros, sum(pagantes) pagantes from partiugringa_dispositivo_dia where ${W} group by 3 order by cadastros desc`, de, ate));
  const uso = tab(db, 'partiugringa_uso_dia') && incl('partiugringa') ? lista(`select recurso, sum(eventos) eventos, sum(pessoas) pessoas, sum(concluidos) concluidos, sum(falhas) falhas, round(avg(tempo_medio_s),1) tempo_s from partiugringa_uso_dia where ${W} group by 1 order by eventos desc`, de, ate) : [];
  const siteRune = tab(db, 'runemoire_site_detalhe_dia') && incl('runemoire') ? lista(`select pais, dispositivo, origem, sum(visitas) visitas, sum(cadastros) cadastros from runemoire_site_detalhe_dia where ${W} group by 1,2,3 order by visitas desc limit 20`, de, ate) : [];
  const audiencia = tab(db, 'runemoire_audiencia_dia') && incl('runemoire') ? lista('select canal, metrica, valor, estado, detalhe, dia from runemoire_audiencia_dia where dia=(select max(dia) from runemoire_audiencia_dia) order by canal') : [];
  return { periodo: P, pix, email, uptime, coortes, ltv, ltvH2h, ltvIq, testesIq, paginasIq, vendasDetalhe, lojas, reembolsos, dispositivos, uso, siteRune, audiencia, base: ultimoDia(db) };
}
