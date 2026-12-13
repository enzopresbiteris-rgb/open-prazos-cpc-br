import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRAZO_TOLERANCIA_MAXIMO_DIAS,
  TAXA_FRUICAO_TETO_MENSAL_PCT,
  TETO_RETENCAO_AFETACAO_PCT,
  TETO_RETENCAO_COMUM_PCT,
  avaliarTolerancia180Dias,
  calcularDistratoLei13786,
} from '../src/distrato.mjs';

test('Constantes legais da Lei 13.786/2018 conferem com a Lei 4.591/1964', () => {
  assert.equal(TETO_RETENCAO_COMUM_PCT, 25);
  assert.equal(TETO_RETENCAO_AFETACAO_PCT, 50);
  assert.equal(PRAZO_TOLERANCIA_MAXIMO_DIAS, 180);
  assert.equal(TAXA_FRUICAO_TETO_MENSAL_PCT, 0.5);
});

test('avaliarTolerancia180Dias nao caracteriza atraso dentro dos 180 dias quando clausula expressa confirmada', () => {
  const noPrazo = avaliarTolerancia180Dias({
    dataPrevistaEntrega: '2025-06-01',
    dataReferencia: '2025-05-15',
    clausulaToleranciaExpressa: true,
  });
  const exatamente180 = avaliarTolerancia180Dias({
    dataPrevistaEntrega: '2025-06-01',
    dataReferencia: '2025-11-28',
    clausulaToleranciaExpressa: true,
  });
  assert.equal(noPrazo.atrasoCaracterizado, false);
  assert.equal(noPrazo.diasAtrasoBruto, 0);
  assert.equal(exatamente180.dataLimiteTolerancia, '2025-11-28');
  assert.equal(exatamente180.diasAtrasoBruto, 180);
  assert.equal(exatamente180.diasAtrasoAlemTolerancia, 0);
  assert.equal(exatamente180.atrasoCaracterizado, false);
});

test('avaliarTolerancia180Dias caracteriza atraso no 181o dia e limita clausula abusiva > 180', () => {
  const dia181 = avaliarTolerancia180Dias({
    dataPrevistaEntrega: '2025-06-01',
    dataReferencia: '2025-11-29',
    clausulaToleranciaExpressa: true,
  });
  assert.equal(dia181.atrasoCaracterizado, true);
  assert.equal(dia181.diasAtrasoAlemTolerancia, 1);

  const abusiva = avaliarTolerancia180Dias({
    dataPrevistaEntrega: '2025-06-01',
    dataReferencia: '2026-01-10',
    diasToleranciaContratual: 240,
    clausulaToleranciaExpressa: true,
  });
  assert.equal(abusiva.toleranciaLimitadaA180Dias, true);
  assert.equal(abusiva.diasToleranciaEfetivos, 180);
  assert.equal(abusiva.dataLimiteTolerancia, '2025-11-28');
  assert.equal(abusiva.diasAtrasoAlemTolerancia, 43);
});

test('Distrato comum aplica teto legal de 25% como hipotese apenas mediante opt-in explicito', () => {
  const res = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 100_000,
    aplicarTetoComoHipotese: true,
  });
  assert.equal(res.retencao.tetoLegalPct, 25);
  assert.equal(res.retencao.percentualAplicadoPct, 25);
  assert.equal(res.retencao.origemPercentualRetencao, 'hipotese_teto_legal');
  assert.equal(res.resumoBrl.retencaoPenaConvencional, 25_000);
  assert.equal(res.resumoBrl.valorDevolucao, 75_000);
  assert.equal(res.prazoRestituicao.dias, 180);
});

test('Distrato comum limita clausula contratual acima de 25% e respeita percentual menor', () => {
  const limitado = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 40,
  });
  const menor = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 15,
  });
  assert.equal(limitado.retencao.retencaoLimitadaPeloTetoLegal, true);
  assert.equal(limitado.retencao.percentualAplicadoPct, 25);
  assert.equal(menor.retencao.retencaoLimitadaPeloTetoLegal, false);
  assert.equal(menor.resumoBrl.retencaoPenaConvencional, 15_000);
  assert.equal(menor.resumoBrl.valorDevolucao, 85_000);
});

test('Distrato com patrimonio de afetacao aplica teto de 50% e prazo 30 dias pos habite-se', () => {
  const res = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_patrimonio_afetacao',
    valorTotalPago: 120_000,
    percentualRetencaoContratual: 60,
  });
  assert.equal(res.retencao.tetoLegalPct, 50);
  assert.equal(res.retencao.percentualAplicadoPct, 50);
  assert.equal(res.retencao.retencaoLimitadaPeloTetoLegal, true);
  assert.equal(res.resumoBrl.retencaoPenaConvencional, 60_000);
  assert.equal(res.resumoBrl.valorDevolucao, 60_000);
  assert.equal(res.prazoRestituicao.dias, 30);
  assert.match(res.prazoRestituicao.marco, /habite-se/);
});

