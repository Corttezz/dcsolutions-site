// Endereço do pedido: kit, id aleatório e valor, assinados (#2163).
const enc = new TextEncoder();

export async function hmac(segredo, texto) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', chave, enc.encode(texto)));
  return btoa(String.fromCharCode(...b.slice(0, 18))).replace(/\+/g, '-').replace(/\//g, '_');
}
export const iguais = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
export async function montarToken(segredo, kit, uuid, centavos) {
  return `${kit}.${uuid}.${centavos}.${await hmac(segredo, `${kit}|${uuid}|${centavos}`)}`;
}
export async function lerToken(segredo, token, kits) {
  const m = /^([a-z]+)\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,6})\.([A-Za-z0-9_-]{24})$/.exec(token);
  if (!m || !Object.hasOwn(kits, m[1])) return null;
  const [, kit, uuid, centavos, sig] = m;
  if (!iguais(sig, await hmac(segredo, `${kit}|${uuid}|${centavos}`))) return null;
  return { kit, uuid, centavos: Number(centavos) };
}
