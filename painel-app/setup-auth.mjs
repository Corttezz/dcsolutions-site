// gera auth.json (hash scrypt) e secret a partir da senha em METABASE_CORTEZ_SENHA_NOVA2; nunca imprime a senha
import { scryptSync, randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
const pw = process.env.METABASE_CORTEZ_SENHA_NOVA2;
if (!pw) { console.error('sem senha no ambiente'); process.exit(1); }
const salt = randomBytes(16).toString('hex');
const hash = scryptSync(pw, salt, 64).toString('hex');
writeFileSync(new URL('./auth.json', import.meta.url), JSON.stringify({ user: 'contato@dcsolutions.app', salt, hash }), { mode: 0o600 });
if (!existsSync(new URL('./secret', import.meta.url))) writeFileSync(new URL('./secret', import.meta.url), randomBytes(32).toString('hex'), { mode: 0o600 });
console.log('auth ok');
