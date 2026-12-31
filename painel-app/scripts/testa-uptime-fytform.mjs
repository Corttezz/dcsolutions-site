// Testes do uptime da API do Fytform (#1042), sempre sobre uma CÓPIA do banco do painel. Uso: node scripts/testa-uptime-fytform.mjs [dados.mjs antigo]
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGEM = process.env.PAINEL_ORIGEM || '/srv/agentes/shared/orquestracao/painel-copia/painel.db';
const dir = mkdtempSync(path.join(os.tmpdir(), 'uptime-fy-'));
const copia = path.join(dir, 'painel.db');
copyFileSync(ORIGEM, copia);
process.env.PAINEL_DB = copia;
const { operacao, alertas, withDb } = await import('../dados.mjs');
const { chamar } = await import('../mcp.mjs');
const antigo = process.argv[2] ? await import(pathToFileURL(path.resolve(process.argv[2]))) : null;

const relogio = (br) => { const t = Date.parse(`${br}-03:00`); Date.now = () => t; };
const sql = (f) => { const db = new DatabaseSync(copia); try { return f(db); } finally { db.close(); } };
const dia = (d) => `2026-12-${String(d).padStart(2, '0')}`;
const fecha = (d) => new Date(Date.parse(`${dia(d)}T00:00:00Z`) + 864e5 + 3 * 3600e3).toISOString().replace('.000', ''); // 03:00Z do dia seguinte
const grava = (d, ok, tot, em = fecha(d)) => sql((db) => db.prepare('insert or replace into fytform_api_uptime_dia values (?,?,?,?,?,?)').run(dia(d), tot, ok, tot - ok, 'teste', em));
const apaga = (d) => sql((db) => db.prepare('delete from fytform_api_uptime_dia where dia=?').run(dia(d)));
const cheio = () => { for (let d = 1; d <= 30; d++) grava(d, 990 + (d % 7), 1000); };
const linhas = (de, ate, op = operacao) => withDb((db) => op(db, { de, ate, p: 'todos' })).uptime.filter((u) => u.produto === 'fytform');
const api = (de = dia(1), ate = dia(31)) => linhas(de, ate).find((u) => u.alvo === 'API');
const avisos = () => withDb((db) => alertas(db, dia(31))).alertas;
const alertaUptime = () => avisos().filter((a) => a.tipo === 'uptime' && a.produto === 'fytform' || /Fytform: API.*fora do ar/.test(a.titulo));
const semDado = (u) => assert.deepEqual([u.ok, u.total, u.pct], [null, null, null]);
const contaSql = (ate) => sql((db) => db.prepare('select sum(respostas_ok) ok, sum(requisicoes) total, round(100.0*sum(respostas_ok)/sum(requisicoes),2) pct from fytform_api_uptime_dia where dia between ? and ?').get(dia(1), ate));
const teste = (nome, f) => { f(); console.log('ok -', nome); };

try {
  relogio('2026-12-31T09:30:00');
  teste('dados atuais, dezembro: sem dado, sem alerta de uptime, com aviso de fonte atrasada', () => {
    semDado(api());
    assert.equal(alertaUptime().length, 0);
    assert.ok(avisos().some((a) => a.titulo === 'Fonte desatualizada: Uptime Fytform'));
    console.log('     ', JSON.stringify(api()));
  });
  teste('ferramenta operacao do MCP devolve nulos', () => semDado(chamar('operacao', { de: dia(1), ate: dia(31), produto: 'fytform' }).uptime.find((u) => u.alvo === 'API')));
  teste('todos os dias encerrados completos: igual ao SQL à parte', () => {
    cheio(); const u = api(), s = contaSql(dia(30));
    assert.deepEqual([u.ok, u.total, u.pct], [s.ok, s.total, s.pct]);
    console.log('      painel', u.ok, u.total, u.pct, '| sql', s.ok, s.total, s.pct);
  });
  teste('um dia faltando no meio: sem dado', () => { cheio(); apaga(15); semDado(api()); });
  teste('dia gravado antes de acabar (02:59:59Z): sem dado; às 03:00Z vale', () => {
    cheio(); grava(15, 990, 1000, '2026-12-16T02:59:59Z'); semDado(api()); grava(15, 990, 1000); assert.equal(api().total, 30000);
  });
  teste('ontem sem linha: 07:59 calcula sem ontem, 08:01 sem dado', () => {
    cheio(); apaga(30);
    relogio('2026-12-31T07:59:00'); assert.deepEqual([api().total, api().pct], [29000, contaSql(dia(29)).pct]);
    relogio('2026-12-31T08:01:00'); semDado(api());
  });
  teste('ontem já completo às 07:59 entra na conta', () => { cheio(); relogio('2026-12-31T07:59:00'); assert.equal(api().total, 30000); });
  teste('hoje com linha parcial não altera a conta', () => {
    relogio('2026-12-31T09:30:00'); cheio(); const antes = api(); grava(31, 1, 500, '2026-12-31T12:00:00Z'); assert.deepEqual(api(), antes); apaga(31);
  });
  teste('período só de hoje: sem dado; período todo antes de 01/12: sem a linha API', () => {
    semDado(api(dia(31), dia(31))); assert.equal(api('2026-11-01', '2026-11-30'), undefined);
  });
  teste('alerta: dispara com período completo e ruim, não com período incompleto', () => {
    for (let d = 1; d <= 30; d++) grava(d, 500, 1000); assert.equal(alertaUptime().length, 1); apaga(28); assert.equal(alertaUptime().length, 0);
  });
  if (antigo) teste('novembro e 25/11 a 05/12: histórico igual ao de antes', () => {
    for (const [de, ate] of [['2026-11-01', '2026-11-30'], ['2026-11-25', dia(5)]]) {
      const hist = (op) => linhas(de, ate, op).filter((u) => u.alvo.startsWith('API (checagem'));
      assert.equal(hist(operacao).length, 1); assert.deepEqual(hist(operacao), hist(antigo.operacao));
      console.log('     ', de, ate, JSON.stringify(hist(operacao)[0]));
      const outros = (op) => withDb((db) => op(db, { de, ate, p: 'todos' })).uptime.filter((u) => u.produto !== 'fytform');
      assert.deepEqual(outros(operacao), outros(antigo.operacao));
    }
  });
} finally { rmSync(dir, { recursive: true, force: true }); }
