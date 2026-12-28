// Fila dos pedidos de kits (#2163), num único Durable Object: trava contra cobrança dupla, um e-mail por pedido e a
// conferência periódica (alarme) para quando o aviso do Asaas não chega. Não guarda nome, e-mail nem CPF: só os ids
// do pedido e, por 1 dia, um código (HMAC) de kit + e-mail + CPF para reaproveitar o Pix aberto.
import { asaas, consultar, registrar } from './asaas.js';
import { enviarRecibo, emailLigado, montarRecibo } from './email.js';
import { montarToken } from './token.js';
import { KITS } from './skills-dados.js';

const MIN = 60000;
const DIA = 1440 * MIN;

export class Pedidos {
  constructor(state, env) {
    this.s = state.storage;
    this.env = env;
  }

  async fetch(req) {
    const { op, ...a } = await req.json();
    if (op === 'reservar') return Response.json(await this.reservar(a));
    if (op === 'confirmar') return Response.json(await this.confirmar(a));
    if (op === 'liberar') return Response.json(await this.liberar(a));
    if (op === 'processar') return Response.json(await this.processar(a.uuid));
    return new Response('?', { status: 400 });
  }

  async agendar(em) {
    const atual = await this.s.getAlarm();
    if (atual === null || atual > em) await this.s.setAlarm(em);
  }

  // entre o get e o put não há chamada de rede: o Durable Object não intercala outro pedido no meio
  async reservar({ chave, kit, centavos, outro }) {
    const agora = Date.now();
    const d = await this.s.get('d:' + chave);
    if (d && agora - d.criado < DIA && d.uuid !== outro) {
      const p = await this.s.get('p:' + d.uuid);
      if (p && !p.emailEm) {
        if (!p.cobranca && agora - p.criado < MIN) return { ocupado: true };
        if (p.cobranca && p.centavos === centavos) return { uuid: d.uuid, existente: true };
      }
    }
    const uuid = crypto.randomUUID();
    await this.s.put('p:' + uuid, { kit, centavos, chave, criado: agora, tentativas: 0, proxima: agora + 5 * MIN });
    await this.s.put('d:' + chave, { uuid, criado: agora });
    await this.agendar(agora + 5 * MIN);
    return { uuid };
  }

  async confirmar({ uuid, cobranca }) {
    const p = await this.s.get('p:' + uuid);
    if (p) await this.s.put('p:' + uuid, { ...p, cobranca });
    return { ok: !!p };
  }

  async liberar({ uuid }) {
    const p = await this.s.get('p:' + uuid);
    if (p && !p.cobranca) {
      await this.s.delete('p:' + uuid);
      await this.s.delete('d:' + p.chave);
    }
    return { ok: true };
  }

  // confere a cobrança no Asaas e, se paga, manda o recibo uma única vez
  async processar(uuid) {
    const agora = Date.now();
    const p = await this.s.get('p:' + uuid);
    if (!p) return { estado: 'desconhecido' };
    if (p.emailEm) return { estado: 'enviado' };
    // recibo desligado: não há o que mandar. Quem comprou assim não recebe e-mail depois, e a conferência periódica para.
    if (this.env.EMAIL_SKILLS !== '1') {
      await this.s.put('p:' + uuid, { ...p, fim: true });
      return { estado: 'sem_email' };
    }
    if (p.travadoAte > agora) return { estado: 'ocupado' };
    await this.s.put('p:' + uuid, { ...p, travadoAte: agora + 2 * MIN });
    const mudar = { travadoAte: 0, proxima: agora + (agora - p.criado < 30 * MIN ? 5 : 30) * MIN };
    let estado = 'erro';
    try {
      const r = await consultar(this.env, { uuid, centavos: p.centavos });
      estado = r.estado;
      if (estado === 'estornado' || estado === 'contestado') mudar.fim = true;
      if (estado === 'pago') {
        mudar.pago = true;
        if (emailLigado(this.env) && this.env.PEDIDO_SEGREDO && KITS[p.kit]) {
          const cliente = await asaas(this.env, 'GET', `/customers/${encodeURIComponent(r.cobranca.customer)}`);
          const url = 'https://dcsolutions.app/skills/pedido/' + (await montarToken(this.env.PEDIDO_SEGREDO, p.kit, uuid, p.centavos));
          const recibo = montarRecibo({ kit: KITS[p.kit].nome, skills: KITS[p.kit].skills, centavos: p.centavos, pedido: uuid, url, pagoEm: r.cobranca.paymentDate || r.cobranca.confirmedDate });
          await enviarRecibo(this.env, cliente.email, uuid, recibo);
          mudar.emailEm = Date.now();
          estado = 'enviado';
        }
      }
    } catch (e) {
      registrar('processar', e);
      estado = 'erro';
      mudar.tentativas = (p.tentativas || 0) + 1;
      mudar.proxima = agora + Math.min(5 * 2 ** (mudar.tentativas - 1), 60) * MIN;
    }
    const atual = await this.s.get('p:' + uuid);
    if (atual) await this.s.put('p:' + uuid, { ...atual, ...mudar });
    if (mudar.emailEm) {
      if ((await this.s.get('d:' + p.chave))?.uuid === uuid) await this.s.delete('d:' + p.chave);
    } else if (!mudar.fim) await this.agendar(mudar.proxima);
    return { estado };
  }

  // conferência periódica: até 3 dias depois do pedido (o aviso do Asaas continua valendo depois disso)
  async alarm() {
    const agora = Date.now();
    const todos = await this.s.list({ prefix: 'p:' });
    const vez = [];
    const depois = [];
    for (const [k, p] of todos) {
      if (p.emailEm) continue;
      if ((!p.cobranca && agora - p.criado > 60 * MIN) || agora - p.criado > 30 * DIA) { await this.s.delete(k); continue; }
      if (p.fim || (!p.pago && agora - p.criado > 3 * DIA)) continue; // pago sem recibo continua tentando
      if (p.proxima <= agora && vez.length < 10) vez.push(k.slice(2));
      else depois.push(p.proxima);
    }
    for (const [k, d] of await this.s.list({ prefix: 'd:' })) {
      if (agora - d.criado >= DIA) await this.s.delete(k);
      else depois.push(d.criado + DIA);
    }
    if (depois.length) await this.agendar(Math.max(Math.min(...depois), agora + MIN));
    for (const uuid of vez) await this.processar(uuid);
  }
}

// chamada ao objeto único
export async function fila(env, op, dados) {
  const stub = env.PEDIDOS.get(env.PEDIDOS.idFromName('pedidos'));
  const r = await stub.fetch('https://pedidos/', { method: 'POST', body: JSON.stringify({ op, ...dados }) });
  if (!r.ok) throw new Error('fila');
  return r.json();
}
