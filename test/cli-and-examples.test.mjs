import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
}

function runPython(scriptPath) {
  const candidates = process.platform === 'win32'
    ? [['py', ['-3']], ['python', []], ['python3', []]]
    : [['python3', []], ['python', []]];
  for (const [cmd, prefix] of candidates) {
    const probe = spawnSync(cmd, [...prefix, '--version'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
    if (probe.error || probe.status !== 0) continue;
    return execFileSync(cmd, [...prefix, scriptPath], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  }
  return null;
}

test('CLI exibe ajuda com codigo 0 e rejeita comando desconhecido com codigo 2', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /open-prazos-cpc-br prazo/);

  const bad = runCli(['desconhecido']);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Comando desconhecido/);
});

test('CLI prazo calcula CPC em JSON e em texto legivel', () => {
  const jsonRes = runCli(['prazo', '--inicio', '2026-12-15', '--dias', '15', '--regime', 'cpc_dias_uteis', '--feriado', '2027-01-25', '--json']);
  assert.equal(jsonRes.status, 0, jsonRes.stderr);
  const parsed = JSON.parse(jsonRes.stdout);
  assert.equal(parsed.vencimento, '2027-02-10');

  const textRes = runCli(['prazo', '--inicio', '2026-06-03', '--dias', '1']);
  assert.equal(textRes.status, 0, textRes.stderr);
  assert.match(textRes.stdout, /Vencimento: 2026-06-05/);
});

test('CLI renuncia calcula marco defensivo art. 112 CPC em JSON', () => {
  const res = runCli(['renuncia', '--juntada', '2026-05-06', '--notificacao', '2026-05-04', '--json']);
  assert.equal(res.status, 0, res.stderr);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.marcoDefensivoAdotado, 'juntada_nos_autos');
  assert.equal(parsed.termoFinalMaisProtetivo, '2026-05-20');
});

test('CLI atualizacao e distrato leem arquivo JSON de entrada', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prazos-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const atualFile = join(dir, 'atual.json');
  writeFileSync(atualFile, JSON.stringify({
    valorOriginal: 10_000,
    dataInicial: '2024-08-01',
    dataFinal: '2024-09-30',
    aplicarMultaArt1336: true,
    seriesMensais: {
      '2024-08': { indicePrePct: 0.25, ipcaPct: 0.12, selicPct: 0.87 },
      '2024-09': { ipcaPct: 0.44, selicPct: 0.84 },
    },
  }));
  const r1 = runCli(['atualizacao', '--input', atualFile, '--json']);
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(JSON.parse(r1.stdout).corteLegal.houveSplitTransicao, true);

  const distFile = join(dir, 'distrato.json');
  writeFileSync(distFile, JSON.stringify({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 25,
  }));
  const r2 = runCli(['distrato', '--input', distFile, '--json']);
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(JSON.parse(r2.stdout).resumoBrl.valorDevolucao, 75_000);
});

test('CLI retorna codigo 2 para flags invalidas ou ausencia de --input', () => {
  assert.equal(runCli(['atualizacao']).status, 2);
  assert.equal(runCli(['distrato']).status, 2);
  assert.equal(runCli(['prazo', '--inicio', 'invalido', '--dias', '5']).status, 2);
});

test('CLI rejeita arquivo JSON com UTF-8 invalido ou acima de 4 MiB', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prazos-cli-sec-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const badUtf8 = join(dir, 'invalido.json');
  writeFileSync(badUtf8, Buffer.from([0xff, 0xfe]));
  const r1 = runCli(['atualizacao', '--input', badUtf8]);
  assert.equal(r1.status, 2);

  const bigFile = join(dir, 'grande.json');
  writeFileSync(bigFile, Buffer.alloc(4 * 1024 * 1024 + 64, 0x20));
  const r2 = runCli(['distrato', '--input', bigFile]);
  assert.equal(r2.status, 2);
  assert.match(r2.stderr, /4 MiB/);
});

test('Exemplos Node executam com sucesso e retornam JSON consistente', () => {
  for (const [name, check] of [
    ['prazos-e-renuncia.mjs', (d) => assert.equal(d.prazoCpc.vencimento, '2027-02-10')],
    ['atualizacao-lei-14905.mjs', (d) => assert.equal(d.resumoBrl.totalAtualizado, 10649.62)],
    ['distrato-lei-13786.mjs', (d) => assert.equal(d.culpaIncorporadora.resumoBrl.valorDevolucao, 104250)],
  ]) {
    const file = fileURLToPath(new URL(`../examples/${name}`, import.meta.url));
    const parsed = JSON.parse(execFileSync(process.execPath, [file], { encoding: 'utf8', timeout: 15_000, windowsHide: true }));
    check(parsed);
  }
});

test('Exemplo paridade_python.py valida paridade canonica exata entre Node e Python nos 4 motores', () => {
  const file = fileURLToPath(new URL('../examples/paridade_python.py', import.meta.url));
  const raw = runPython(file);
  assert.ok(raw !== null, 'Python 3 deve estar disponivel.');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.paridade_node_prazo_cpc, true);
  assert.equal(parsed.paridade_node_todos_os_motores, true);
  assert.equal(parsed.atualizacao_total_brl, 10649.62);
  assert.equal(parsed.distrato_atraso_alem_180d, 65);
});

test('Benchmark scripts/bench.mjs mede os 6 cenarios em modo rapido JSON', () => {
  const file = fileURLToPath(new URL('../scripts/bench.mjs', import.meta.url));
  const out = JSON.parse(execFileSync(process.execPath, [file, '--iterations', '20', '--json'], {
    encoding: 'utf8',
    timeout: 20_000,
    windowsHide: true,
  }));
  assert.equal(out.package, manifest.name);
  assert.equal(out.version, manifest.version);
  assert.equal(out.results.length, 6);
  for (const row of out.results) {
    assert.ok(row.opsPerSec > 0);
    assert.ok(row.p95Ms >= row.p50Ms);
    assert.ok(row.p99Ms >= row.p95Ms);
  }
});

test('Artefatos de lancamento v1.0.0 existem e estao sincronizados', () => {
  const obrigatorios = [
    '.github/workflows/ci.yml',
    'README.md',
    'README.en.md',
    'CHANGELOG.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'CODE_OF_CONDUCT.md',
    'CITATION.cff',
    'LICENSE',
    'docs/BENCHMARKS.md',
    'scripts/bench.mjs',
    'scripts/hygiene.mjs',
    'scripts/check-package.mjs',
  ];
  for (const rel of obrigatorios) {
    assert.equal(existsSync(new URL(rel, root)), true, `Arquivo ausente: ${rel}`);
  }
  assert.equal(manifest.version, '1.0.0');
  assert.equal(manifest.scripts.bench, 'node scripts/bench.mjs');
});
