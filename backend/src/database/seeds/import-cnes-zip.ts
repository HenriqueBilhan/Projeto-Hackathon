/**
 * Carrega a base oficial do CNES (arquivo BASE_DE_DADOS_CNES_AAAAMM.ZIP, baixado do Ministério da Saúde)
 * nas tabelas external_unit_types, external_municipalities e external_establishments, sem extrair o ZIP.
 *   npm run cnes:import                      (procura BASE_DE_DADOS_CNES*.zip na raiz do projeto ou em Downloads)
 *   npm run cnes:import -- caminho/arquivo.zip
 * Depois disso, informar apenas o código CNES no cadastro de unidade preenche os dados automaticamente.
 */
import { createHash } from 'crypto';
import { existsSync, readdirSync } from 'fs';
import { homedir } from 'os';
import { resolve } from 'path';
import { Readable } from 'stream';
import * as yauzl from 'yauzl';
import AppDataSource from '../data-source';
import { ExternalEstablishment, ExternalMunicipality, ExternalUnitType } from '../entities';

const BATCH = 1000;

function findZip(): string {
  const arg = process.argv[2] || process.env.CNES_ZIP;
  if (arg) { if (!existsSync(arg)) throw new Error(`Arquivo não encontrado: ${arg}`); return resolve(arg); }
  for (const dir of [resolve(process.cwd(), '..'), process.cwd(), resolve(homedir(), 'Downloads')]) {
    const f = existsSync(dir) && readdirSync(dir).find((n) => /^BASE_DE_DADOS_CNES.*\.zip$/i.test(n));
    if (f) return resolve(dir, f);
  }
  throw new Error('ZIP do CNES não encontrado. Informe o caminho: npm run cnes:import -- C:\\caminho\\BASE_DE_DADOS_CNES_202611.ZIP');
}

/** Lê uma entrada do ZIP em streaming (arquivos de centenas de MB). */
function openEntry(zip: string, match: RegExp): Promise<Readable> {
  return new Promise((ok, fail) => yauzl.open(zip, { lazyEntries: true, autoClose: false }, (err, z) => {
    if (err || !z) return fail(err);
    z.on('entry', (e: yauzl.Entry) => {
      if (!match.test(e.fileName)) return z.readEntry();
      z.openReadStream(e, (e2, s) => (e2 || !s ? fail(e2) : ok(s)));
    });
    z.on('end', () => fail(new Error(`Arquivo ${match} não encontrado dentro do ZIP.`)));
    z.readEntry();
  }));
}

/** Itera registros de um CSV ";"-separado com aspas (latin1), suportando quebras de linha dentro de campos. */
async function* records(stream: Readable): AsyncGenerator<string[]> {
  stream.setEncoding('latin1');
  let buf = '';
  const split = (line: string) => {
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true; else if (c === ';') { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  };
  const quotes = (s: string) => { let n = 0; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 34) n++; return n; };
  let pending = '';
  for await (const chunk of stream) {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, ''); buf = buf.slice(nl + 1);
      pending = pending ? `${pending}\n${line}` : line;
      if (quotes(pending) % 2 === 0) { if (pending) yield split(pending); pending = ''; }
    }
  }
  if (pending || buf) yield split(pending ? `${pending}\n${buf}` : buf);
}

async function* withHeader(stream: Readable): AsyncGenerator<Record<string, string>> {
  let head: string[] | null = null;
  for await (const r of records(stream)) {
    if (!head) { head = r; continue; }
    const o: Record<string, string> = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = r[i] ?? '';
    yield o;
  }
}

const s = (v: string | undefined, max: number) => { const t = (v || '').trim(); return t ? t.slice(0, max) : null; };
const digits = (v: string | undefined, max: number) => { const t = (v || '').replace(/\D/g, ''); return t ? t.slice(0, max) : null; };
const coord = (v: string | undefined) => { const n = Number((v || '').replace(',', '.')); return v && Number.isFinite(n) && n !== 0 && Math.abs(n) <= 180 ? n.toFixed(7) : null; };
const hash = (x: string) => createHash('sha256').update(x).digest('hex');
const dateIso = (v: string | undefined) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

async function flush<T extends object>(repo: { upsert: (rows: any, keys: string[]) => Promise<unknown> }, rows: T[], key: string) {
  if (rows.length) { await repo.upsert(rows, [key]); rows.length = 0; }
}