test('Culpa exclusiva da incorporadora devolve 100% em 60 dias sem retencao nem deducoes', () => {
  const res = calcularDistratoLei13786({
    modalidade: 'culpa_incorporadora_atraso',
    valorContrato: 450_000,
    valorTotalPago: 150_000,
    percentualRetencaoContratual: 50,
    comissaoCorretagem: 10_000,
    houveEntregaImovel: true,
    mesesPosse: 3,
    encargosPosse: 2_000,
    dataPrevistaEntrega: '2025-01-01',
    dataReferenciaEntrega: '2025-09-01',
    clausulaToleranciaExpressa: true,
  });
  assert.equal(res.retencao.percentualAplicadoPct, 0);
  assert.equal(res.resumoBrl.corretagemDeduzida, 0);
  assert.equal(res.resumoBrl.retencaoPenaConvencional, 0);
  assert.equal(res.resumoBrl.taxaFruicao, 0);
  assert.equal(res.resumoBrl.encargosPosseDeduzidos, 0);
  assert.equal(res.resumoBrl.valorDevolucao, 150_000);
  assert.equal(res.prazoRestituicao.dias, 60);
  assert.equal(res.analiseAtraso.atrasoCaracterizado, true);
  assert.equal(res.analiseAtraso.diasAtrasoAlemTolerancia, 63);
  assert.equal(res.analiseAtraso.indenizacaoManutencaoContratoArt43APar2Brl, 3_150);
});

test('Deduz corretagem apenas quando destacada e incide pena sobre base liquida', () => {
  const destacada = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 25,
    comissaoCorretagem: 10_000,
    corretagemDestacadaEmContrato: true,
  });
  const naoDestacada = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 25,
    comissaoCorretagem: 10_000,
    corretagemDestacadaEmContrato: false,
  });
  assert.equal(destacada.resumoBrl.corretagemDeduzida, 10_000);
  assert.equal(destacada.resumoBrl.baseCalculoPenaConvencional, 90_000);
  assert.equal(destacada.resumoBrl.retencaoPenaConvencional, 22_500);
  assert.equal(destacada.resumoBrl.valorDevolucao, 67_500);

  assert.equal(naoDestacada.resumoBrl.corretagemDeduzida, 0);
  assert.equal(naoDestacada.resumoBrl.retencaoPenaConvencional, 25_000);
  assert.equal(naoDestacada.resumoBrl.valorDevolucao, 75_000);
});

test('Taxa de fruicao (teto 0,5% a.m.) e encargos so incidem com entrega efetiva do imovel', () => {
  const semEntrega = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorContrato: 400_000,
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 25,
    houveEntregaImovel: false,
    mesesPosse: 6,
    encargosPosse: 3_000,
  });
  const comEntrega = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorContrato: 400_000,
    valorTotalPago: 100_000,
    percentualRetencaoContratual: 25,
    houveEntregaImovel: true,
    mesesPosse: 6,
    taxaFruicaoMensalPct: 1.0,
    encargosPosse: 3_000,
  });
  assert.equal(semEntrega.resumoBrl.taxaFruicao, 0);
  assert.equal(semEntrega.resumoBrl.encargosPosseDeduzidos, 0);

  assert.equal(comEntrega.retencao.fruicaoLimitadaAoTeto, true);
  assert.equal(comEntrega.resumoBrl.taxaFruicao, 12_000);
  assert.equal(comEntrega.resumoBrl.encargosPosseDeduzidos, 3_000);
  assert.equal(comEntrega.resumoBrl.valorDevolucao, 60_000);
});

test('Trava de nao negatividade zera devolucao e isola apenas excedente de fruicao (art. 67-A par. 4o)', () => {
  const res = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_patrimonio_afetacao',
    valorContrato: 800_000,
    valorTotalPago: 30_000,
    percentualRetencaoContratual: 50,
    houveEntregaImovel: true,
    mesesPosse: 10,
  });
  assert.equal(res.resumoBrl.taxaFruicao, 40_000);
  assert.equal(res.resumoBrl.valorDevolucao, 0);
  assert.equal(res.resumoBrl.saldoExcedenteFruicao, 25_000);
  assert.equal(res.resumoBrl.saldoNaoCoberto, 25_000);
});

test('Consolida parcelas individuais com correcao individual por parcela', () => {
  const res = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    percentualRetencaoContratual: 25,
    parcelasPagas: [
      { data: '2024-01-10', valor: 20_000, fatorCorrecao: 1.1 },
      { data: '2024-07-10', valor: 30_000, fatorCorrecao: 1.05 },
    ],
  });
  assert.equal(res.quantidadeParcelas, 2);
  assert.equal(res.resumoBrl.totalPagoNominal, 50_000);
  assert.equal(res.resumoBrl.totalPagoCorrigido, 53_500);
  assert.equal(res.resumoBrl.retencaoPenaConvencional, 13_375);
  assert.equal(res.resumoBrl.valorDevolucao, 40_125);
});

for (const [label, fn] of [
  ['modalidade invalida', () => calcularDistratoLei13786({ modalidade: 'outra', valorTotalPago: 1000 })],
  ['sem valor pago e sem parcelas', () => calcularDistratoLei13786({ modalidade: 'iniciativa_comprador_comum' })],
  ['parcelasPagas vazia', () => calcularDistratoLei13786({ parcelasPagas: [] })],
  ['parcela com valor zero', () => calcularDistratoLei13786({ parcelasPagas: [{ data: '2025-01-10', valor: 0 }] })],
  ['fruicao sem valorContrato', () => calcularDistratoLei13786({ valorTotalPago: 50_000, houveEntregaImovel: true, mesesPosse: 2, valorContrato: 0 })],
  ['percentualRetencaoContratual > 100', () => calcularDistratoLei13786({ valorTotalPago: 50_000, percentualRetencaoContratual: 120 })],
  ['mesesPosse negativo', () => calcularDistratoLei13786({ valorTotalPago: 50_000, mesesPosse: -1 })],
  ['tolerancia negativa', () => avaliarTolerancia180Dias({ dataPrevistaEntrega: '2025-06-01', dataReferencia: '2025-07-01', diasToleranciaContratual: -10 })],
]) {
  test(`Distrato rejeita ${label}`, () => {
    assert.throws(fn, RangeError);
  });
}
