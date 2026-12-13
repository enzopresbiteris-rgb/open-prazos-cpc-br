#!/usr/bin/env node
import { calcularAtualizacaoLei14905 } from '../src/atualizacao.mjs';

const resultado = calcularAtualizacaoLei14905({
  valorOriginal: 10_000,
  dataInicial: '2024-07-01',
  dataFinal: '2024-10-31',
  aplicarMultaArt1336: true,
  seriesMensais: {
    '2024-07': { indicePrePct: 0.38 },
    '2024-08': { indicePrePct: 0.25, ipcaPct: 0.12, selicPct: 0.87 },
    '2024-09': { ipcaPct: 0.44, selicPct: 0.84 },
    '2024-10': { ipcaPct: 0.95, selicPct: 0.90 },
  },
});

console.log(JSON.stringify({
  corteLegal: resultado.corteLegal,
  periodo: resultado.periodo,
  resumoBrl: resultado.resumoBrl,
  segmentosAgosto2024: resultado.memoriaMensal.filter((m) => m.competencia === '2024-08'),
  pisoZeroOutubro2024: resultado.memoriaMensal.find((m) => m.competencia === '2024-10'),
}, null, 2));
