import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DATA_CORTE_LEI_14905,
  MULTA_ART_1336_CC_PCT,
  ULTIMO_DIA_PRE_LEI_14905,
  calcularAtualizacaoLei14905,
  calcularTaxaLegalMensal,
} from '../src/atualizacao.mjs';

test('Constantes de corte da Lei 14.905/2024 e multa art. 1.336 CC estao fixadas', () => {
  assert.equal(ULTIMO_DIA_PRE_LEI_14905, '2024-08-29');
  assert.equal(DATA_CORTE_LEI_14905, '2024-08-30');
  assert.equal(MULTA_ART_1336_CC_PCT, 2);
});

test('calcularTaxaLegalMensal aplica razao multiplicativa da Resolucao CMN 5.171/2024', () => {
  const res = calcularTaxaLegalMensal(0.87, 0.12);
  assert.equal(res.taxaLegalBrutaPct, 0.749101);
  assert.equal(res.taxaLegalAplicadaPct, 0.749101);
  assert.equal(res.pisoZeroAcionado, false);

  const bcb42059 = calcularTaxaLegalMensal(0.907122, 0.30);
  assert.equal(bcb42059.taxaLegalBrutaPct, 0.605306);
  assert.equal(bcb42059.taxaLegalAplicadaPct, 0.605306);
});

test('calcularTaxaLegalMensal aciona piso 0% quando IPCA supera SELIC (art. 406 par. 3o CC)', () => {
  const res = calcularTaxaLegalMensal(0.82, 0.95);
  assert.equal(res.taxaLegalBrutaPct, -0.128777);
  assert.equal(res.taxaLegalAplicadaPct, 0);
  assert.equal(res.pisoZeroAcionado, true);
});

test('calcularTaxaLegalMensal resulta exatamente zero sem piso quando SELIC === IPCA', () => {
  const res = calcularTaxaLegalMensal(0.5, 0.5);
  assert.equal(res.taxaLegalBrutaPct, 0);
  assert.equal(res.taxaLegalAplicadaPct, 0);
  assert.equal(res.pisoZeroAcionado, false);
});

test('calcularTaxaLegalMensal reflete deflacao do IPCA pela formula da Resolucao CMN 5.171/2024', () => {
  const res = calcularTaxaLegalMensal(0.85, -0.10);
  assert.equal(res.taxaLegalBrutaPct, 0.950951);
  assert.equal(res.taxaLegalAplicadaPct, 0.950951);
  assert.equal(res.pisoZeroAcionado, false);
});

test('Periodo integralmente pre-Lei 14.905 (ate 29/08/2024) aplica tabela pratica e 1% a.m.', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-07-01',
    dataFinal: '2024-08-29',
    seriesMensais: {
      '2024-07': { indicePrePct: 0.50 },
      '2024-08': { indicePrePct: 0.31 },
    },
  });
  assert.equal(res.corteLegal.houveSplitTransicao, false);
  assert.equal(res.periodo.diasPreLei14905, 60);
  assert.equal(res.periodo.diasPosLei14905, 0);
  assert.equal(res.resumoBrl.jurosPosLei14905, 0);
  assert.ok(res.resumoBrl.jurosPreLei14905 > 0);
  assert.equal(res.memoriaMensal.length, 2);
  assert.equal(res.memoriaMensal[1].diasAtivos, 29);
});

test('Periodo integralmente pos-Lei 14.905 (a partir de 30/08/2024) aplica IPCA e Taxa Legal', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-08-30',
    dataFinal: '2024-09-30',
    seriesMensais: {
      '2024-08': { ipcaPct: 0.31, selicPct: 0.93 },
      '2024-09': { ipcaPct: 0.44, selicPct: 0.84 },
    },
  });
  assert.equal(res.corteLegal.houveSplitTransicao, false);
  assert.equal(res.periodo.diasPreLei14905, 0);
  assert.equal(res.periodo.diasPosLei14905, 32);
  assert.equal(res.resumoBrl.jurosPreLei14905, 0);
  assert.ok(res.resumoBrl.jurosPosLei14905 > 0);
  assert.equal(res.memoriaMensal[0].diasAtivos, 2);
});

