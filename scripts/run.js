/**
 * Orquestrador na raiz: garante dependências e .env do backend antes de rodar.
 *   npm run seed  -> instala deps (se faltar), cria .env, aplica migrations e roda o seed
 *   npm run dev   -> instala deps (se faltar), cria .env, aplica migrations e sobe a API em modo dev
 */
const { existsSync, copyFileSync, readFileSync, writeFileSync } = require('fs');
const { resolve } = require('path');
const { randomBytes } = require('crypto');
const { spawnSync } = require('child_process');

const backend = resolve(__dirname, '..', 'backend');
const envFile = resolve(backend, '.env');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(args) {
  const r = spawnSync(npm, args, { cwd: backend, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status || 1);
}

function setVar(env, key, value) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  return re.test(env) ? env.replace(re, `${key}=${value}`) : `${env.trimEnd()}\n${key}=${value}\n`;
}

function ensureEnv() {
  if (!existsSync(envFile)) {
    copyFileSync(resolve(backend, '.env.example'), envFile);
    console.log('[setup] backend/.env criado a partir do .env.example');
  }
  let env = readFileSync(envFile, 'utf8');
  const get = (k) => (env.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1] || '';
  const before = env;
  if (get('JWT_ACCESS_SECRET').length < 32) env = setVar(env, 'JWT_ACCESS_SECRET', randomBytes(48).toString('base64url'));
  // Admin inicial para conseguir logar após o seed (CPF válido de teste). Troque em produção.
  if (!get('ADMIN_CPF')) env = setVar(env, 'ADMIN_CPF', '52998224725');
  if (!get('ADMIN_PASSWORD')) env = setVar(env, 'ADMIN_PASSWORD', 'Admin@12345');
  if (env !== before) { writeFileSync(envFile, env); console.log('[setup] backend/.env atualizado (JWT_ACCESS_SECRET / ADMIN_*)'); }
}

const cmd = process.argv[2];
if (!existsSync(resolve(backend, 'node_modules'))) { console.log('[setup] instalando dependências do backend...'); run(['install']); }
ensureEnv();
run(['run', 'migration:run']);
if (cmd === 'seed') run(['run', 'seed']);
else if (cmd === 'dev') run(['run', 'dev']);
else { console.error('Uso: node scripts/run.js <seed|dev>'); process.exit(1); }
