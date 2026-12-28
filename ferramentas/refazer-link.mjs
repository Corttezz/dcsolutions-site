// Refaz o link de um pedido de kit para quem perdeu o dele (#2163). O uuid e o valor saem da cobrança no Asaas
// (externalReference dcskills:<uuid>). O segredo é o mesmo PEDIDO_SEGREDO do Worker, só pela variável de ambiente.
// uso: PEDIDO_SEGREDO=... node ferramentas/refazer-link.mjs <kit> <uuid> <centavos>
import { montarToken } from '../worker/token.js';

const [kit, uuid, centavos] = process.argv.slice(2);
if (!process.env.PEDIDO_SEGREDO || !kit || !/^[0-9a-f-]{36}$/.test(uuid || '') || !/^\d+$/.test(centavos || '')) {
  console.error('uso: PEDIDO_SEGREDO=... node ferramentas/refazer-link.mjs <kit> <uuid> <centavos>');
  process.exit(1);
}
console.log('https://dcsolutions.app/skills/pedido/' + (await montarToken(process.env.PEDIDO_SEGREDO, kit, uuid, Number(centavos))));