test('Split exato dentro de agosto/2024 divide 29/31 pre e 2/31 pos', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-08-01',
    dataFinal: '2024-08-31',
    seriesMensais: {
      '2024-08': { indicePrePct: 0.31, ipcaPct: 0.31, selicPct: 0.93 },
    },
  });
  assert.equal(res.corteLegal.houveSplitTransicao, true);
  assert.equal(res.memoriaMensal.length, 2);
  assert.equal(res.memoriaMensal[0].regime, 'pre_lei_14905');
  assert.equal(res.memoriaMensal[0].inicioSegmento, '2024-08-01');
  assert.equal(res.memoriaMensal[0].fimSegmento, '2024-08-29');
  assert.equal(res.memoriaMensal[0].diasAtivos, 29);
  assert.equal(res.memoriaMensal[1].regime, 'pos_lei_14905');
  assert.equal(res.memoriaMensal[1].inicioSegmento, '2024-08-30');
  assert.equal(res.memoriaMensal[1].fimSegmento, '2024-08-31');
  assert.equal(res.memoriaMensal[1].diasAtivos, 2);
});

test('Split minimo de 2 dias (29/08/2024 a 30/08/2024) produz exatamente 1 dia em cada regime', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 5_000,
    dataInicial: '2024-08-29',
    dataFinal: '2024-08-30',
    seriesMensais: {
      '2024-08': { indicePrePct: 0.31, ipcaPct: 0.31, selicPct: 0.93 },
    },
  });
  assert.equal(res.periodo.diasPreLei14905, 1);
  assert.equal(res.periodo.diasPosLei14905, 1);
  assert.equal(res.corteLegal.houveSplitTransicao, true);
});

test('Aplica multa de 2% do art. 1.336 par. 1o CC sobre principal corrigido', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 1_000,
    dataInicial: '2024-09-01',
    dataFinal: '2024-09-30',
    aplicarMultaArt1336: true,
    seriesMensais: {
      '2024-09': { ipcaPct: 1.0, selicPct: 1.0 },
    },
  });
  assert.equal(res.resumoBrl.principalCorrigido, 1010);
  assert.equal(res.resumoBrl.jurosTotal, 0);
  assert.equal(res.resumoBrl.multaPct, 2);
  assert.equal(res.resumoBrl.multa, 20.2);
  assert.equal(res.resumoBrl.totalAtualizado, 1030.2);
  assert.match(res.resumoBrl.multaFundamento, /1\.336/);
});

test('Permite multaPct customizada e anula multa quando omitida', () => {
  const semMulta = calcularAtualizacaoLei14905({
    valorOriginal: 1_000,
    dataInicial: '2024-09-01',
    dataFinal: '2024-09-30',
    seriesMensais: { '2024-09': { ipcaPct: 0, selicPct: 0 } },
  });
  const com10 = calcularAtualizacaoLei14905({
    valorOriginal: 1_000,
    dataInicial: '2024-09-01',
    dataFinal: '2024-09-30',
    multaPct: 10,
    seriesMensais: { '2024-09': { ipcaPct: 0, selicPct: 0 } },
  });
  assert.equal(semMulta.resumoBrl.multa, 0);
  assert.equal(semMulta.resumoBrl.multaFundamento, null);
  assert.equal(com10.resumoBrl.multa, 100);
  assert.equal(com10.resumoBrl.totalAtualizado, 1100);
});

test('dataInicioJuros posterior zera juros nos meses anteriores sem afetar correcao', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-07-01',
    dataFinal: '2024-09-30',
    dataInicioJuros: '2024-09-01',
    seriesMensais: {
      '2024-07': { indicePrePct: 0.5 },
      '2024-08': { indicePrePct: 0.5, ipcaPct: 0.5, selicPct: 1.0 },
      '2024-09': { ipcaPct: 0.4, selicPct: 0.9 },
    },
  });
  assert.equal(res.resumoBrl.jurosPreLei14905, 0);
  assert.equal(res.memoriaMensal[0].taxaJurosAplicadaPct, 0);
  assert.equal(res.memoriaMensal[1].taxaJurosAplicadaPct, 0);
  assert.equal(res.memoriaMensal[2].taxaJurosAplicadaPct, 0);
  assert.equal(res.memoriaMensal[3].taxaJurosAplicadaPct, 0.498008);
});

