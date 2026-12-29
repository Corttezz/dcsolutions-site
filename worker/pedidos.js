// Fila dos pedidos de kits (#2163), num único Durable Object: trava contra cobrança dupla, um e-mail por pedido e a
// conferência periódica (alarme) para quando o aviso do Asaas não chega. Não guarda nome, e-mail nem CPF: só os ids
// do pedido e, por 1 dia, um código (HMAC) de kit + e-mail + CPF para reaproveitar o Pix aberto. Do cartão não passa
// nada por aqui; para barrar teste de cartões roubados, conta por 1 hora as tentativas de um código (HMAC) do IP.
import { asaas, consultar, registrar } from './asaas.js';
import { enviarRecibo, emailLigado, montarRecibo } from './email.js';
import { montarToken } from './token.js';
import { KITS } from './skills-dados.js';

const MIN = 60000;
const DIA = 1440 * MIN;
const HORA = 60 * MIN;
// cartão: enquanto a chamada ao Asaas pode estar em andamento (espera de 60 s), outro envio só aguarda
const EM_ANDAMENTO = 90000;
// cartão: por quanto tempo depois de cobrado o mesmo kit, e-mail e CPF não geram outra cobrança, mesmo com o recibo já enviado
const REPETIDO = 10 * MIN;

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
    if (op === 'trocar') return Response.json(await this.trocar(a));
    if (op === 'ver') return Response.json(await this.ver(a));
    if (op === 'tentarCartao') return Response.json(await this.tentarCartao(a));
    if (op === 'recusou') return Response.json(await this.recusou(a));
    if (op === 'pagou') return Response.json(await this.pagou(a));
    if (op === 'processar') return Response.json(await this.processar(a.uuid));
    return new Response('?', { status: 400 });
  }

  async agendar(em) {
    const atual = await this.s.getAlarm();
    if (atual === null || atual > em) await this.s.setAlarm(em);
  }

  // entre o get e o put não há chamada de rede: o Durable Object não intercala outro pedido no meio.
  // `envio` é um número sorteado pela página de compra: só quem mandou o primeiro recebe de volta o link de um pedido no cartão.
  async reservar({ chave, kit, centavos, outros = [], meio, envio }) {
    const agora = Date.now();
    // Pix pago há pouco: o cartão não cobra a mesma compra, mesmo com o recibo já enviado ou outro Pix gerado depois
    const f = meio === 'cartao' ? await this.s.get('f:' + chave) : undefined;
    if (f && agora - f.em < REPETIDO && !outros.includes(f.uuid)) {
      const p = await this.s.get('p:' + f.uuid);
      if (p) return { uuid: f.uuid, existente: true, cartao: false, mesmo: !!envio && p.envio === envio };
    }
    const d = await this.s.get('d:' + chave);
    if (d && agora - d.criado < DIA && !outros.includes(d.uuid)) {
      const p = await this.s.get('p:' + d.uuid);
      if (p) {
        const cartao = p.meio === 'cartao';
        const achado = { uuid: d.uuid, existente: true, cartao, mesmo: !!envio && p.envio === envio, cobranca: p.cobranca };
        // cartão sem cobrança anotada: em andamento, ou sem resposta do Asaas (aí quem chamou confere antes de cobrar de novo)
        if (cartao && !p.cobranca) return agora - p.criado < EM_ANDAMENTO ? { ocupado: true, cartao, uuid: d.uuid, mesmo: achado.mesmo } : { ...achado, incerto: true, idade: agora - p.criado };
        if (cartao && p.centavos === centavos && (!p.emailEm || agora - p.criado < REPETIDO)) return achado;
        if (!cartao && !p.emailEm) {
          if (!p.cobranca && agora - p.criado < MIN) return { ocupado: true };
          if (p.cobranca && p.centavos === centavos) return achado;
        }
      }
    }
    const uuid = crypto.randomUUID();
    await this.s.put('p:' + uuid, { kit, centavos, chave, meio, envio, criado: agora, tentativas: 0, proxima: agora + 5 * MIN });
    await this.s.put('d:' + chave, { uuid, criado: agora });
    await this.agendar(agora + 5 * MIN);
    return { uuid };
  }

  async confirmar({ uuid, cobranca, meio }) {
    const p = await this.s.get('p:' + uuid);
    if (p) await this.s.put('p:' + uuid, { ...p, cobranca, meio: meio || p.meio });
    return { ok: !!p };
  }

  // guarda por 10 min que este comprador (código HMAC) já pagou este kit
  async pagou({ uuid }) {
    const p = await this.s.get('p:' + uuid);
    if (!p) return { ok: false };
    const agora = Date.now();
    await this.s.put('f:' + p.chave, { uuid, em: agora });
    await this.agendar(agora + REPETIDO);
    return { ok: true };
  }

  async liberar({ uuid }) {
    const p = await this.s.get('p:' + uuid);
    if (p && !p.cobranca) {
      await this.s.delete('p:' + uuid);
      if ((await this.s.get('d:' + p.chave))?.uuid === uuid) await this.s.delete('d:' + p.chave);
    }
    return { ok: true };
  }

  // Pix aberto que vai ser pago no cartão: o pedido passa a ser do cartão antes de o Pix ser cancelado. Só um envio consegue.
  async trocar({ uuid, envio }) {
    const agora = Date.now();
    const p = await this.s.get('p:' + uuid);
    if (!p || p.meio === 'cartao' || !p.cobranca) return { ok: false };
    await this.s.put('p:' + uuid, { ...p, meio: 'cartao', envio, cobranca: undefined, criado: agora, proxima: agora + 5 * MIN });
    await this.agendar(agora + 5 * MIN);
    return { ok: true };
  }

  async ver({ uuid }) {
    const p = await this.s.get('p:' + uuid);
    return { conferindo: !!p && p.meio === 'cartao' && !p.cobranca };
  }

  // limite de cartão: tentativas por IP e recusas no total, na última hora
  async tentarCartao({ ip }) {
    const agora = Date.now();
    const recentes = async (k) => ((await this.s.get(k)) || []).filter((t) => agora - t < HORA);
    const doIp = await recentes('t:ip:' + ip);
    if (doIp.length >= Number(this.env.LIM_CARTAO || 5) || (await recentes('t:recusas')).length >= Number(this.env.LIM_RECUSAS || 30)) return { ok: false };
    await this.s.put('t:ip:' + ip, [...doIp, agora]);
    await this.agendar(agora + HORA);
    return { ok: true };
  }

  async recusou() {
    const agora = Date.now();
    const l = ((await this.s.get('t:recusas')) || []).filter((t) => agora - t < HORA);
    await this.s.put('t:recusas', [...l, agora].slice(-100));
    await this.agendar(agora + HORA);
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
      // cartão que ficou sem resposta e apareceu depois: anota a cobrança
      if (r.cobranca && !p.cobranca) mudar.cobranca = r.cobranca.id;
      if (estado === 'estornado' || estado === 'contestado') mudar.fim = true;
      if (estado === 'pago') {
        // só na primeira vez que o pagamento é visto: nova tentativa do recibo não estica o prazo
        if (!p.pago) await this.pagou({ uuid });
        mudar.pago = true;
        if (emailLigado(this.env) && this.env.PEDIDO_SEGREDO && KITS[p.kit]) {
          const cliente = await asaas(this.env, 'GET', `/customers/${encodeURIComponent(r.cobranca.customer)}`);
          const url = 'https://dcsolutions.app/skills/pedido/' + (await montarToken(this.env.PEDIDO_SEGREDO, p.kit, uuid, p.centavos));
          const recibo = montarRecibo({ kit: KITS[p.kit].nome, skills: KITS[p.kit].skills, centavos: p.centavos, pedido: uuid, url, pagoEm: r.cobranca.paymentDate || r.cobranca.confirmedDate, cartao: r.cobranca.billingType === 'CREDIT_CARD' });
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
      // no cartão o código fica (até 1 dia) para um envio repetido não cobrar de novo
      if (p.meio !== 'cartao' && (await this.s.get('d:' + p.chave))?.uuid === uuid) await this.s.delete('d:' + p.chave);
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
    for (const [k, f] of await this.s.list({ prefix: 'f:' })) {
      if (agora - f.em >= REPETIDO) await this.s.delete(k);
      else depois.push(f.em + REPETIDO);
    }
    for (const [k, l] of await this.s.list({ prefix: 't:' })) {
      const ultima = Math.max(...l);
      if (agora - ultima >= HORA) await this.s.delete(k);
      else depois.push(ultima + HORA);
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
