// Painel DC Solutions: front sem dependências. Gráficos em SVG feitos à mão.
const PROD = {
  fytform: { nome: 'Fytform', cor: '#6aa81a', logo: '/logos/fytform.svg' },
  iqnorth: { nome: 'IQNorth', cor: '#4b45d6', logo: '/logos/iqnorth.svg' },
  partiugringa: { nome: 'PartiuGringa', cor: '#e0a020', logo: '/logos/partiugringa.svg' },
  h2h: { nome: 'H2H', cor: '#0f9d8a', logo: '/logos/h2hscout.svg' },
  runemoire: { nome: 'Runemoire', cor: '#c4472a', logo: '/logos/runemoire.svg' },
};
const LISTA = Object.keys(PROD);
const brl = (n) => (n == null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const brl0 = (n) => (n == null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
const num = (n) => (n == null ? '—' : Math.round(n).toLocaleString('pt-BR'));
const dec = (n, d = 2) => (n == null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (n, d = 1) => (n == null ? '—' : dec(n, d) + '%');
const xr = (n) => (n == null ? '—' : dec(n, 2) + '×');
const dBR = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '—');
const dBRfull = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const svgEl = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; };
const ICON = {
  inicio: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', produtos: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  operacao: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>', ads: '<path d="M3 12v-2l16-6v16L3 14z"/><path d="M7 14l1 6h3l-1-5"/>', criativos: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', midia: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', trafego: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', vendas: '<path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/>', saude: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
};
function icon(n) { const s = svgEl('svg', { viewBox: '0 0 24 24' }); s.innerHTML = ICON[n]; return s; }

// ---------- estado ----------
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const addDias = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
function intervalo(preset) {
  const t = hoje();
  switch (preset) {
    case '7d': return [addDias(t, -6), t];
    case '30d': return [addDias(t, -29), t];
    case 'anterior': { const fim = addDias(t.slice(0, 8) + '01', -1); return [fim.slice(0, 8) + '01', fim]; }
    case 'tudo': return ['2026-10-30', t];
    default: return [t.slice(0, 8) + '01', t];
  }
}
let S = (() => { try { return JSON.parse(localStorage.getItem('painel.filtros')) || null; } catch { return null; } })() || { preset: 'mes', p: 'todos' };
if (S.preset !== 'custom') [S.de, S.ate] = intervalo(S.preset);
const salva = () => localStorage.setItem('painel.filtros', JSON.stringify(S));

function rota() { const [, a, b] = (location.hash || '#/').split('?')[0].split('/'); return { pagina: a || 'inicio', sub: b }; }
const qs = () => `de=${S.de}&ate=${S.ate}&p=${S.p}`;
async function api(path) {
  const r = await fetch(`/api/${path}${path.includes('?') ? '&' : '?'}${qs()}`, { cache: 'no-store' });
  if (r.status === 401) { location.replace('/login'); throw new Error('sessão'); }
  if (!r.ok) throw new Error('Falha ao carregar os dados.');
  return r.json();
}

// ---------- componentes ----------
function delta(atual, prev, { inverso = false, neutro = false } = {}) {
  if (prev == null || atual == null || !prev) return h('span', { class: 'delta flat', title: 'Sem dados no período anterior para comparar' }, 'sem base');
  const v = ((atual - prev) / Math.abs(prev)) * 100;
  const cls = Math.abs(v) < 0.5 || neutro ? 'flat' : (v > 0) !== inverso ? 'up' : 'down';
  return h('span', { class: `delta ${cls}` }, (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + dec(Math.abs(v), 0) + '%');
}
function kpi(rotulo, valor, atual, prev, fmtPrev, opt = {}) {
  return h('div', { class: 'card kpi' }, h('div', { class: 'l' }, rotulo, opt.dica && h('span', { title: opt.dica }, 'ⓘ')),
    h('div', { class: 'v' }, valor), h('div', { class: 'd' }, delta(atual, prev, opt), h('span', { class: 'nota' }, prev ? `antes: ${fmtPrev(prev)}` : opt.sem || '')));
}

function linha(el, { labels, series, fmt = (v) => dec(v, 0), alt = 190, area = true }) {
  el.innerHTML = '';
  const W = Math.max(280, el.clientWidth || 600), H = alt, m = { t: 10, r: 8, b: 22, l: 46 };
  const max = Math.max(1e-9, ...series.flatMap((s) => s.valores.filter((v) => v != null)));
  const niceMax = (() => { const p = 10 ** Math.floor(Math.log10(max)); const f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; })();
  const n = labels.length, x = (i) => m.l + (n <= 1 ? (W - m.l - m.r) / 2 : (i * (W - m.l - m.r)) / (n - 1)), y = (v) => m.t + (1 - v / niceMax) * (H - m.t - m.b);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, height: H });
  for (let i = 0; i <= 4; i++) {
    const v = (niceMax * i) / 4, yy = y(v);
    svg.append(svgEl('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, stroke: '#e6e8e2' }));
    const t = svgEl('text', { x: m.l - 6, y: yy + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#8a909a' }); t.textContent = fmt(v, true); svg.append(t);
  }
  const passo = Math.ceil(n / Math.max(2, Math.floor((W - m.l) / 62)));
  labels.forEach((l, i) => { if (i % passo === 0 || i === n - 1) { const t = svgEl('text', { x: x(i), y: H - 5, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle', 'font-size': 11, fill: '#8a909a' }); t.textContent = dBR(l); svg.append(t); } });
  const bw = Math.max(2, Math.min(26, ((W - m.l - m.r) / Math.max(n, 1)) * 0.7));
  series.forEach((s) => {
    if (s.barras) {
      s.valores.forEach((v, i) => { if (v) svg.append(svgEl('rect', { x: x(i) - bw / 2, y: y(v), width: bw, height: Math.max(1, H - m.b - y(v)), rx: 2, fill: s.cor, opacity: 0.9 })); });
    } else {
      const pts = s.valores.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
      if (!pts.length) return;
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
      if (area && n > 1) svg.append(svgEl('path', { d: `${d}L${pts.at(-1)[0]},${H - m.b}L${pts[0][0]},${H - m.b}Z`, fill: s.cor, opacity: 0.12 }));
      svg.append(svgEl('path', { d, fill: 'none', stroke: s.cor, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      if (pts.length === 1) svg.append(svgEl('circle', { cx: pts[0][0], cy: pts[0][1], r: 4, fill: s.cor }));
    }
  });
  const guia = svgEl('line', { y1: m.t, y2: H - m.b, stroke: '#1f2d4d', 'stroke-opacity': 0.25, style: 'display:none' }); svg.append(guia);
  const t = h('div', { class: 'tip', style: 'display:none' });
  el.append(svg, t);
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(n <= 1 ? 0 : ((px - m.l) / (W - m.l - m.r)) * (n - 1))));
    guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.style.display = '';
    t.style.display = ''; t.style.left = `${(x(i) / W) * r.width}px`; t.style.top = `${m.t + 24}px`;
    t.replaceChildren(h('b', null, dBRfull(labels[i])), ...series.flatMap((s) => [h('span', { style: `color:${s.cor === '#1f2d4d' ? '#cfd8ee' : s.cor}` }, '● '), `${s.nome}: ${fmt(s.valores[i] ?? 0)}`, h('br')]));
  });
  svg.addEventListener('pointerleave', () => { guia.style.display = 'none'; t.style.display = 'none'; });
}
function grafico({ alt, ...cfg }, titulo, sub) {
  const box = h('div', { class: 'chart' });
  const c = h('div', { class: 'card' }, titulo && h('h3', null, titulo), sub && h('div', { class: 'sub' }, sub),
    cfg.series.length > 1 && h('div', { class: 'leg' }, cfg.series.map((s) => h('span', null, h('i', { style: `background:${s.cor}` }), s.nome))), box);
  const draw = () => linha(box, { ...cfg, alt: alt || 190 });
  new ResizeObserver(() => { if (box.isConnected && box.clientWidth) draw(); }).observe(box);
  return c;
}
function spark(valores, cor, w = 120, hgt = 34) {
  const max = Math.max(...valores, 1e-9), n = valores.length;
  const pts = valores.map((v, i) => [(i * (w - 2)) / Math.max(n - 1, 1) + 1, hgt - 3 - (v / max) * (hgt - 8)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const s = svgEl('svg', { viewBox: `0 0 ${w} ${hgt}`, width: '100%', height: hgt, preserveAspectRatio: 'none' });
  s.append(svgEl('path', { d: `${d}L${w - 1},${hgt}L1,${hgt}Z`, fill: cor, opacity: 0.14 }), svgEl('path', { d, fill: 'none', stroke: cor, 'stroke-width': 1.8, 'vector-effect': 'non-scaling-stroke' }));
  return s;
}
function tabela(cols, linhas, { vazio: msg = 'Sem dados no período.', ordem } = {}) {
  if (!linhas.length) return h('div', { class: 'vazio' }, msg);
  let sk = ordem ?? null, asc = false;
  const wrap = h('div', { class: 'tw' });
  const draw = () => {
    const rows = [...linhas];
    if (sk != null) rows.sort((a, b) => { const A = cols[sk].v(a) ?? -Infinity, B = cols[sk].v(b) ?? -Infinity; const r = A > B ? 1 : A < B ? -1 : 0; return asc ? r : -r; });
    wrap.replaceChildren(h('table', null, h('thead', null, h('tr', null, cols.map((c, i) => h('th', { class: sk === i ? 's' + (asc ? ' asc' : '') : '', onclick: () => { asc = sk === i ? !asc : false; sk = i; draw(); } }, c.t)))),
      h('tbody', null, rows.map((r) => h('tr', null, cols.map((c) => h('td', null, c.f ? c.f(r) : c.v(r))))))));
  };
  draw(); return wrap;
}
const sec = (t, s) => h('div', { class: 'sec' }, h('h2', null, t), s && h('span', null, s));
const vazio = (t) => h('div', { class: 'vazio' }, t);
const prodTag = (p) => h('span', null, h('i', { class: 'dot', style: `background:${PROD[p]?.cor || '#999'}` }), PROD[p]?.nome || p);
const pillEstado = (e) => (e === 'bloqueado' ? 'bad' : e === 'pendente' ? 'warn' : e === 'no ar' ? 'ok' : '');

// ---------- páginas ----------
async function paginaInicio() {
  const [d, al] = await Promise.all([api('inicio'), api('alertas')]), a = d.atual, p = d.prev;
  return h('div', { class: 'conteudo' }, blocoAlertas(al, 5),
    h('div', { class: 'grade g6' },
      kpi('Receita confirmada', brl0(a.receita), a.receita, p.receita, brl0),
      kpi('Gasto em anúncios', brl0(a.gasto), a.gasto, p.gasto, brl0, { neutro: true }),
      kpi('ROAS', xr(a.roas), a.roas, p.roas, xr, { dica: 'Receita ÷ gasto, só dos produtos que tiveram anúncio no período' }),
      kpi('CAC', brl(a.cac), a.cac, p.cac, brl, { inverso: true, dica: 'Gasto ÷ novos pagantes, só dos produtos que tiveram anúncio no período' }),
      kpi('Novos pagantes', num(a.novos), a.novos, p.novos, num),
      kpi('MRR', brl0(a.mrr), a.mrr, p.mrr, brl0, { dica: `${a.ativas} assinaturas ativas no fim do período`, sem: `${num(a.ativas)} assinaturas ativas` })),
    h('div', { class: 'nota' }, `Período: ${dBRfull(d.periodo.de)} a ${dBRfull(d.periodo.ate)} (${d.periodo.dias} dias), comparado com ${dBRfull(d.periodo.pde)} a ${dBRfull(d.periodo.pate)}. Os dados começam em 30/10/2026; onde não há histórico anterior aparece "sem base".`),
    h('div', { class: 'grade g2' },
      grafico({ labels: d.serie.map((x) => x.dia), series: [{ nome: 'Receita', cor: '#1f2d4d', valores: d.serie.map((x) => x.receita) }], fmt: (v, e) => (e ? num(v) : brl(v)) }, 'Receita por dia', 'Pedidos pagos e confirmados'),
      grafico({ labels: d.serie.map((x) => x.dia), series: [{ nome: 'Gasto', cor: '#ff7a59', valores: d.serie.map((x) => x.gasto), barras: true }], fmt: (v, e) => (e ? num(v) : brl(v)) }, 'Gasto em anúncios por dia', 'Meta Ads e Google Ads')),
    sec('Produtos', 'clique para abrir a página do produto'),
    h('div', { class: 'grade g3' }, d.cards.map(cardProduto)));
}
function cardProduto(c) {
  const P = PROD[c.produto], k = c.kpi;
  return h('a', { class: 'card pcard', href: `#/produto/${c.produto}` },
    h('div', { class: 'cab' }, h('img', { src: P.logo, alt: '' }), h('b', null, P.nome), h('span', { style: 'margin-left:auto' }, delta(k.receita, c.prev.receita))),
    h('div', { style: 'height:34px' }, spark(c.serie, P.cor)),
    h('div', { class: 'num' }, h('div', null, h('small', null, 'Receita'), h('strong', null, brl0(k.receita))), h('div', null, h('small', null, 'Novos pagantes'), h('strong', null, num(k.novos))),
      h('div', null, h('small', null, 'Cadastros'), h('strong', null, k.cadastros ? num(k.cadastros) : '—')), h('div', null, h('small', null, 'Gasto em anúncios'), h('strong', null, c.gasto ? brl0(c.gasto) : '—'))),
    h('div', null, c.status.length ? c.status.map((s) => h('span', { class: `pill ${pillEstado(s.estado)}` }, `${s.item.replace(/_/g, ' ')}: ${s.estado}`)) : h('span', { class: 'pill' }, 'sem status registrado')));
}
async function paginaProdutos() {
  const d = await api('inicio');
  return h('div', { class: 'conteudo' }, h('div', { class: 'grade g3' }, d.cards.map(cardProduto)));
}

function funilEtapas(funil, cor) {
  const principal = funil.filter((e) => !e.etapa.startsWith('passo_')), passos = funil.filter((e) => e.etapa.startsWith('passo_'));
  const barra = (lista) => {
    const topo = Math.max(1, ...lista.map((e) => e.pessoas));
    return h('div', { class: 'funil' }, lista.map((e, i) => {
      const ant = i ? lista[i - 1].pessoas : null;
      return h('div', { class: 'fl' }, h('span', null, e.etapa.replace(/^passo_/, '').replace(/_/g, ' ')), h('div', { class: 'b' }, h('i', { style: `width:${(e.pessoas / topo) * 100}%;background:${cor}` })), h('strong', null, num(e.pessoas)), h('em', { title: 'em relação à etapa anterior' }, ant ? pct((e.pessoas / ant) * 100, 0) : ''));
    }));
  };
  return h('div', null, principal.length ? barra(principal) : vazio('Sem etapas.'), passos.length ? h('details', null, h('summary', null, `Ver as ${passos.length} etapas do formulário`), barra(passos)) : null);
}

async function paginaProduto(p) {
  if (!PROD[p]) return h('div', { class: 'conteudo' }, vazio('Produto não encontrado.'));
  const d = await api(`produto?p=${p}`), k = d.kpi, kp = d.prev, P = PROD[p];
  const rec = d.recorrencia, ult = rec.at(-1);
  const out = h('div', { class: 'conteudo' });
  out.append(
    h('div', { class: 'cab-prod' }, h('img', { src: P.logo, alt: '' }), h('div', null, h('div', { class: 'nota' }, 'Resumo do período'), h('div', { style: 'font:700 18px var(--cond)' }, `${dBRfull(d.periodo.de)} a ${dBRfull(d.periodo.ate)}`))),
    h('div', { class: 'grade g4' },
      kpi('Receita confirmada', brl0(k.receita), k.receita, kp.receita, brl0),
      kpi('Novos pagantes', num(k.novos), k.novos, kp.novos, num),
      kpi('Cadastros', k.cadastros ? num(k.cadastros) : '—', k.cadastros, kp.cadastros, num),
      kpi('Pix pendentes', num(k.pix), k.pix, kp.pix, num, { neutro: true })),
    h('div', { class: 'grade g4' },
      kpi('Reembolsos', brl0(k.reembolsos), k.reembolsos, kp.reembolsos, brl0, { inverso: true }),
      kpi('Gasto em anúncios', k.gasto ? brl0(k.gasto) : '—', k.gasto, kp.gasto, brl0, { neutro: true }),
      kpi('ROAS', xr(k.roas), k.roas, kp.roas, xr),
      kpi('CAC', brl(k.cac), k.cac, kp.cac, brl, { inverso: true })),
    grafico({ labels: d.serie.map((x) => x.dia), series: [{ nome: 'Receita', cor: P.cor, valores: d.serie.map((x) => x.receita) }], fmt: (v, e) => (e ? num(v) : brl(v)) }, 'Receita por dia'),
    sec('Funil', 'do primeiro contato ao pagamento'),
    h('div', { class: 'card' }, h('div', { class: 'sub' }, 'Pessoas por etapa, somadas dia a dia. O percentual é a conversão sobre a etapa anterior.'), !d.funil.length ? vazio(p === 'runemoire' ? 'O Runemoire ainda não vende. Veja o site abaixo.' : 'A coleta do funil deste produto ainda não enviou dados para o painel.') : funilEtapas(d.funil, P.cor)));
  if (p !== 'runemoire') {
    out.append(sec('Recorrência e estornos'),
      rec.length ? h('div', { class: 'grade g4' },
        h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Assinaturas ativas'), h('div', { class: 'v' }, num(ult.ativas)), h('div', { class: 'd nota' }, `em ${dBRfull(ult.dia)}`)),
        h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'MRR'), h('div', { class: 'v' }, brl0(ult.mrr)), h('div', { class: 'd nota' }, `a receber: ${brl(ult.a_receber)}`)),
        h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Novas / canceladas'), h('div', { class: 'v' }, `${num(rec.reduce((s, x) => s + x.novas, 0))} / ${num(rec.reduce((s, x) => s + x.cancelamentos, 0))}`), h('div', { class: 'd nota' }, 'no período')),
        h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Estornos / chargebacks'), h('div', { class: 'v' }, `${brl0(rec.reduce((s, x) => s + x.estornos, 0))} / ${num(rec.reduce((s, x) => s + x.chargebacks, 0))}`), h('div', { class: 'd nota' }, 'no período')))
        : vazio('A coleta de recorrência deste produto ainda não enviou dados para o painel.'));
    if (rec.length > 1) out.append(grafico({ labels: rec.map((x) => x.dia), series: [{ nome: 'MRR', cor: P.cor, valores: rec.map((x) => x.mrr) }], fmt: (v, e) => (e ? num(v) : brl(v)) }, 'MRR por dia'));
  }
  if (d.site.length) out.append(sec(d.siteInfo ? 'Site' : 'Site do jogo'), grafico({ labels: d.site.map((x) => x.dia), series: [{ nome: d.siteInfo ? 'Visitas humanas' : 'Visitas', cor: P.cor, valores: d.site.map((x) => x.visitas) }, { nome: 'Cadastros', cor: '#1f2d4d', valores: d.site.map((x) => x.cadastros) }] }, d.siteInfo?.titulo || 'Visitas e cadastros no site', d.siteInfo?.fonte || 'runemoire.com'));
  if (d.ab.length) out.append(sec('Testes A/B'), h('div', { class: 'card' }, tabela([{ t: 'Teste', v: (r) => r.experimento }, { t: 'Variante', v: (r) => r.variante }, { t: 'Evento', v: (r) => r.evento }, { t: 'Tela', v: (r) => r.tela }, { t: 'Pessoas', v: (r) => r.pessoas, f: (r) => num(r.pessoas) }, { t: 'Eventos', v: (r) => r.eventos, f: (r) => num(r.eventos) }], d.ab)));
  const sess = d.ga.reduce((s, x) => s + x.sessoes, 0);
  out.append(sec('Origem do tráfego', 'Google Analytics e vendas por UTM'),
    h('div', { class: 'grade g2' },
      h('div', { class: 'card' }, h('h3', null, 'Sessões por origem'), h('div', { class: 'sub' }, `${num(sess)} sessões no período (GA4)`), tabela([{ t: 'Origem / meio', v: (r) => r.origem }, { t: 'Sessões', v: (r) => r.sessoes, f: (r) => num(r.sessoes) }, { t: 'Usuários', v: (r) => r.usuarios, f: (r) => num(r.usuarios) }, { t: 'Novos', v: (r) => r.novos, f: (r) => num(r.novos) }, { t: 'Eventos-chave', v: (r) => r.eventos, f: (r) => num(r.eventos) }], d.origem, { ordem: 1, vazio: 'Sem sessões no período.' })),
      h('div', { class: 'card' }, h('h3', null, 'Vendas por campanha (UTM)'), h('div', { class: 'sub' }, 'O que gerou cadastro e receita'), tabela([{ t: 'Origem / campanha', v: (r) => r.origem + ' / ' + r.campanha, f: (r) => h('span', null, r.origem, h('span', { class: 'tag' }, r.meio), h('div', { class: 'nota' }, r.campanha)) }, { t: 'Cadastros', v: (r) => r.cadastros, f: (r) => num(r.cadastros) }, { t: 'Pagantes', v: (r) => r.novos, f: (r) => num(r.novos) }, { t: 'Receita', v: (r) => r.receita, f: (r) => brl(r.receita) }], d.utm, { ordem: 3 }))),
    sec('SEO', 'Google Search Console, com atraso de cerca de 2 dias'));
  const cl = d.seo.reduce((s, x) => s + x.cliques, 0), im = d.seo.reduce((s, x) => s + x.impressoes, 0), com = d.seo.filter((x) => x.impressoes);
  const pos = com.length ? com.reduce((s, x) => s + x.posicao * x.impressoes, 0) / com.reduce((s, x) => s + x.impressoes, 0) : null;
  out.append(h('div', { class: 'grade g4' },
    h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Cliques'), h('div', { class: 'v' }, num(cl))),
    h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Impressões'), h('div', { class: 'v' }, num(im))),
    h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'CTR'), h('div', { class: 'v' }, pct(im ? (cl / im) * 100 : null))),
    h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Posição média'), h('div', { class: 'v' }, pos ? dec(pos, 1) : '—'))));
  if (im) out.append(grafico({ labels: d.seo.map((x) => x.dia), series: [{ nome: 'Impressões', cor: '#8fb4ff', valores: d.seo.map((x) => x.impressoes) }, { nome: 'Cliques', cor: P.cor, valores: d.seo.map((x) => x.cliques) }] }, 'Busca orgânica por dia'));
  if (p === 'h2h') out.append(sec('Lojas de aplicativo'), d.lojas.length ? h('div', { class: 'card' }, tabela([{ t: 'Dia', v: (r) => r.dia, f: (r) => dBRfull(r.dia) }, { t: 'Loja', v: (r) => r.loja }, { t: 'Instalações', v: (r) => r.instalacoes, f: (r) => num(r.instalacoes) }, { t: 'Ativas', v: (r) => r.instalacoes_ativas, f: (r) => num(r.instalacoes_ativas) }, { t: 'Nota', v: (r) => r.avaliacao_media, f: (r) => dec(r.avaliacao_media, 1) }], d.lojas, { ordem: 0 })) : vazio('Os números das lojas do H2H ainda não chegaram ao painel.'));
  out.append(sec('Status do produto'), d.status.length ? h('div', { class: 'card' }, d.status.map((s) => h('div', { style: 'padding:8px 0;border-bottom:1px solid var(--linha)' }, h('span', { class: `pill ${pillEstado(s.estado)}` }, s.estado), h('b', null, s.item.replace(/_/g, ' ')), h('div', { class: 'nota' }, s.detalhe || ''), h('div', { class: 'nota' }, `atualizado em ${dBRfull(s.dia)}`)))) : vazio('Este produto ainda não registra status no painel.'));
  return out;
}

async function paginaAds() {
  const d = await api('ads'), a = d.atual, p = d.prev;
  const cli = d.redes.reduce((s, r) => s + r.cliques, 0), imp = d.redes.reduce((s, r) => s + r.impressoes, 0);
  const cols = (nome) => [
    { t: nome, v: (r) => r.nome, f: (r) => h('span', null, r.nome, r.rede && h('span', { class: 'tag' }, r.rede)) }, { t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) },
    { t: 'Gasto', v: (r) => r.gasto, f: (r) => brl(r.gasto) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) },
    { t: 'CTR', v: (r) => r.ctr, f: (r) => pct(r.ctr) }, { t: 'CPC', v: (r) => r.cpc, f: (r) => brl(r.cpc) }, { t: 'Resultados', v: (r) => r.resultados, f: (r) => num(r.resultados) }, { t: 'Custo/resultado', v: (r) => r.cpa, f: (r) => brl(r.cpa) },
  ];
  const google0 = d.redes.find((r) => r.rede === 'google' && !r.gasto) || (!d.redes.some((r) => r.rede === 'google') && d.campanhas.some((c) => c.rede === 'google'));
  return h('div', { class: 'conteudo' },
    h('div', { class: 'grade g6' },
      kpi('Gasto', brl0(a.gasto), a.gasto, p.gasto, brl0, { neutro: true }),
      kpi('Impressões', num(imp), imp, null, num), kpi('Cliques', num(cli), cli, null, num),
      kpi('CTR', pct(imp ? (cli / imp) * 100 : null), null, null, pct), kpi('ROAS', xr(a.roas), a.roas, p.roas, xr, { dica: 'Receita ÷ gasto dos produtos com anúncio' }),
      kpi('CAC', brl(a.cac), a.cac, p.cac, brl, { inverso: true, dica: 'Gasto ÷ novos pagantes dos produtos com anúncio' })),
    google0 && h('div', { class: 'nota' }, 'Google Ads: as campanhas de marca estão ativas, mas a API devolve custo e impressões zerados nos últimos 30 dias.'),
    grafico({ labels: d.serie.map((x) => x.dia), series: [{ nome: 'Gasto', cor: '#ff7a59', valores: d.serie.map((x) => x.gasto), barras: true }], fmt: (v, e) => (e ? num(v) : brl(v)) }, 'Gasto por dia'),
    sec('Por rede'),
    h('div', { class: 'card' }, tabela([{ t: 'Rede', v: (r) => r.rede, f: (r) => (r.rede === 'meta' ? 'Meta Ads' : 'Google Ads') }, { t: 'Gasto', v: (r) => r.gasto, f: (r) => brl(r.gasto) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) }, { t: 'CTR', v: (r) => r.ctr, f: (r) => pct(r.ctr) }, { t: 'CPC', v: (r) => r.cpc, f: (r) => brl(r.cpc) }, { t: 'CPM', v: (r) => r.cpm, f: (r) => brl(r.cpm) }, { t: 'Resultados', v: (r) => r.resultados, f: (r) => num(r.resultados) }], d.redes, { vazio: 'Sem gasto no período.' })),
    sec('Por produto', 'gasto contra o que o produto faturou no mesmo período'),
    h('div', { class: 'card' }, tabela([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Gasto', v: (r) => r.gasto, f: (r) => brl(r.gasto) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) }, { t: 'Novos pagantes', v: (r) => r.novos, f: (r) => num(r.novos) }, { t: 'Receita', v: (r) => r.receita, f: (r) => brl(r.receita) }, { t: 'ROAS', v: (r) => r.roas, f: (r) => xr(r.roas) }, { t: 'CAC', v: (r) => r.cac, f: (r) => brl(r.cac) }], d.porProduto, { ordem: 1 })),
    sec('Campanhas'), h('div', { class: 'card' }, tabela(cols('Campanha'), d.campanhas, { ordem: 2 })),
    sec('Anúncios', 'Meta Ads, por peça'), h('div', { class: 'card' }, tabela(cols('Anúncio'), d.anuncios, { ordem: 2, vazio: 'Sem anúncios com gasto no período.' })));
}

async function paginaCriativos() {
  const d = await api('criativos');
  let chave = 'gasto', cres = false;
  const ordens = { gasto: ['Gasto', (i) => i.gasto], ctr: ['CTR', (i) => i.ctr], cpa: ['Custo por resultado', (i) => i.cpa], resultados: ['Resultados', (i) => i.resultados], hook: ['Hook rate', (i) => i.hook], roas: ['ROAS', (i) => i.roas] };
  const grade = h('div', { class: 'galeria' });
  const btnDir = h('button', { class: 'chip', onclick: () => { cres = !cres; desenha(); } }, '');
  const selOrd = h('select', { class: 'sel', 'aria-label': 'Ordenar por', onchange: (e) => { chave = e.target.value; desenha(); } }, Object.entries(ordens).map(([k, [t]]) => h('option', { value: k }, `Ordenar por ${t.toLowerCase()}`)));
  function desenha() {
    const f = ordens[chave][1];
    const itens = [...d.itens].sort((a, b) => { const A = f(a), B = f(b); if (A == null && B == null) return 0; if (A == null) return 1; if (B == null) return -1; return cres ? A - B : B - A; });
    btnDir.textContent = cres ? '↑ crescente' : '↓ decrescente';
    const ranq = d.itens.filter((i) => i.gasto > 0 && i.ctr != null).sort((a, b) => b.ctr - a.ctr);
    const melhor = ranq[0]?.id, pior = ranq.length > 2 ? ranq.at(-1).id : null;
    grade.replaceChildren(...itens.map((i) => cartaoCriativo(i, i.id === melhor, i.id === pior)));
  }
  desenha();
  return h('div', { class: 'conteudo' }, h('div', { class: 'nota' }, `${d.itens.length} anúncios com gasto no período, ${d.comMiniatura} com miniatura. Métricas do Meta Ads; o selo marca o melhor e o pior CTR.`),
    h('div', { class: 'per' }, selOrd, btnDir), d.itens.length ? grade : vazio('Nenhum anúncio com gasto neste período e produto.'));
}
function placeholder(i) { const cor = PROD[i.produto]?.cor || '#1f2d4d'; return h('div', { class: 'ph', style: `background:linear-gradient(160deg,${cor},#1f2d4d)` }, h('span', null, i.nome), h('small', null, i.tipo === 'video' ? 'vídeo, miniatura ainda não coletada' : 'miniatura ainda não coletada')); }
function cartaoCriativo(i, top, low) {
  const img = i.miniatura ? h('img', { src: i.miniatura, alt: i.nome, loading: 'lazy', referrerpolicy: 'no-referrer' }) : placeholder(i);
  if (i.miniatura) img.addEventListener('error', () => img.replaceWith(placeholder(i)));
  return h('button', { class: 'cr', onclick: () => abre(i) },
    h('div', { class: 'img' }, img, (top || low) && h('span', { class: `rk ${top ? 'top' : 'low'}` }, top ? 'Melhor CTR' : 'Pior CTR')),
    h('div', { class: 'corpo' }, h('div', { class: 'nm', title: i.nome }, i.nome), h('div', { class: 'nota' }, prodTag(i.produto), i.status ? ` · ${i.status}` : ''),
      h('div', { class: 'mt' }, [['Gasto', brl(i.gasto)], ['CTR', pct(i.ctr)], ['Resultados', num(i.resultados)], ['Custo/res.', brl(i.cpa)], ['Hook rate', i.hook == null ? '—' : pct(i.hook)], ['ROAS', i.roas == null ? '—' : xr(i.roas)]].map(([a, b]) => h('div', null, h('small', null, a), h('strong', null, b))))));
}
function abre(i) {
  const fecha = () => m.remove();
  const m = h('div', { class: 'modal', onclick: (e) => e.target === m && fecha() }, h('div', null,
    h('div', { class: 'img' }, i.miniatura ? h('img', { src: i.miniatura, alt: i.nome, referrerpolicy: 'no-referrer' }) : placeholder(i)),
    h('div', { class: 'tx' }, h('button', { class: 'fechar', onclick: fecha, 'aria-label': 'Fechar' }, '×'), h('h3', null, i.nome), h('div', { class: 'nota' }, prodTag(i.produto), ` · ${i.rede === 'meta' ? 'Meta Ads' : 'Google Ads'} · ${dBRfull(i.desde)} a ${dBRfull(i.ate)}`),
      i.titulo && h('p', null, h('b', null, 'Título: '), i.titulo), i.angulo && h('p', null, h('b', null, 'Ângulo: '), i.angulo), i.texto && h('p', null, i.texto),
      h('table', null, h('tbody', null, [['Gasto', brl(i.gasto)], ['Impressões', num(i.impressoes)], ['Cliques', num(i.cliques)], ['CTR', pct(i.ctr)], ['CPC', brl(i.cpc)], ['CPM', brl(i.cpm)], ['Leads', num(i.leads)], ['Cadastros', num(i.cadastros)], ['Checkouts', num(i.checkouts)], ['Compras', num(i.compras)], ['Custo por resultado', brl(i.cpa)], ['Hook rate', i.hook == null ? '—' : pct(i.hook)], ['ROAS', i.roas == null ? '—' : xr(i.roas)]].map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, b))))))));
  document.body.append(m);
}

async function paginaSaude() {
  const [d, al] = await Promise.all([api('saude'), api('alertas')]);
  const cont = { ok: 0, sem_entrega: 0, atrasado: 0, sem_dados: 0, sem_tabela: 0 }; d.fontes.forEach((f) => cont[f.estado]++);
  const rot = { ok: 'Em dia', sem_entrega: 'Sem anúncio no ar', atrasado: 'Atrasada', sem_dados: 'Sem dados', sem_tabela: 'Tabela ausente' };
  return h('div', { class: 'conteudo' },
    h('div', { class: 'grade g4' },
      h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Fontes em dia'), h('div', { class: 'v' }, `${cont.ok + cont.sem_entrega} de ${d.fontes.length}`)),
      h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Atrasadas'), h('div', { class: 'v' }, num(cont.atrasado))),
      h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Sem dados ainda'), h('div', { class: 'v' }, num(cont.sem_dados + cont.sem_tabela))),
      h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Cópia do banco'), h('div', { class: 'v', style: 'font-size:24px;white-space:normal' }, new Date(d.base.copia).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })), h('div', { class: 'd nota' }, 'renovada a cada 5 min'))),
    blocoAlertas(al),
    h('div', { class: 'card' }, h('h3', null, 'Fontes de dados'), h('div', { class: 'sub' }, 'Cada coleta grava uma tabela diária. "Atrasada" quer dizer que o último dia está mais velho do que a coleta deveria entregar.'),
      tabela([{ t: 'Fonte', v: (r) => r.nome, f: (r) => h('span', null, h('i', { class: `dot ${r.estado}` }), r.nome) }, { t: 'Situação', v: (r) => r.estado, f: (r) => rot[r.estado] }, { t: 'Último dia', v: (r) => r.ultimo_dia, f: (r) => dBRfull(r.ultimo_dia) }, { t: 'Atraso (dias)', v: (r) => r.atraso, f: (r) => (r.atraso == null ? '—' : num(r.atraso)) }, { t: 'Gravado em', v: (r) => r.gravado_em, f: (r) => (r.gravado_em ? r.gravado_em.replace('T', ' ').replace('Z', '').slice(0, 16) : '—') }, { t: 'Linhas', v: (r) => r.linhas, f: (r) => num(r.linhas) }], d.fontes)));
}

// ---------- v3: alertas, mídia detalhada, tráfego, vendas ----------
const barra = (v, max, cor = '#1f2d4d') => h('span', { class: 'bar' }, h('i', { style: `width:${max ? Math.max(2, (v / max) * 100) : 0}%;background:${cor}` }));
const NIVEL = { alto: ['bad', 'Urgente'], medio: ['warn', 'Atenção'], baixo: ['', 'Aviso'] };
function blocoAlertas(d, limite) {
  if (!d.alertas.length) return h('div', { class: 'card alertas ok' }, h('h3', null, 'Alertas'), h('div', { class: 'nota' }, 'Nenhum alerta agora. Conversão, gasto, frequência dos anúncios e coletas estão dentro do esperado.'));
  const itens = limite ? d.alertas.slice(0, limite) : d.alertas;
  return h('div', { class: 'card alertas' }, h('h3', null, `Alertas (${d.alertas.length})`), h('div', { class: 'sub' }, 'Calculados sobre os últimos 7 dias contra os 7 anteriores, e sobre a frescura de cada coleta.'),
    itens.map((a) => h('div', { class: `alerta ${NIVEL[a.nivel][0]}` }, h('span', { class: `pill ${NIVEL[a.nivel][0]}` }, NIVEL[a.nivel][1]), h('div', null, h('b', null, a.titulo), h('div', { class: 'nota' }, a.detalhe))) ),
    limite && d.alertas.length > limite && h('div', { class: 'nota' }, h('a', { href: '#/saude' }, `Ver os outros ${d.alertas.length - limite} na Saúde dos dados`)));
}
async function paginaMidia() {
  const d = await api('midia');
  const tot = d.posicionamento.reduce((s, x) => s + x.gasto, 0), maxH = Math.max(1, ...d.hora.map((x) => x.gasto)), maxD = Math.max(1, ...d.demografia.map((x) => x.gasto));
  const rk = (v) => (!v ? '—' : h('span', { class: `pill ${/BELOW/.test(v) ? 'bad' : /ABOVE/.test(v) ? 'ok' : ''}` }, { ABOVE_AVERAGE: 'Acima da média', AVERAGE: 'Na média', BELOW_AVERAGE_35: 'Abaixo (35%)', BELOW_AVERAGE_20: 'Abaixo (20%)', BELOW_AVERAGE_10: 'Abaixo (10%)' }[v] || v));
  const idades = [...new Set(d.demografia.map((x) => x.idade))];
  return h('div', { class: 'conteudo' },
    h('div', { class: 'nota' }, `Meta Ads, ${dBRfull(d.periodo.de)} a ${dBRfull(d.periodo.ate)}. Mostra onde o dinheiro foi e quem respondeu, para decidir onde cortar e onde pôr mais.`),
    sec('Posicionamento', 'feed, stories, reels… onde o anúncio apareceu'),
    h('div', { class: 'card' }, tabela([{ t: 'Plataforma', v: (r) => r.plataforma }, { t: 'Posicionamento', v: (r) => r.posicionamento }, { t: 'Gasto', v: (r) => r.gasto, f: (r) => h('span', null, brl(r.gasto), ' ', barra(r.gasto, tot)) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'CPM', v: (r) => r.cpm, f: (r) => brl(r.cpm) }, { t: 'CPC', v: (r) => r.cpc, f: (r) => brl(r.cpc) }, { t: 'CTR', v: (r) => r.ctr, f: (r) => pct(r.ctr) }, { t: 'Resultados', v: (r) => r.resultados, f: (r) => num(r.resultados) }], d.posicionamento, { ordem: 2 })),
    sec('Idade e gênero'),
    h('div', { class: 'card' }, tabela([{ t: 'Idade', v: (r) => r.idade }, { t: 'Gênero', v: (r) => r.genero, f: (r) => ({ female: 'Mulheres', male: 'Homens', unknown: 'Não informado' }[r.genero] || r.genero) }, { t: 'Gasto', v: (r) => r.gasto, f: (r) => h('span', null, brl(r.gasto), ' ', barra(r.gasto, maxD, '#ff7a59')) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'CTR', v: (r) => r.ctr, f: (r) => pct(r.ctr) }, { t: 'Resultados', v: (r) => r.resultados, f: (r) => num(r.resultados) }, { t: 'Custo/res.', v: (r) => r.cpa, f: (r) => brl(r.cpa) }], d.demografia, { ordem: 2 })),
    sec('Hora do dia', 'horário de entrega do anúncio'),
    h('div', { class: 'card' }, d.hora.length ? h('div', { class: 'horas' }, d.hora.map((x) => h('div', { title: `${x.hora}h: ${brl(x.gasto)}, ${num(x.cliques)} cliques, ${num(x.resultados)} resultados` }, h('i', { style: `height:${Math.max(2, (x.gasto / maxH) * 100)}%` }), h('small', null, x.hora)))) : vazio('Sem dados de hora no período.')),
    sec('País e dispositivo'),
    h('div', { class: 'card' }, tabela([{ t: 'País', v: (r) => r.pais }, { t: 'Dispositivo', v: (r) => r.dispositivo }, { t: 'Gasto', v: (r) => r.gasto, f: (r) => brl(r.gasto) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) }, { t: 'Resultados', v: (r) => r.resultados, f: (r) => num(r.resultados) }], d.pais, { vazio: 'A Meta ainda não devolveu a quebra por país e dispositivo para este período.' })),
    sec('Fadiga e ranking dos anúncios', 'frequência acima de 3 pede troca de criativo'),
    h('div', { class: 'card' }, tabela([{ t: 'Anúncio', v: (r) => r.nome }, { t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'Frequência média', v: (r) => r.frequencia, f: (r) => h('span', { class: `pill ${r.frequencia >= 3 ? 'bad' : r.frequencia >= 2 ? 'warn' : 'ok'}` }, dec(r.frequencia)) }, { t: 'Qualidade', v: (r) => r.qualidade, f: (r) => rk(r.qualidade) }, { t: 'Engajamento', v: (r) => r.engajamento, f: (r) => rk(r.engajamento) }, { t: 'Conversão', v: (r) => r.conversao, f: (r) => rk(r.conversao) }], d.fadiga, { ordem: 3, vazio: 'Sem dados de frequência no período.' })),
    d.termosGoogle.length > 0 && [sec('Termos de busca (Google Ads)'), h('div', { class: 'card' }, tabela([{ t: 'Termo', v: (r) => r.termo }, { t: 'Gasto', v: (r) => r.gasto, f: (r) => brl(r.gasto) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) }, { t: 'Conversões', v: (r) => r.resultados, f: (r) => num(r.resultados) }], d.termosGoogle))]);
}
async function paginaTrafego() {
  const d = await api('trafego'), g = d.gsc, sess = d.fonte.reduce((s, x) => s + x.sessoes, 0), maxP = Math.max(1, ...d.paginas.map((x) => x.visualizacoes));
  return h('div', { class: 'conteudo' },
    h('div', { class: 'grade g6' },
      kpi('Sessões (GA4)', num(sess), null, null, num), kpi('Usuários', num(d.fonte.reduce((s, x) => s + x.usuarios, 0)), null, null, num), kpi('Eventos-chave', num(d.fonte.reduce((s, x) => s + x.eventos_chave, 0)), null, null, num),
      kpi('Cliques no Google', num(g.cliques), null, null, num), kpi('Impressões', num(g.impressoes), null, null, num), kpi('Posição média', g.posicao == null ? '—' : dec(g.posicao, 1), null, null, dec, { dica: 'Média ponderada pelas impressões' })),
    h('div', { class: 'grade g2' },
      grafico({ labels: d.serieGa.map((x) => x.dia), series: [{ nome: 'Sessões', cor: '#1f2d4d', valores: d.serieGa.map((x) => x.sessoes) }] }, 'Sessões por dia', 'GA4'),
      grafico({ labels: d.serieGsc.map((x) => x.dia), series: [{ nome: 'Cliques', cor: '#6aa81a', valores: d.serieGsc.map((x) => x.cliques) }] }, 'Cliques por dia', 'Search Console (atraso de uns 2 dias)')),
    sec('De onde vem o acesso', 'origem / meio no GA4'),
    h('div', { class: 'card' }, tabela([{ t: 'Origem / meio', v: (r) => r.origem }, { t: 'Sessões', v: (r) => r.sessoes, f: (r) => num(r.sessoes) }, { t: 'Usuários', v: (r) => r.usuarios, f: (r) => num(r.usuarios) }, { t: 'Novos', v: (r) => r.novos, f: (r) => num(r.novos) }, { t: 'Eventos-chave', v: (r) => r.eventos_chave, f: (r) => num(r.eventos_chave) }], d.fonte, { ordem: 1 })),
    h('div', { class: 'grade g2' },
      h('div', null, sec('Países'), h('div', { class: 'card' }, tabela([{ t: 'País', v: (r) => r.pais }, { t: 'Sessões', v: (r) => r.sessoes, f: (r) => num(r.sessoes) }, { t: 'Usuários', v: (r) => r.usuarios, f: (r) => num(r.usuarios) }], d.paises, { ordem: 1 }))),
      h('div', null, sec('Dispositivos'), h('div', { class: 'card' }, tabela([{ t: 'Dispositivo', v: (r) => r.dispositivo }, { t: 'Sessões', v: (r) => r.sessoes, f: (r) => num(r.sessoes) }, { t: 'Usuários', v: (r) => r.usuarios, f: (r) => num(r.usuarios) }], d.dispositivos, { ordem: 1 })))),
    sec('Páginas mais vistas'),
    h('div', { class: 'card' }, tabela([{ t: 'Página', v: (r) => r.pagina }, { t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Visualizações', v: (r) => r.visualizacoes, f: (r) => h('span', null, num(r.visualizacoes), ' ', barra(r.visualizacoes, maxP)) }, { t: 'Usuários', v: (r) => r.usuarios, f: (r) => num(r.usuarios) }, { t: 'Tempo por usuário (s)', v: (r) => r.tempo_medio_s, f: (r) => dec(r.tempo_medio_s, 0) }], d.paginas, { ordem: 2 })),
    sec('Eventos'), h('div', { class: 'card' }, tabela([{ t: 'Evento', v: (r) => r.evento }, { t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Contagem', v: (r) => r.contagem, f: (r) => num(r.contagem) }], d.eventos, { ordem: 2 })),
    sec('Termos que levam ao site', 'Search Console'),
    h('div', { class: 'card' }, tabela([{ t: 'Consulta', v: (r) => r.consulta }, { t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'CTR', v: (r) => r.ctr, f: (r) => pct(r.ctr) }, { t: 'Posição', v: (r) => r.posicao, f: (r) => dec(r.posicao, 1) }], d.consultas, { ordem: 2 })),
    sec('Páginas no Google'), h('div', { class: 'card' }, tabela([{ t: 'Página', v: (r) => r.pagina }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => num(r.cliques) }, { t: 'Impressões', v: (r) => r.impressoes, f: (r) => num(r.impressoes) }, { t: 'CTR', v: (r) => r.ctr, f: (r) => pct(r.ctr) }, { t: 'Posição', v: (r) => r.posicao, f: (r) => dec(r.posicao, 1) }], d.paginasGsc, { ordem: 1 })));
}
async function paginaVendas() {
  const d = await api('vendas'), maxR = Math.max(1, ...d.semana.map((x) => x.receita));
  return h('div', { class: 'conteudo' },
    h('div', { class: 'grade g4' }, kpi('Ticket médio', brl(d.ticket_medio), null, null, brl), kpi('Cadastro → pagante', pct(d.conversao_cadastro_pagante), null, null, pct), kpi('Taxa de reembolso', pct(d.taxa_reembolso), null, null, pct), kpi('Pix pendentes', num(d.pix_pendentes), null, null, num)),
    sec('Por dia da semana', 'quando as vendas acontecem'),
    h('div', { class: 'card' }, tabela([{ t: 'Dia', v: (r) => r.d, f: (r) => r.dia_semana }, { t: 'Receita', v: (r) => r.receita, f: (r) => h('span', null, brl(r.receita), ' ', barra(r.receita, maxR)) }, { t: 'Pedidos', v: (r) => r.pedidos, f: (r) => num(r.pedidos) }, { t: 'Ticket', v: (r) => r.ticket, f: (r) => brl(r.ticket) }, { t: 'Novos pagantes', v: (r) => r.novos, f: (r) => num(r.novos) }, { t: 'Cadastros', v: (r) => r.cadastros, f: (r) => num(r.cadastros) }], d.semana)),
    sec('Por produto'),
    h('div', { class: 'card' }, tabela([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Receita', v: (r) => r.receita, f: (r) => brl(r.receita) }, { t: 'Pedidos', v: (r) => r.pedidos, f: (r) => num(r.pedidos) }, { t: 'Ticket', v: (r) => r.ticket, f: (r) => brl(r.ticket) }, { t: 'Cadastros', v: (r) => r.cadastros, f: (r) => num(r.cadastros) }, { t: 'Novos pagantes', v: (r) => r.novos, f: (r) => num(r.novos) }, { t: 'Conversão', v: (r) => r.conversao, f: (r) => pct(r.conversao) }, { t: 'Reembolsos', v: (r) => r.reembolsos, f: (r) => brl(r.reembolsos) }, { t: 'Pix pendentes', v: (r) => r.pix, f: (r) => num(r.pix) }], d.por_produto, { ordem: 1 })));
}

async function paginaOperacao() {
  const d = await api('operacao'), T = (cols, rows, vz) => h('div', { class: 'card' }, tabela(cols, rows, { vazio: vz }));
  const dias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  return h('div', { class: 'conteudo' },
    h('div', { class: 'nota' }, `Dados que cada produto grava por dia no banco: ${dBRfull(d.periodo.de)} a ${dBRfull(d.periodo.ate)}. Onde falta dado, o motivo aparece escrito.`),
    sec('Disponibilidade (uptime)', 'IQNorth, Fytform, PartiuGringa e Runemoire pela Cloudflare, lida 1 vez por dia (requisições HTTP: dado técnico, não são visitas); H2H sem checagem desde 30/11, só o histórico'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Alvo', v: (r) => r.alvo }, { t: 'Disponibilidade', v: (r) => r.pct, f: (r) => (r.pct == null ? h('span', { class: 'pill' }, 'sem dado') : h('span', { class: `pill ${r.pct >= 99 ? 'ok' : r.pct >= 95 ? 'warn' : 'bad'}` }, pct(r.pct, 2))) }, { t: 'Checagens / requisições', v: (r) => r.total, f: (r) => (r.total == null ? '—' : `${num(r.ok)} de ${num(r.total)}`) }, { t: 'Latência média', v: (r) => r.ms, f: (r) => (r.ms == null ? '—' : `${num(r.ms)} ms`) }], d.uptime, 'Sem dado de uptime no período.'),
    sec('Pix', 'gerado contra pago'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Gerados', v: (r) => r.gerados, f: (r) => num(r.gerados) }, { t: 'Pagos', v: (r) => r.pagos, f: (r) => num(r.pagos) }, { t: 'Expirados', v: (r) => r.expirados, f: (r) => num(r.expirados) }, { t: 'Taxa de pagamento', v: (r) => r.taxa, f: (r) => pct(r.taxa) }], d.pix, 'Sem Pix no período.'),
    sec('E-mail transacional'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Enviados', v: (r) => r.enviados, f: (r) => num(r.enviados) }, { t: 'Entregues', v: (r) => r.entregues, f: (r) => num(r.entregues) }, { t: 'Entrega', v: (r) => r.taxa_entrega, f: (r) => pct(r.taxa_entrega) }, { t: 'Bounces/erros', v: (r) => r.bounces, f: (r) => num(r.bounces) }, { t: 'Abertos', v: (r) => r.abertos, f: (r) => (r.abertos == null ? '—' : num(r.abertos)) }, { t: 'Cliques', v: (r) => r.cliques, f: (r) => (r.cliques == null ? '—' : num(r.cliques)) }], d.email, 'Sem e-mails no período.'),
    h('div', { class: 'nota' }, 'Aberturas e cliques do Fytform aparecem zerados porque o rastreio parece desligado no domínio do Resend.'),
    sec('Coortes semanais', 'cadastros de cada semana e quantos viraram pagantes'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Semana', v: (r) => r.semana, f: (r) => dBRfull(r.semana) }, { t: 'Cadastros', v: (r) => r.cadastros, f: (r) => num(r.cadastros) }, { t: 'Pagantes', v: (r) => r.pagantes, f: (r) => num(r.pagantes) }, { t: 'Conversão', v: (r) => r.conversao, f: (r) => pct(r.conversao) }, { t: 'LTV por pagante', v: (r) => r.ltv_pagante, f: (r) => brl(r.ltv_pagante) }, { t: 'Dias até 1ª compra', v: (r) => r.dias_1a_compra, f: (r) => (r.dias_1a_compra == null ? '—' : dec(r.dias_1a_compra, 1)) }, { t: 'Churn', v: (r) => r.churn, f: (r) => pct(r.churn) }], d.coortes, 'Sem coortes.'),
    d.ltv && h('div', { class: 'nota' }, `Fytform: LTV estimado ${brl(d.ltv.ltv)}; tempo mediano até a 1ª compra ${d.ltv.dias_1a_compra ?? '—'} dia(s).`),
    d.ltvH2h && h('div', { class: 'nota' }, `H2H em ${dBRfull(d.ltvH2h.dia)}: ${num(d.ltvH2h.pagantes)} pagantes, ${num(d.ltvH2h.ativos)} ativos, LTV médio ${brl(d.ltvH2h.ltv)}. A coorte do H2H é a semana da 1ª compra, por isso não tem cadastros nem conversão.`),
    d.ltvIq && h('div', { class: 'nota' }, `IQNorth em ${dBRfull(d.ltvIq.dia)}: LTV estimado ${brl(d.ltvIq.ltv)}; tempo mediano até a 1ª compra ${d.ltvIq.dias == null ? '—' : dec(d.ltvIq.dias, 2)} dia(s). O IQNorth não registra e-mail entregue, só enviado e bounce.`),
    sec('Vendas por hora, plano e método', 'H2H sem hora: o Asaas só informa o dia'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Dia da semana', v: (r) => r.dia_semana, f: (r) => (typeof r.dia_semana === 'number' ? dias[r.dia_semana] : r.dia_semana) }, { t: 'Hora', v: (r) => r.hora, f: (r) => (r.hora == null ? '—' : `${r.hora}h`) }, { t: 'Plano', v: (r) => r.plano }, { t: 'Método', v: (r) => r.metodo }, { t: 'Parcelas', v: (r) => r.parcelas, f: (r) => num(r.parcelas) }, { t: 'Pedidos', v: (r) => r.pedidos, f: (r) => num(r.pedidos) }, { t: 'Receita', v: (r) => r.receita, f: (r) => brl(r.receita) }], d.vendasDetalhe, 'Ainda sem vendas detalhadas no período.'),
    sec('Reembolsos por motivo'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Motivo', v: (r) => r.motivo }, { t: 'Quantidade', v: (r) => r.qtde, f: (r) => num(r.qtde) }, { t: 'Valor', v: (r) => r.valor, f: (r) => brl(r.valor) }], d.reembolsos, 'Nenhum reembolso nem chargeback no período.'),
    sec('Lojas de aplicativo', 'Play Store e App Store'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'Loja', v: (r) => r.loja }, { t: 'Estado', v: (r) => r.estado, f: (r) => (r.estado ? h('span', { class: `pill ${pillEstado(r.estado)}` }, r.estado) : '—') }, { t: 'Instalações', v: (r) => r.instalacoes, f: (r) => (r.instalacoes == null ? '—' : num(r.instalacoes)) }, { t: 'Avaliação', v: (r) => r.avaliacao_media, f: (r) => (r.avaliacao_media == null ? '—' : dec(r.avaliacao_media, 1)) }, { t: 'Detalhe', v: (r) => r.detalhe, f: (r) => r.detalhe || '' }], d.lojas, 'Sem lojas no período.'),
    sec('País e dispositivo dos cadastros'),
    T([{ t: 'Produto', v: (r) => r.produto, f: (r) => prodTag(r.produto) }, { t: 'País', v: (r) => r.pais, f: (r) => r.pais || '—' }, { t: 'Dispositivo', v: (r) => r.dispositivo }, { t: 'Cadastros', v: (r) => r.cadastros, f: (r) => num(r.cadastros) }, { t: 'Pagantes', v: (r) => r.pagantes, f: (r) => num(r.pagantes) }], d.dispositivos, 'Sem dados.'),
    d.testesIq.length > 0 && [sec('Testes do IQNorth por idioma e dispositivo', 'o IQNorth não guarda país'), T([{ t: 'Idioma', v: (r) => r.idioma }, { t: 'Dispositivo', v: (r) => r.dispositivo }, { t: 'Testes iniciados', v: (r) => r.iniciados, f: (r) => num(r.iniciados) }, { t: 'Concluídos', v: (r) => r.concluidos, f: (r) => num(r.concluidos) }, { t: 'Pagantes', v: (r) => r.pagantes, f: (r) => num(r.pagantes) }], d.testesIq, 'Sem dados.')],
    d.paginasIq.length > 0 && [sec('Páginas mais vistas do IQNorth', 'visitantes somados dia a dia'), T([{ t: 'Página', v: (r) => r.pagina }, { t: 'Visualizações', v: (r) => r.visualizacoes, f: (r) => num(r.visualizacoes) }, { t: 'Visitantes por dia (soma)', v: (r) => r.visitas_dia, f: (r) => num(r.visitas_dia) }], d.paginasIq, 'Sem dados.')],
    sec('Uso dos recursos (PartiuGringa)'),
    T([{ t: 'Recurso', v: (r) => r.recurso }, { t: 'Eventos', v: (r) => r.eventos, f: (r) => num(r.eventos) }, { t: 'Pessoas', v: (r) => r.pessoas, f: (r) => num(r.pessoas) }, { t: 'Concluídos', v: (r) => r.concluidos, f: (r) => num(r.concluidos) }, { t: 'Falhas', v: (r) => r.falhas, f: (r) => num(r.falhas) }, { t: 'Tempo médio (s)', v: (r) => r.tempo_s, f: (r) => dec(r.tempo_s, 1) }], d.uso, 'Sem uso registrado.'),
    sec('Site do Runemoire', 'visitas por país, dispositivo e origem'),
    T([{ t: 'País', v: (r) => r.pais }, { t: 'Dispositivo', v: (r) => r.dispositivo }, { t: 'Origem', v: (r) => r.origem }, { t: 'Visitas', v: (r) => r.visitas, f: (r) => num(r.visitas) }, { t: 'Cadastros', v: (r) => r.cadastros, f: (r) => num(r.cadastros) }], d.siteRune, 'Sem dados.'),
    d.audiencia.length > 0 && [sec('Audiência do Runemoire', 'último dia gravado'), T([{ t: 'Canal', v: (r) => r.canal }, { t: 'Métrica', v: (r) => r.metrica }, { t: 'Valor', v: (r) => r.valor, f: (r) => (r.valor == null ? '—' : num(r.valor)) }, { t: 'Estado', v: (r) => r.estado }, { t: 'Detalhe', v: (r) => r.detalhe || '' }], d.audiencia)]);
}

// ---------- casca ----------
const TITULOS = { operacao: 'Operação dos produtos', vendas: 'Vendas', midia: 'Mídia detalhada', trafego: 'Tráfego e SEO', inicio: 'Visão geral', produtos: 'Produtos', ads: 'Ads', criativos: 'Criativos', saude: 'Saúde dos dados' };
function casca() {
  const { pagina, sub } = rota();
  const link = (href, ic, t, on) => h('a', { href, class: on ? 'on' : '' }, icon(ic), t);
  const side = h('aside', { class: 'side' },
    h('a', { class: 'marca', href: '#/' }, h('img', { src: '/icon.svg', alt: '' }), h('span', null, h('b', null, 'DC Solutions'), h('small', null, 'Painel interno'))),
    h('nav', { class: 'nav' }, link('#/', 'inicio', 'Visão geral', pagina === 'inicio'), h('h6', null, 'Produtos'),
      LISTA.map((p) => h('a', { class: `pd ${pagina === 'produto' && sub === p ? 'on' : ''}`, href: `#/produto/${p}` }, h('i', { style: `background:${PROD[p].cor}` }), PROD[p].nome)),
      h('h6', null, 'Marketing'), link('#/ads', 'ads', 'Ads', pagina === 'ads'), link('#/criativos', 'criativos', 'Criativos', pagina === 'criativos'), link('#/midia', 'midia', 'Mídia detalhada', pagina === 'midia'), h('h6', null, 'Análise'), link('#/vendas', 'vendas', 'Vendas', pagina === 'vendas'), link('#/trafego', 'trafego', 'Tráfego e SEO', pagina === 'trafego'), link('#/operacao', 'operacao', 'Operação', pagina === 'operacao'), h('h6', null, 'Sistema'), link('#/saude', 'saude', 'Saúde dos dados', pagina === 'saude')),
    h('div', { class: 'rodape' }, 'contato@dcsolutions.app', h('br'), h('button', { onclick: async () => { await fetch('/api/logout'); location.replace('/login'); } }, 'Sair')));
  const bnav = h('nav', { class: 'bnav' }, [['#/', 'inicio', 'Início', 'inicio'], ['#/produtos', 'produtos', 'Produtos', 'produtos'], ['#/ads', 'ads', 'Ads', 'ads'], ['#/criativos', 'criativos', 'Criativos', 'criativos'], ['#/midia', 'midia', 'Mídia', 'midia'], ['#/vendas', 'vendas', 'Vendas', 'vendas'], ['#/trafego', 'trafego', 'Tráfego', 'trafego'], ['#/operacao', 'operacao', 'Operação', 'operacao'], ['#/saude', 'saude', 'Saúde', 'saude']].map(([hr, ic, t, pg]) => h('a', { href: hr, class: pagina === pg || (pg === 'produtos' && pagina === 'produto') ? 'on' : '' }, icon(ic), t)));
  const titulo = pagina === 'produto' ? PROD[sub]?.nome || 'Produto' : TITULOS[pagina] || 'Visão geral';
  const ativo = pagina === 'produto' ? sub : S.p;
  const chips = h('div', { class: 'chips' }, [['todos', 'Todos'], ...LISTA.map((p) => [p, PROD[p].nome])].map(([p, t]) => h('button', { class: `chip ${ativo === p ? 'on' : ''}`, onclick: () => { S.p = p; salva(); if (pagina === 'produto') location.hash = p === 'todos' ? '#/' : `#/produto/${p}`; else carrega(); } }, p !== 'todos' && h('i', { style: `background:${PROD[p].cor}` }), t)));
  const per = h('div', { class: 'per' },
    h('select', { class: 'sel', 'aria-label': 'Período', onchange: (e) => { S.preset = e.target.value; if (S.preset !== 'custom') [S.de, S.ate] = intervalo(S.preset); salva(); carrega(); } },
      [['mes', 'Este mês'], ['anterior', 'Mês anterior'], ['7d', 'Últimos 7 dias'], ['30d', 'Últimos 30 dias'], ['tudo', 'Todo o histórico'], ['custom', 'Personalizado…']].map(([v, t]) => h('option', { value: v, selected: S.preset === v }, t))),
    S.preset === 'custom' && [h('input', { class: 'dt', type: 'date', value: S.de, 'aria-label': 'De', onchange: (e) => { S.de = e.target.value; salva(); carrega(); } }), h('input', { class: 'dt', type: 'date', value: S.ate, 'aria-label': 'Até', onchange: (e) => { S.ate = e.target.value; salva(); carrega(); } })]);
  const topo = h('header', { class: 'topo' }, h('h1', null, titulo), pagina !== 'saude' && chips, pagina !== 'saude' && per);
  const corpo = h('div', { id: 'corpo' });
  return { shell: h('div', { class: 'shell' }, side, h('main', null, topo, corpo)), bnav, corpo };
}
let seq = 0;
async function carrega() {
  const meu = ++seq, { pagina, sub } = rota();
  const { shell, bnav, corpo } = casca();
  document.getElementById('app').replaceChildren(shell, bnav);
  corpo.append(h('div', { class: 'conteudo' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  const px = pagina === 'produto' ? () => paginaProduto(sub) : { inicio: paginaInicio, produtos: paginaProdutos, ads: paginaAds, criativos: paginaCriativos, midia: paginaMidia, trafego: paginaTrafego, vendas: paginaVendas, operacao: paginaOperacao, saude: paginaSaude }[pagina] || paginaInicio;
  try {
    const el = await px();
    if (meu === seq) corpo.replaceChildren(el);
  } catch (e) { if (meu === seq) corpo.replaceChildren(h('div', { class: 'conteudo' }, h('div', { class: 'erro' }, e.message || 'Algo falhou.'))); }
}
addEventListener('hashchange', () => { window.scrollTo(0, 0); carrega(); });
carrega();
setInterval(() => { if (!document.hidden && !document.querySelector('.modal')) carrega(); }, 300000);