(async () => {
  const zip = findZip();
  console.log(`[cnes] lendo ${zip}`);
  await AppDataSource.initialize();
  const now = new Date();
  try {
    // 1) Tipos de unidade
    const types = AppDataSource.getRepository(ExternalUnitType); let rows: any[] = []; let n = 0;
    for await (const r of withHeader(await openEntry(zip, /tbTipoUnidade\d*\.csv$/i))) {
      const code = Number(r.CO_TIPO_UNIDADE); const desc = s(r.DS_TIPO_UNIDADE, 150);
      if (!Number.isInteger(code) || !desc) continue;
      rows.push({ codigoTipoUnidade: code, descricaoTipoUnidade: desc, contentHash: hash(`${code}|${desc}`), syncedAt: now, lastSyncLogId: null }); n++;
    }
    await flush(types, rows, 'codigoTipoUnidade'); console.log(`[cnes] tipos de unidade: ${n}`);

    // 2) Municípios
    const muns = AppDataSource.getRepository(ExternalMunicipality); rows = []; n = 0;
    for await (const r of withHeader(await openEntry(zip, /tbMunicipio\d*\.csv$/i))) {
      const cod = digits(r.CO_MUNICIPIO, 6); const nome = s(r.NO_MUNICIPIO, 120);
      if (!cod || cod.length !== 6 || !nome) continue;
      rows.push({ codigoMunicipio: cod, municipio: nome, codigoUf: cod.slice(0, 2), uf: s(r.CO_SIGLA_ESTADO, 60) || '', codigoRegiaoPais: cod.slice(0, 1), regiaoPais: '',
        codigoMacrorregiaoSaude: '', macrorregiaoSaude: '', codigoRegiaoSaude: '', regiaoSaude: '', populacaoEstimadaIbge2022: null,
        contentHash: hash(`${cod}|${nome}`), syncedAt: now, lastSyncLogId: null }); n++;
    }
    await flush(muns, rows, 'codigoMunicipio'); console.log(`[cnes] municípios: ${n}`);

    // 3) Estabelecimentos (CO_UNIDADE = município IBGE de 6 dígitos + código CNES de 7 dígitos)
    const est = AppDataSource.getRepository(ExternalEstablishment); rows = []; n = 0; let skipped = 0; let disabled = 0;
    for await (const r of withHeader(await openEntry(zip, /tbEstabelecimento\d*\.csv$/i))) {
      const cnes = digits(r.CO_CNES, 7)?.padStart(7, '0'); const nome = s(r.NO_RAZAO_SOCIAL, 255) || s(r.NO_FANTASIA, 255);
      if (!cnes || !nome) { skipped++; continue; }
      if (r.CO_MOTIVO_DESAB && r.CO_MOTIVO_DESAB.trim()) disabled++;
      const mun = digits(r.CO_UNIDADE, 13)?.slice(0, 6); const tipoCol = (r.TP_UNIDADE || r.CO_TIPO_UNIDADE || '').trim(); const tipo = Number(tipoCol);
      rows.push({
        codigoCnes: cnes, numeroCnpjEntidade: digits(r.NU_CNPJ_MANTENEDORA, 14), nomeRazaoSocial: nome, nomeFantasia: s(r.NO_FANTASIA, 255),
        naturezaOrganizacaoEntidade: null, tipoGestao: s(r.TP_GESTAO, 2), descricaoNivelHierarquia: null, descricaoEsferaAdministrativa: null,
        codigoTipoUnidade: tipoCol && Number.isInteger(tipo) ? tipo : null, codigoCepEstabelecimento: digits(r.CO_CEP, 8),
        enderecoEstabelecimento: s(r.NO_LOGRADOURO, 255), numeroEstabelecimento: s(r.NU_ENDERECO, 20), bairroEstabelecimento: s(r.NO_BAIRRO, 120),
        numeroTelefoneEstabelecimento: s(r.NU_TELEFONE, 40), latitude: coord(r.NU_LATITUDE), longitude: coord(r.NU_LONGITUDE),
        enderecoEmailEstabelecimento: s(r.NO_EMAIL, 150), numeroCnpj: digits(r.NU_CNPJ, 14), codigoIdentificadorTurnoAtendimento: s(r.CO_TURNO_ATENDIMENTO, 4),
        descricaoTurnoAtendimento: null, fazAtendimentoAmbulatorialSus: null, codigoEstabelecimentoSaude: null,
        codigoUf: mun && mun.length === 6 ? Number(mun.slice(0, 2)) : null, codigoMunicipio: mun && mun.length === 6 ? mun : null,
        descricaoNaturezaJuridica: s(r.CO_NATUREZA_JUR, 10), codigoMotivoDesabilitacao: s(r.CO_MOTIVO_DESAB, 10),
        possuiCentroCirurgico: null, possuiCentroObstetrico: null, possuiCentroNeonatal: null, possuiAtendimentoHospitalar: null, possuiServicoApoio: null, possuiAtendimentoAmbulatorial: null,
        codigoAtividadeEnsinoUnidade: null, codigoNaturezaOrganizacaoUnidade: null, codigoNivelHierarquiaUnidade: s(r.NIVEL_DEP, 10), codigoEsferaAdministrativaUnidade: null,
        dataAtualizacao: dateIso(r["TO_CHAR(DT_ATUALIZACAO,'DD/MM/YYYY')"]),
        contentHash: hash(`${cnes}|${nome}|${r.NO_LOGRADOURO}|${tipoCol}`), syncedAt: now, lastSyncLogId: null,
      }); n++;
      if (rows.length >= BATCH) { await flush(est, rows, 'codigoCnes'); if (n % 50000 < BATCH) console.log(`[cnes] estabelecimentos: ${n}…`); }
    }
    await flush(est, rows, 'codigoCnes');
    console.log(`[cnes] estabelecimentos: ${n} carregados (${disabled} desabilitados, ${skipped} ignorados sem nome/CNES)`);
    console.log('[cnes] concluído');
  } finally { await AppDataSource.destroy(); }
})().catch((e) => { console.error('[cnes] falhou:', e.message); process.exit(1); });
