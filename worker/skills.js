// Compra e entrega dos kits de skills (#2163). O endereço do pedido é assinado e a verdade é a cobrança no Asaas; a fila
// (pedidos.js) só cuida da cobrança dupla e do e-mail. O CPF (ou CNPJ) e os dados do cartão vão direto ao Asaas: nunca são
// guardados, registrados em log, devolvidos em erro ou postos em URL. O corpo do pedido só existe durante a chamada.
import { KITS, PDFS, ZIPS } from './skills-dados.js';
import { PREFIXO, asaas, consultar, registrar } from './asaas.js';
import { hmac, iguais, lerToken, montarToken } from './token.js';
import { fila } from './pedidos.js';
import { emailLigado } from './email.js';

export { PREFIXO, consultar, lerToken, montarToken };
const CONTATO = '<a href="mailto:contato@dcsolutions.app">contato@dcsolutions.app</a>';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');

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

export function cnpjValido(v) {
  const d = String(v).replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dig = (n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (((n - 1 - i) % 8) + 2);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dig(12) === Number(d[12]) && dig(13) === Number(d[13]);
}

// limite de criação de pedido: o da Cloudflare (LIM_SKILLS) e uma contagem na memória deste isolado, de reserva
const ESPERA_CARTAO = 60000; // o Asaas pede pelo menos 60 s na cobrança com cartão
const ESPERA_SEM_RESPOSTA = 5 * 60000; // sem cobrança no Asaas depois disto, o cartão sem resposta pode ser tentado de novo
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

// cartão: chave própria (CARTAO_SKILLS), que não mexe no Pix
export const cartaoLigado = (env) => env.CARTAO_SKILLS === '1';

function luhn(n) {
  let s = 0;
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i]);
    if (i % 2) d = d > 4 ? d * 2 - 9 : d * 2;
    s += d;
  }
  return s % 10 === 0;
}

