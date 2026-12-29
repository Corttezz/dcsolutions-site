// E-mail de recibo dos kits (#2163), no padrão de e-mails dos produtos: HTML e texto saem dos mesmos dados.
const SITE = 'https://dcsolutions.app';
const CONTATO = 'contato@dcsolutions.app';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');

export function montarRecibo({ kit, skills, centavos, pedido, pagoEm, url, ano = new Date().getFullYear(), cartao }) {
  const assunto = `Seu ${kit} está pronto para baixar`;
  const frase = `Recebemos o seu pagamento por ${cartao ? 'cartão de crédito' : 'Pix'} e o arquivo já está liberado.`;
  const linhas = [['Produto', `${kit} (PDF)`], ...(skills ? [['Skills no arquivo', String(skills)]] : []), ['Valor pago', reais(centavos)], ...(pagoEm ? [['Pago em', pagoEm.split('-').reverse().join('/')]] : []), ['Pedido', pedido.slice(0, 8)]];
  const botao = 'Baixar meu kit';
  const apos = 'O botão abre a página do seu pedido, onde fica o download. Guarde este e-mail para voltar a ela.';
  const reembolso = `Você pode pedir o reembolso em até 7 dias. Para isso, escreva para ${CONTATO}.`;
  const rodape = `© ${ano} DC Solutions · DC SOLUTIONS LTDA · CNPJ 63.680.570/0001-90`;

  const texto = [`DC Solutions`, '', frase, '', ...linhas.map(([a, b]) => `${a}: ${b}`), '', `${botao}: ${url}`, '', apos, reembolso, '', rodape, ''].join('\n');

  const f = 'font-family:Arial,Helvetica,sans-serif;';
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(assunto)}</title></head>
<body style="margin:0;padding:0;background-color:#f1f2ee;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(frase)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f2ee;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td style="padding:0 4px 16px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:10px;"><img src="${SITE}/assets/v4/marca/icone-192.png" width="32" height="32" alt="" style="display:block;border:0;"></td><td style="${f}font-size:17px;font-weight:bold;color:#1f2d4d;">DC Solutions</td></tr></table></td></tr>
<tr><td style="background-color:#ffffff;border:1px solid #d9dcd5;border-radius:10px;padding:28px 24px;">
<p style="${f}font-size:17px;line-height:26px;color:#1b1e24;margin:0 0 20px;">${esc(frase)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">${linhas.map(([a, b]) => `<tr><td style="${f}font-size:14px;color:#5a5f68;padding:8px 12px 8px 0;border-bottom:1px solid #e6e8e2;">${esc(a)}</td><td align="right" style="${f}font-size:14px;font-weight:bold;color:#1b1e24;padding:8px 0;border-bottom:1px solid #e6e8e2;">${esc(b)}</td></tr>`).join('')}</table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background-color:#1f2d4d;border-radius:8px;"><a href="${esc(url)}" style="display:inline-block;${f}font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;padding:14px 26px;">${botao}</a></td></tr></table>
<p style="${f}font-size:12px;line-height:18px;color:#5a5f68;margin:14px 0 0;word-break:break-all;">${esc(url)}</p>
<p style="${f}font-size:14px;line-height:22px;color:#1b1e24;margin:20px 0 0;">${esc(apos)}</p>
<p style="${f}font-size:14px;line-height:22px;color:#1b1e24;margin:12px 0 0;">${esc(reembolso)}</p>
</td></tr>
<tr><td style="${f}font-size:12px;line-height:18px;color:#5a5f68;padding:16px 4px 0;">${esc(rodape)}</td></tr>
</table>
</td></tr></table>
</body></html>`;
  return { assunto, html, texto };
}

export async function enviarRecibo(env, para, uuid, recibo) {
  const f = env.RESEND_FETCH || fetch;
  const r = await f('https://api.resend.com/emails', {
    method: 'POST',
    // a chave de idempotência cobre o caso de o envio sair e a marcação falhar em seguida
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': 'dcskills-recibo-' + uuid },
    body: JSON.stringify({ from: 'DC Solutions <kits@dcsolutions.app>', to: [para], reply_to: CONTATO, subject: recibo.assunto, html: recibo.html, text: recibo.texto }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    const e = new Error('resend');
    e.status = r.status;
    throw e;
  }
}
export const emailLigado = (env) => env.EMAIL_SKILLS === '1' && !!env.RESEND_API_KEY;
