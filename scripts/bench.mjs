#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import {
  avaliarTolerancia180Dias,
  calcularAtualizacaoLei14905,
  calcularDistratoLei13786,
  calcularPrazoProcessual,
  calcularRenunciaMandato,
} from '../src/index.mjs';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function parseArgs(argv) {
  let iterations = 1000;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--iterations') {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (!Number.isInteger(parsed) || parsed < 5 || parsed > 100_000) {
        throw new RangeError('--iterations deve ser um inteiro entre 5 e 100000.');
      }
      iterations = parsed;
      i += 1;
    } else {
      throw new RangeError(`Argumento nao reconhecido: ${arg}`);
    }
  }
  return { iterations, json };
}

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function round(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function benchSync(name, fn, iterations, warmup = 25) {
  for (let i = 0; i < warmup; i += 1) fn();
  const samples = new Array(iterations);
  const t0 = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    const start = performance.now();
    fn();
    samples[i] = performance.now() - start;
  }
  const totalMs = performance.now() - t0;
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const opsPerSec = totalMs > 0 ? (sorted.length / totalMs) * 1000 : 0;
  return {
    name,
    iterations: sorted.length,
    totalMs: round(totalMs, 3),
    opsPerSec: Math.round(opsPerSec),
    meanMs: round(sum / sorted.length, 4),
    p50Ms: round(percentile(sorted, 50), 4),
    p95Ms: round(percentile(sorted, 95), 4),
    p99Ms: round(percentile(sorted, 99), 4),
  };
}

function main() {
  const { iterations, json } = parseArgs(process.argv.slice(2));
  const series = {
    '2024-01': { indicePrePct: 0.42 },
    '2024-02': { indicePrePct: 0.81 },
    '2024-03': { indicePrePct: 0.19 },
    '2024-04': { indicePrePct: 0.37 },
    '2024-05': { indicePrePct: 0.46 },
    '2024-06': { indicePrePct: 0.25 },
    '2024-07': { indicePrePct: 0.38 },
    '2024-08': { indicePrePct: 0.25, ipcaPct: 0.12, selicPct: 0.87 },
    '2024-09': { ipcaPct: 0.44, selicPct: 0.84 },
    '2024-10': { ipcaPct: 0.95, selicPct: 0.90 },
    '2024-11': { ipcaPct: 0.39, selicPct: 0.88 },
    '2024-12': { ipcaPct: 0.52, selicPct: 0.93 },
  };
  const parcelas = Array.from({ length: 24 }, (_, idx) => {
    const year = 2024 + Math.floor(idx / 12);
    const month = String((idx % 12) + 1).padStart(2, '0');
    return { data: `${year}-${month}-10`, valor: 4_500, fatorCorrecao: 1.04 };
  });

  const results = [
    benchSync(
      'prazo_cpc_15d_recesso',
      () => calcularPrazoProcessual({
        dataInicio: '2026-12-15',
        dias: 15,
        regime: 'cpc_dias_uteis',
        feriadosLocais: ['2027-01-25'],
      }),
      iterations,
    ),
    benchSync(
      'prazo_clt_e_fonaje_8d_10d',
      () => {
        calcularPrazoProcessual({ dataInicio: '2026-06-03', dias: 8, regime: 'clt_dias_uteis' });
        calcularPrazoProcessual({ dataInicio: '2026-06-03', dias: 10, regime: 'fonaje_juizados' });
      },
      iterations,
    ),
    benchSync(
      'renuncia_mandato_art_112',
      () => calcularRenunciaMandato({
        dataNotificacaoCliente: '2026-05-04',
        dataJuntadaNosAutos: '2026-05-06',
      }),
      iterations,
    ),
    benchSync(
      'atualizacao_split_lei_14905_12m',
      () => calcularAtualizacaoLei14905({
        valorOriginal: 25_000,
        dataInicial: '2024-01-10',
        dataFinal: '2024-12-20',
        aplicarMultaArt1336: true,
        seriesMensais: series,
      }),
      iterations,
    ),
    benchSync(
      'distrato_lei_13786_24_parcelas',
      () => calcularDistratoLei13786({
        modalidade: 'iniciativa_comprador_patrimonio_afetacao',
        valorContrato: 500_000,
        parcelasPagas: parcelas,
        percentualRetencaoContratual: 50,
        comissaoCorretagem: 12_000,
        dataPrevistaEntrega: '2025-06-01',
        dataReferenciaEntrega: '2026-02-01',
        clausulaToleranciaExpressa: true,
      }),
      iterations,
    ),
    benchSync(
      'tolerancia_180_dias_art_43a',
      () => avaliarTolerancia180Dias({
        dataPrevistaEntrega: '2025-06-01',
        dataReferencia: '2026-02-01',
        clausulaToleranciaExpressa: true,
      }),
      iterations,
    ),
  ];

  const cpus = os.cpus();
  const report = {
    package: manifest.name,
    version: manifest.version,
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: cpus[0]?.model?.trim() || 'unknown',
      cpuCores: cpus.length,
      memoryGiB: Math.round(os.totalmem() / (1024 ** 3)),
    },
    results,
  };

  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`${report.package}@${report.version} | Node ${report.environment.node} | ${report.environment.platform}/${report.environment.arch}`);
  console.log('| Operacao | Iteracoes | Ops/s | Media (ms) | p50 (ms) | p95 (ms) | p99 (ms) |');
  console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of results) {
    console.log(
      `| ${row.name} | ${row.iterations} | ${row.opsPerSec} | ${row.meanMs} | ${row.p50Ms} | ${row.p95Ms} | ${row.p99Ms} |`,
    );
  }
}

main();