// devolve { campo, erro } (sem repetir o que foi digitado) ou os objetos que o Asaas pede
export function lerCartao(b, { nome, email, cpf }) {
  const texto = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
  const numeros = (v) => texto(v).replace(/[\s().+-]/g, '');
  const c = b.cartao && typeof b.cartao === 'object' ? b.cartao : {};
  const erro = (campo, m) => ({ campo, erro: m });
  const numero = numeros(c.numero);
  if (!/^\d{13,19}$/.test(numero) || !luhn(numero)) return erro('cartao-numero', 'Confira o número do cartão.');
  const v = /^(\d{2})\s*\/?\s*(\d{2}|\d{4})$/.exec(texto(c.validade));
  const mes = Number(v?.[1]);
  const ano = v ? Number(v[2].length === 2 ? '20' + v[2] : v[2]) : 0;
  const [anoHoje, mesHoje] = hoje().split('-').map(Number);
  if (!(mes >= 1 && mes <= 12) || ano < anoHoje || (ano === anoHoje && mes < mesHoje) || ano > anoHoje + 30) return erro('cartao-validade', 'Confira a validade, no formato mês/ano.');
  const cvv = texto(c.cvv);
  if (!/^\d{3,4}$/.test(cvv)) return erro('cartao-cvv', 'O código de segurança tem 3 ou 4 números.');
  const titular = texto(c.titular);
  if (titular.length < 3 || titular.length > 100 || !/^\p{L}[\p{L} .'-]*$/u.test(titular)) return erro('cartao-titular', 'Informe o nome como está no cartão.');
  const cep = numeros(b.cep);
  if (!/^\d{8}$/.test(cep)) return erro('cep', 'O CEP tem 8 números.');
  const numeroEndereco = texto(b.numeroEndereco);
  if (!numeroEndereco || numeroEndereco.length > 10) return erro('numero-endereco', 'Informe o número do endereço, ou S/N.');
  const fone = numeros(b.telefone);
  if (!/^[1-9]\d{9,10}$/.test(fone)) return erro('telefone', 'Informe o telefone com DDD.');
  return {
    creditCard: { holderName: titular, number: numero, expiryMonth: String(mes).padStart(2, '0'), expiryYear: String(ano), ccv: cvv },
    creditCardHolderInfo: { name: nome, email, cpfCnpj: cpf, postalCode: cep, addressNumber: numeroEndereco, phone: fone, ...(fone.length === 11 ? { mobilePhone: fone } : {}) },
  };
}

const data = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
const hoje = () => data(new Date());
const amanha = () => data(new Date(Date.now() + 86400000));
const json = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

async function criarPedido(req, env, url) {
  if (env.COMPRA_SKILLS !== '1' || !env.ASAAS_API_KEY || !env.PEDIDO_SEGREDO || !env.PEDIDOS) return json(503, { erro: 'A compra pelo site não está aberta no momento.' });
  if (req.headers.get('Origin') !== url.origin || !/^application\/json/.test(req.headers.get('Content-Type') || '')) return json(403, { erro: 'Pedido recusado. Atualize a página e tente de novo.' });
  if (await passouDoLimite(env, req.headers.get('CF-Connecting-IP') || 'local')) return json(429, { erro: 'Muitas tentativas seguidas. Aguarde alguns minutos.' });
  let b;
  try {
    const t = await req.text();
    if (t.length > 2000) throw new Error('grande'); // o cartão completo cabe em menos de 600
    b = JSON.parse(t);
  } catch { return json(400, { erro: 'Dados inválidos.' }); }
  const kit = typeof b?.kit === 'string' && Object.hasOwn(KITS, b.kit) ? b.kit : null;
  const nome = typeof b?.nome === 'string' ? b.nome.trim().replace(/\s+/g, ' ') : '';
  const email = typeof b?.email === 'string' ? b.email.trim() : '';
  const cpf = typeof b?.cpf === 'string' ? b.cpf.replace(/\D/g, '') : '';
  if (!kit || !PDFS[kit]) return json(400, { erro: 'Kit não encontrado.' });
  const invalido = (campo, erro) => json(400, { campo, erro });
  const empresa = cpf.length > 11; // mais de 11 números é CNPJ (mesmo incompleto, o erro é do documento). O campo aceita CPF ou CNPJ; razão social pode ter uma palavra só
  if (nome.length < 3 || nome.length > 100 || !(empresa ? /\p{L}/u : /\p{L}.* .*\p{L}/u).test(nome)) return invalido('nome', 'Informe nome e sobrenome, ou a razão social.');
  if (email.length > 150 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email)) return invalido('email', 'O e-mail está incompleto ou com erro. Use o formato nome@exemplo.com.');
  if (cpf.length !== 11 && cpf.length !== 14) return invalido('cpf', `O CPF tem 11 números e o CNPJ tem 14. Você informou ${cpf.length}.`);
  if (!(empresa ? cnpjValido(cpf) : cpfValido(cpf))) return invalido('cpf', `Esse ${empresa ? 'CNPJ' : 'CPF'} não é válido: os números não conferem. Digite de novo.`);
  const meio = b.meio === 'cartao' ? 'cartao' : 'pix';
  const envio = typeof b.envio === 'string' && /^[A-Za-z0-9-]{16,40}$/.test(b.envio) ? b.envio : undefined;
  const ip = req.headers.get('CF-Connecting-IP') || '';
  let cartao = null;
  if (meio === 'cartao') {
    if (!cartaoLigado(env)) return json(503, { erro: 'O pagamento com cartão não está disponível agora. Escolha o Pix.' });
    if (!ip) return json(400, { erro: 'Não foi possível pagar com cartão nesta conexão. Escolha o Pix.' });
    cartao = lerCartao(b, { nome, email, cpf });
    if (cartao.erro) return invalido(cartao.campo, cartao.erro);
  }
  const { centavos, nome: nomeKit } = KITS[kit]; // o preço é sempre o do catálogo no servidor
  const chave = await hmac(env.PEDIDO_SEGREDO, `dup|${kit}|${email.toLowerCase()}|${cpf}`);
  const endereco = async (id) => '/skills/pedido/' + (await montarToken(env.PEDIDO_SEGREDO, kit, id, centavos));
  const irPara = async (id) => json(200, { url: await endereco(id) });
  // `id`: só de quem mandou o primeiro envio, para a tela não perder o link "ver o meu pedido"
  const jaGerando = async (id, noCartao = meio === 'cartao') => json(409, { pedido: id ? await endereco(id) : undefined, erro: noCartao ? 'Este pagamento já está sendo processado. Aguarde alguns segundos.' : 'O seu Pix já está sendo gerado. Aguarde alguns segundos e tente de novo.' });
  const jaExiste = () => json(409, { erro: 'Já há um pagamento deste kit com esses dados. Não pague de novo: veja o seu e-mail ou escreva para contato@dcsolutions.app.' });
  const semResposta = async (id) => json(502, { pedido: id && (await endereco(id)), erro: 'Não recebemos a resposta do pagamento. Não pague de novo agora: aguarde alguns minutos e confira o pedido.' });
  const vistos = []; // pedidos deste comprador já conferidos e sem nada a pagar por eles
  const reservar = () => fila(env, 'reservar', { chave, kit, centavos, meio, envio, outros: vistos });
  let uuid;
  let cobrando = false;
  let cancelado = ''; // aviso para quando o Pix aberto foi cancelado e o cartão não passou
  try {
    if (cartao && !(await fila(env, 'tentarCartao', { ip: await hmac(env.PEDIDO_SEGREDO, 'ip|' + ip) })).ok) {
      return json(429, { erro: 'Muitas tentativas com cartão. Aguarde um pouco ou pague por Pix.' });
    }
    let r;
    // pode haver dois pedidos anteriores (um Pix pago há pouco e outro aberto depois): confere um de cada vez
    for (;;) {
      r = await reservar();
      if (r.ocupado) return jaGerando(r.mesmo ? r.uuid : null, r.cartao || meio === 'cartao');
      if (!r.existente) break;
      if (vistos.length === 2) return jaGerando();
      const antes = await consultar(env, { uuid: r.uuid, centavos });
      // cartão sem resposta: confere no Asaas antes de deixar cobrar de novo
      if (r.incerto) {
        if (antes.cobranca) await fila(env, 'confirmar', { uuid: r.uuid, cobranca: antes.cobranca.id });
        else if (r.idade < ESPERA_SEM_RESPOSTA) return semResposta(r.mesmo ? r.uuid : null);
        else await fila(env, 'liberar', { uuid: r.uuid });
      }
      const aberto = ['aguardando', 'em_analise', 'pago'].includes(antes.estado);
      // Pix pago e o aviso ainda não chegou: fica anotado antes que um Pix novo tome o lugar dele
      if (meio === 'pix' && !r.cartao && antes.estado === 'pago') await fila(env, 'pagou', { uuid: r.uuid });
      if (r.cartao || antes.cobranca?.billingType === 'CREDIT_CARD') {
        if (aberto) return r.mesmo ? irPara(r.uuid) : jaExiste();
      } else if (meio === 'pix') {
        // mesmo kit, e-mail e CPF com um Pix ainda aberto: volta a ele, sem cobrança nova
        if (antes.estado === 'aguardando') return irPara(r.uuid);
      } else if (antes.estado === 'aguardando') {
        // Pix aberto e agora cartão: cancela o Pix antes, para não dar para pagar pelos dois. O pedido (e o link) é o mesmo.
        if (!(await fila(env, 'trocar', { uuid: r.uuid, envio })).ok) return jaGerando();
        try {
          await asaas(env, 'DELETE', `/payments/${encodeURIComponent(antes.cobranca.id)}`);
        } catch (e) {
          await fila(env, 'confirmar', { uuid: r.uuid, cobranca: antes.cobranca.id, meio: 'pix' });
          if (e.status !== 400) throw e;
          // o Asaas não deixa cancelar cobrança já paga: o problema não está nos dados do comprador
          registrar('trocar', e);
          return json(409, { pedido: r.mesmo ? await endereco(r.uuid) : undefined, erro: 'Não foi possível cancelar o Pix que estava aberto: ele pode já ter sido pago. Nada foi cobrado no cartão. Antes de pagar de novo, confira o seu e-mail e o extrato do banco.' });
        }
        uuid = r.uuid;
        cancelado = ' O Pix que estava aberto foi cancelado: para pagar por Pix, gere um novo.';
      } else if (aberto) return r.mesmo ? irPara(r.uuid) : jaExiste();
      if (uuid) break;
      vistos.push(r.uuid);
    }
    uuid ||= r.uuid;
    // cliente sempre novo: nunca se busca nem se reaproveita cliente por CPF ou e-mail na conta dividida
    const cliente = await asaas(env, 'POST', '/customers', { name: nome, email, cpfCnpj: cpf, externalReference: PREFIXO + 'c:' + chave, notificationDisabled: true });
    const base = { customer: cliente.id, value: centavos / 100, description: `${nomeKit} (PDF) - DC Solutions`, externalReference: PREFIXO + uuid };
    cobrando = true;
    const cobranca = cartao
      ? await asaas(env, 'POST', '/payments', { ...base, billingType: 'CREDIT_CARD', dueDate: hoje(), ...cartao, remoteIp: ip }, ESPERA_CARTAO)
      : await asaas(env, 'POST', '/payments', { ...base, billingType: 'PIX', dueDate: amanha() });
    await fila(env, 'confirmar', { uuid, cobranca: cobranca.id });
  } catch (e) {
    registrar('criar', e);
    // no cartão, só uma resposta 4xx garante que nada foi cobrado. Tempo esgotado, queda e 5xx ficam reservados até conferir.
    if (cartao && cobrando) {
      if (!(e.status >= 400 && e.status < 500 && e.status !== 408)) {
        const depois = await consultar(env, { uuid, centavos }).catch(() => ({}));
        if (!depois.cobranca) return semResposta(uuid);
        await fila(env, 'confirmar', { uuid, cobranca: depois.cobranca.id }).catch(() => {});
        return irPara(uuid);
      }
      await fila(env, 'liberar', { uuid }).catch(() => {});
      if (e.status !== 400) return json(502, { erro: 'Não foi possível processar o cartão agora. Nada foi cobrado. Tente de novo em instantes.' + cancelado });
      await fila(env, 'recusou', {}).catch(() => {});
      // mensagem genérica de propósito: o motivo não sai daqui
      return json(402, { erro: 'O pagamento no cartão não foi aprovado. Confira os dados, use outro cartão ou pague por Pix.' + cancelado });
    }
    if (uuid) await fila(env, 'liberar', { uuid }).catch(() => {});
    const gerar = cartao ? 'Não foi possível processar o cartão agora. Nada foi cobrado. Tente de novo em instantes.' : 'Não foi possível gerar o Pix agora. Tente de novo em instantes.';
    return json(502, { erro: (e.status === 400 ? 'O pagamento não aceitou os dados. Confira o nome, o e-mail e o CPF ou CNPJ.' : gerar) + cancelado });
  }
  return irPara(uuid);
}

// aviso do Asaas. A conta é dividida: o que não é nosso recebe 200 e não é olhado. O aviso só manda conferir a cobrança.
async function aviso(req, env) {
  if (!env.ASAAS_WEBHOOK_TOKEN || !env.PEDIDOS) return json(503, { erro: 'indisponível' });
  if (!iguais(req.headers.get('asaas-access-token') || '', env.ASAAS_WEBHOOK_TOKEN)) return json(401, { erro: 'token' });
  let ref;
  try { ref = (await req.json())?.payment?.externalReference; } catch { return json(400, { erro: 'corpo' }); }
  const m = typeof ref === 'string' && /^dcskills:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(ref);
  if (!m) return json(200, { ignorado: true });
  try { await fila(env, 'processar', { uuid: m[1] }); } catch (e) { registrar('aviso', e); return json(500, { erro: 'tente de novo' }); }
  return json(200, { ok: true });
}

const instalar = (kit, token) => `<p><a class="btn btn-linha" href="/skills/pedido/${token}/zip" download>Baixar as skills (.zip)</a></p>
<h3>Como usar as skills na sua IA</h3>
<p>O jeito mais simples: abra o PDF, copie o texto da skill e cole na conversa.</p>
<p>Para usar os arquivos do .zip:</p>
<ol class="sk-passos"><li>Extraia o pacote que você baixou.${['pacote', 'criacao'].includes(kit) ? ' Dentro há uma pasta para cada kit.' : ''}</li>${['animacao', 'pacote', 'criacao'].includes(kit) ? '\n<li>Para gravar o vídeo, abra o arquivo animacao.html no Chrome ou no Edge, no computador.</li>' : ''}
<li>Se a sua IA aceita arquivos de skill, envie os .zip de dentro, um por um, sem extrair esses. Não envie o pacote inteiro.</li>
<li>Os nomes dos menus mudam de uma IA para outra: procure por “Skills” nas configurações ou na ajuda dela.</li></ol>`;
const ajuda = `<p class="sk-menor">Dúvidas ou reembolso em até 7 dias: ${CONTATO} · <a href="https://skills.dcsolutions.app/condicoes">Condições</a></p>`;
// pedido que não libera mais o arquivo não promete download nem e-mail
const SEM_DOWNLOAD = ['vencido', 'estornado', 'contestado', 'recusado'];
// sem o recibo por e-mail, este endereço é o único caminho de volta ao pedido: vai em destaque
const linkDoPedido = (env, endereco) => `<div class="sk-guardar"><p><b>Guarde o link deste pedido.</b> É por ele que você volta aqui e baixa o arquivo, hoje ou depois.${emailLigado(env) ? ' Depois do pagamento, ele também vai para o seu e-mail.' : ' Salve agora nos favoritos ou num lugar seu.'}</p>
<input id="link" type="text" readonly value="${esc(endereco)}" aria-label="Link do pedido">
<p><button class="btn btn-anil" id="copiar-link" type="button">Copiar link</button></p></div>
${ajuda}`;

async function conteudo(env, url, token, pedido, r) {
  const k = KITS[pedido.kit];
  const cab = `<h1>Seu pedido</h1><p>${esc(k.nome)} · ${reais(pedido.centavos)}</p>`;
  const estado = (titulo, texto) => `${cab}<div id="estado" data-e="${r.estado}"><h2>${titulo}</h2>${texto}</div>${SEM_DOWNLOAD.includes(r.estado) ? ajuda : linkDoPedido(env, `${url.origin}/skills/pedido/${token}`)}`;
  const novo = `<p><a class="btn btn-anil" href="https://skills.dcsolutions.app/${pedido.kit}">Voltar ao kit</a></p>`;
  if (r.estado === 'pago') return estado('Pagamento confirmado', `<p><a class="btn btn-anil" href="/skills/pedido/${token}/pdf" download>Baixar o PDF</a></p>${ZIPS[pedido.kit] ? instalar(pedido.kit, token) : ''}`);
  const noCartao = r.cobranca?.billingType === 'CREDIT_CARD';
  if (r.estado === 'conferindo') return estado('Conferindo o pagamento', `<p>Ainda não recebemos a resposta do cartão. Não pague de novo agora: esta página se atualiza sozinha. Se nada aparecer em alguns minutos, fale com ${CONTATO}.</p>`);
  if (r.estado === 'recusado') return estado('Pagamento não aprovado', `<p>O pagamento no cartão não foi aprovado. Você pode tentar com outro cartão ou pagar por Pix.</p>${novo}`);
  if (noCartao && r.estado === 'aguardando') return estado('Aguardando o pagamento', '<p>O pagamento no cartão está sendo processado. Esta página se atualiza sozinha. Não pague de novo.</p>');
  if (noCartao && r.estado === 'em_analise') return estado('Pagamento em análise', `<p>O pagamento no cartão está em análise de segurança. O download é liberado quando ele for aprovado. Não pague de novo. Dúvidas: ${CONTATO}.</p>`);
  if (r.estado === 'vencido') return estado(noCartao ? 'Este pedido venceu' : 'Este Pix venceu', `<p>O pagamento não foi identificado no prazo. Se quiser o kit, faça um novo pedido.</p>${novo}`);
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
  return estado('Aguardando o pagamento', `<p>Pague pelo aplicativo do seu banco. Esta página libera o download sozinha quando o pagamento for confirmado.</p>${qr}<p><button class="btn btn-anil" id="conferir" type="button">Já paguei, conferir</button></p><p class="sk-menor" id="conferido" role="status"></p><p class="sk-menor">Valor: ${reais(pedido.centavos)}. No banco, o recebedor aparece como DC SOLUTIONS LTDA.</p>`);
}

async function pagina(env, url, status, html) {
  const casca = await env.ASSETS.fetch(new Request(new URL('/skills/_pedido', url)));
  return new Response((await casca.text()).replace('[[CONTEUDO]]', () => html), { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
const naoEncontrado = (env, url) => pagina(env, url, 404, `<h1>Pedido não encontrado</h1><p>Confira se o link está completo. Se você pagou e não consegue abrir o pedido, fale com ${CONTATO}.</p><p><a class="btn btn-anil" href="https://skills.dcsolutions.app/">Ver os kits</a></p>`);
const semConsulta = (env, url) => pagina(env, url, 503, `<h1>Seu pedido</h1><p>Não foi possível consultar o pagamento agora. Atualize a página em instantes. Se continuar, fale com ${CONTATO}.</p>`);

async function pedidoRota(env, url, token, acao) {
  if (!env.PEDIDO_SEGREDO || !env.ASAAS_API_KEY) return acao === 'status' ? json(503, { estado: 'erro' }) : semConsulta(env, url);
  const pedido = await lerToken(env.PEDIDO_SEGREDO, token, KITS);
  if (!pedido) return acao === 'status' ? json(404, { estado: 'nao_encontrado' }) : naoEncontrado(env, url);
  let r;
  try { r = await consultar(env, pedido); } catch (e) {
    registrar('consultar', e);
    return acao === 'status' ? json(503, { estado: 'erro' }) : semConsulta(env, url);
  }
  if (r.estado === 'nao_encontrado' && env.PEDIDOS && (await fila(env, 'ver', { uuid: pedido.uuid }).catch(() => ({}))).conferindo) r = { estado: 'conferindo' };
  if (acao === 'status') return json(r.estado === 'nao_encontrado' ? 404 : 200, { estado: r.estado });
  if (r.estado === 'nao_encontrado') return naoEncontrado(env, url);
  if (acao === 'pdf' || acao === 'zip') {
    // arquivo sempre decidido aqui pelo kit do pedido, e só com o pagamento relido no Asaas
    const [dados, tipo, nome] = acao === 'pdf' ? [PDFS, 'application/pdf', KITS[pedido.kit].arquivo] : [ZIPS, 'application/zip', KITS[pedido.kit].pacote];
    if (r.estado !== 'pago' || !dados[pedido.kit]) return pagina(env, url, 403, await conteudo(env, url, token, pedido, r));
    const bytes = Uint8Array.from(atob(dados[pedido.kit]), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'Content-Type': tipo, 'Content-Disposition': `attachment; filename="${nome}"` } });
  }
  return pagina(env, url, 200, await conteudo(env, url, token, pedido, r));
}

// devolve null quando o endereço não é da compra (o site segue normal). `seg`: cabeçalhos de segurança do site.
export async function rotaSkills(req, env, url, seg) {
  const p = url.pathname;
  let res;
  if (p === '/api/skills/pedido') {
    res = req.method === 'POST' ? await criarPedido(req, env, url) : json(405, { erro: 'Método não aceito.' });
  } else if (p === '/api/skills/asaas') {
    res = req.method === 'POST' ? await aviso(req, env) : json(405, { erro: 'Método não aceito.' });
  } else if (p.startsWith('/skills/pedido')) {
    const m = /^\/skills\/pedido\/([A-Za-z0-9._-]+)(?:\/(status|pdf|zip))?$/.exec(p);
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
