// R69: gera as chaves VAPID dos avisos push e grava nas variáveis da Vercel
// (Production e Preview) do projeto ligado nesta pasta (acai-food-mobile).
// Os valores NUNCA são impressos. Rode UMA vez, dentro de apps/mobile:
//   node scripts/r69-setup-vapid.mjs
// Se as variáveis já existirem, não faz nada (para não invalidar aparelhos já inscritos).

import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const NAMES = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'];
const ENVS = ['production', 'preview'];
const isWin = process.platform === 'win32';

function vercel(args, input) {
  const r = spawnSync(isWin ? 'vercel.cmd' : 'vercel', args, {
    input,
    encoding: 'utf8',
    shell: isWin,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return { code: r.status, out: `${r.stdout || ''}\n${r.stderr || ''}` };
}

const ls = vercel(['env', 'ls']);
if (ls.code !== 0) {
  console.error('Não consegui listar as variáveis da Vercel. Confira se está em apps/mobile e logado (vercel whoami).');
  process.exit(1);
}
const existing = NAMES.filter((n) => new RegExp(`\\b${n}\\b`).test(ls.out));
if (existing.length === NAMES.length) {
  console.log('As variáveis VAPID já existem na Vercel. Nada a fazer.');
  process.exit(0);
}
if (existing.length > 0) {
  console.error(`Algumas variáveis já existem (${existing.join(', ')}). Remova-as antes para gerar um par novo e consistente.`);
  process.exit(1);
}

const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();
const values = {
  VAPID_PUBLIC_KEY: ecdh.getPublicKey().toString('base64url'),
  VAPID_PRIVATE_KEY: ecdh.getPrivateKey().toString('base64url'),
  VAPID_SUBJECT: 'mailto:suporte@acaifood.app.br',
};
if (Buffer.from(values.VAPID_PRIVATE_KEY, 'base64url').length !== 32) {
  console.error('Chave privada gerada com tamanho inesperado; rode de novo.');
  process.exit(1);
}

let ok = true;
for (const env of ENVS) {
  for (const name of NAMES) {
    const r = vercel(['env', 'add', name, env], values[name]);
    const success = r.code === 0;
    ok = ok && success;
    // imprime só o nome/ambiente e o resultado, nunca o valor
    console.log(`${success ? 'OK   ' : 'FALHA'} ${name} -> ${env}${success ? '' : ` (código ${r.code})`}`);
    if (!success) console.log(r.out.split(values[name]).join('[oculto]').slice(0, 400));
  }
}
console.log(ok ? 'Chaves VAPID gravadas. Faça um novo deploy para valer.' : 'Houve falhas; veja acima.');
process.exit(ok ? 0 : 1);