test('proRataMesParcial=false aplica competencia cheia em mes parcial sem split', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-09-15',
    dataFinal: '2024-09-30',
    proRataMesParcial: false,
    seriesMensais: { '2024-09': { ipcaPct: 1.0, selicPct: 1.5 } },
  });
  assert.equal(res.memoriaMensal[0].fracaoCorrecao, 1);
  assert.equal(res.resumoBrl.principalCorrigido, 10100);
  assert.equal(res.resumoBrl.jurosPosLei14905, 50);
});

test('Soma exata em centavos inteiros fecha sem residuos de ponto flutuante', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 12_345.67,
    dataInicial: '2024-07-15',
    dataFinal: '2024-10-20',
    aplicarMultaArt1336: true,
    seriesMensais: {
      '2024-07': { indicePrePct: 0.38 },
      '2024-08': { indicePrePct: 0.25, ipcaPct: 0.12, selicPct: 0.87 },
      '2024-09': { ipcaPct: 0.44, selicPct: 0.84 },
      '2024-10': { ipcaPct: 0.95, selicPct: 0.90 },
    },
  });
  assert.equal(
    res.centavos.principalCorrigido + res.centavos.jurosPreLei14905 + res.centavos.jurosPosLei14905 + res.centavos.multa,
    res.centavos.totalAtualizado,
  );
  assert.equal(res.periodo.pisoZeroTaxaLegalAcionadoVezes, 1);
});

for (const [label, fn] of [
  ['valorOriginal zero', () => calcularAtualizacaoLei14905({ valorOriginal: 0, dataInicial: '2024-09-01', dataFinal: '2024-09-30', seriesMensais: {} })],
  ['valorOriginal negativo', () => calcularAtualizacaoLei14905({ valorOriginal: -100, dataInicial: '2024-09-01', dataFinal: '2024-09-30', seriesMensais: {} })],
  ['dataFinal anterior', () => calcularAtualizacaoLei14905({ valorOriginal: 100, dataInicial: '2024-09-10', dataFinal: '2024-09-01', seriesMensais: {} })],
  ['dataInicioJuros anterior a dataInicial', () => calcularAtualizacaoLei14905({ valorOriginal: 100, dataInicial: '2024-09-10', dataFinal: '2024-09-30', dataInicioJuros: '2024-09-01', seriesMensais: {} })],
  ['dataInicioJuros posterior a dataFinal', () => calcularAtualizacaoLei14905({ valorOriginal: 100, dataInicial: '2024-09-01', dataFinal: '2024-09-10', dataInicioJuros: '2024-09-20', seriesMensais: {} })],
  ['competencia ausente', () => calcularAtualizacaoLei14905({ valorOriginal: 100, dataInicial: '2024-09-01', dataFinal: '2024-09-30', seriesMensais: {} })],
  ['ipcaPct ausente pos-corte', () => calcularAtualizacaoLei14905({ valorOriginal: 100, dataInicial: '2024-09-01', dataFinal: '2024-09-30', seriesMensais: { '2024-09': { selicPct: 0.9 } } })],
  ['multaPct negativa', () => calcularAtualizacaoLei14905({ valorOriginal: 100, dataInicial: '2024-09-01', dataFinal: '2024-09-30', multaPct: -1, seriesMensais: { '2024-09': { ipcaPct: 0.1, selicPct: 0.8 } } })],
  ['selicPct NaN', () => calcularTaxaLegalMensal(Number.NaN, 0.5)],
  ['ipcaPct Infinity', () => calcularTaxaLegalMensal(0.8, Number.POSITIVE_INFINITY)],
  ['taxa acima de 100%', () => calcularTaxaLegalMensal(150, 0.5)],
]) {
  test(`Atualizacao rejeita ${label}`, () => {
    assert.throws(fn, RangeError);
  });
}
