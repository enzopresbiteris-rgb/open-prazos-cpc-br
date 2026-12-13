import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  addDaysIso,
  avaliarTolerancia180Dias,
  calcularAtualizacaoLei14905,
  calcularDistratoLei13786,
  calcularPrazoProcessual,
  calcularRenunciaMandato,
  calcularTaxaLegalMensal,
  feriadosNacionaisAno,
} from '../src/index.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
}

test('C01: Taxa Legal segue formula multiplicativa da Resolucao CMN 5.171/2024 (Comunicado BCB 42.059)', () => {
  const res = calcularTaxaLegalMensal(0.907122, 0.30);
  assert.equal(res.taxaLegalBrutaPct, 0.605306);
  assert.equal(res.taxaLegalAplicadaPct, 0.605306);
  assert.equal(res.pisoZeroAcionado, false);
});

test('C02: Marco de 2025 (Comunicado BCB 42.900) separa IPCA de correcao (0,56%) do IPCA-15 da Taxa Legal (1,23%)', () => {
  const porComponentes = calcularAtualizacaoLei14905({
    valorOriginal: 100_000,
    dataInicial: '2025-03-01',
    dataFinal: '2025-03-31',
    seriesMensais: {
      '2025-03': { ipcaCorrecaoPct: 0.56, selicPct: 0.985322, ipca15TaxaLegalPct: 1.23 },
    },
  });
  assert.equal(porComponentes.resumoBrl.principalCorrigido, 100_560);
  assert.equal(porComponentes.resumoBrl.jurosPosLei14905, 0);
  assert.equal(porComponentes.resumoBrl.totalAtualizado, 100_560);
  assert.equal(porComponentes.periodo.pisoZeroTaxaLegalAcionadoVezes, 1);

  const porTaxaOficial = calcularAtualizacaoLei14905({
    valorOriginal: 100_000,
    dataInicial: '2025-03-01',
    dataFinal: '2025-03-31',
    seriesMensais: {
      '2025-03': { ipcaCorrecaoPct: 0.56, taxaLegalOficialPct: 0 },
    },
  });
  assert.equal(porTaxaOficial.resumoBrl.principalCorrigido, 100_560);
  assert.equal(porTaxaOficial.resumoBrl.jurosPosLei14905, 0);
  assert.equal(porTaxaOficial.resumoBrl.totalAtualizado, 100_560);
  assert.equal(porTaxaOficial.memoriaMensal[0].origemTaxaLegal, 'oficial_bcb');
});

test('C03: expedientesReduzidos (CPC art. 224 par. 1o) prorroga comeco e vencimento sem suspender dia intermediario', () => {
  // Quarta-feira de Cinzas 2026-02-18 com expediente reduzido (TJSP)
  const doisDias = calcularPrazoProcessual({
    dataInicio: '2026-02-12',
    dias: 2,
    expedientesReduzidos: ['2026-02-18'],
  });
  assert.equal(doisDias.vencimentoAntesDaProrrogacao, '2026-02-18');
  assert.equal(doisDias.vencimento, '2026-02-19');
  assert.equal(doisDias.prorrogado, true);

  const tresDias = calcularPrazoProcessual({
    dataInicio: '2026-02-12',
    dias: 3,
    expedientesReduzidos: ['2026-02-18'],
  });
  assert.equal(tresDias.vencimento, '2026-02-19');
  assert.equal(tresDias.prorrogado, false);

  // Expediente reduzido no comeco da contagem protrai o inicio
  const inicioReduzido = calcularPrazoProcessual({
    dataInicio: '2026-02-17',
    dias: 2,
    expedientesReduzidos: ['2026-02-18'],
  });
  assert.equal(inicioReduzido.vencimento, '2026-02-20');
  assert.equal(inicioReduzido.memoriaCalculo[1].acao, 'prorrogacao_comeco');
});

test('C04 e M06: rejeita null, strings e numeros em todas as opcoes booleanas', () => {
  for (const invalido of [null, 'false', 'true', 0, 1]) {
    assert.throws(() => calcularPrazoProcessual({ dataInicio: '2026-12-18', dias: 1, considerarRecesso: invalido }), RangeError);
    assert.throws(() => calcularPrazoProcessual({ dataInicio: '2026-02-13', dias: 1, considerarDatasMoveis: invalido }), RangeError);
    assert.throws(() => calcularPrazoProcessual({ dataInicio: '2026-03-04', dias: 3, regime: 'dias_corridos', prorrogarVencimento: invalido }), RangeError);
    assert.throws(() => feriadosNacionaisAno(2026, { incluirDatasMoveis: invalido }), RangeError);
    assert.throws(() => calcularAtualizacaoLei14905({
      valorOriginal: 1000,
      dataInicial: '2024-09-01',
      dataFinal: '2024-09-30',
      aplicarMultaArt1336: invalido,
      seriesMensais: { '2024-09': { ipcaPct: 0, selicPct: 0 } },
    }), RangeError);
    assert.throws(() => calcularAtualizacaoLei14905({
      valorOriginal: 1000,
      dataInicial: '2024-09-01',
      dataFinal: '2024-09-30',
      proRataMesParcial: invalido,
      seriesMensais: { '2024-09': { ipcaPct: 0, selicPct: 0 } },
    }), RangeError);
    assert.throws(() => avaliarTolerancia180Dias({
      dataPrevistaEntrega: '2025-06-01',
      dataReferencia: '2025-06-02',
      clausulaToleranciaExpressa: invalido,
    }), RangeError);
    assert.throws(() => calcularDistratoLei13786({
      valorTotalPago: 1000,
      houveEntregaImovel: invalido,
    }), RangeError);
  }
});

test('A01: regimePreLei14905="selic_tema_1368" aplica SELIC simples sem cumulacao de correcao monetaria', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-07-01',
    dataFinal: '2024-07-31',
    regimePreLei14905: 'selic_tema_1368',
    seriesMensais: { '2024-07': { selicPct: 0.91 } },
  });
  assert.equal(res.corteLegal.regimePreLei14905, 'selic_tema_1368');
  assert.equal(res.resumoBrl.correcaoMonetaria, 0);
  assert.equal(res.resumoBrl.principalCorrigido, 10_000);
  assert.equal(res.resumoBrl.jurosPreLei14905, 91);
  assert.equal(res.resumoBrl.totalAtualizado, 10_091);
});

test('A02: convencaoDias="bcb_exclusivo_inicio" reproduz exemplo oficial da Calculadora do Cidadao do BCB (R$ 1.000,20)', () => {
  const res = calcularAtualizacaoLei14905({
    valorOriginal: 1_000,
    dataInicial: '2024-08-30',
    dataFinal: '2024-08-31',
    convencaoDias: 'bcb_exclusivo_inicio',
    seriesMensais: {
      '2024-08': { ipcaCorrecaoPct: 0, taxaLegalOficialPct: 0.605306 },
    },
  });
  assert.equal(res.periodo.diasPosLei14905, 1);
  assert.equal(res.resumoBrl.jurosPosLei14905, 0.2);
  assert.equal(res.resumoBrl.totalAtualizado, 1_000.2);
});

test('A03: proRataMesParcial=false nao cobra duas competencias cheias (200%) no split de agosto/2024', () => {
  const mesCheio = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-08-01',
    dataFinal: '2024-08-31',
    proRataMesParcial: false,
    seriesMensais: {
      '2024-08': { indicePrePct: 0, ipcaPct: 0, selicPct: 1 },
    },
  });
  assert.equal(mesCheio.resumoBrl.jurosTotal, 100);

  const doisDias = calcularAtualizacaoLei14905({
    valorOriginal: 10_000,
    dataInicial: '2024-08-29',
    dataFinal: '2024-08-30',
    proRataMesParcial: false,
    seriesMensais: {
      '2024-08': { indicePrePct: 0, ipcaPct: 0, selicPct: 1 },
    },
  });
  assert.equal(doisDias.resumoBrl.jurosTotal, 100);
});

test('A04: calcularRenunciaMandato calcula prazos da notificacao (EAOAB art. 5o par. 3o), juntada, substituicao e art. 112 par. 2o', () => {
  const res = calcularRenunciaMandato({
    dataNotificacaoCliente: '2026-05-04',
    dataJuntadaNosAutos: '2026-05-06',
  });
  assert.equal(res.vencimentoNotificacaoCorridosProrrogado, '2026-05-14');
  assert.equal(res.vencimentoNotificacaoDiasUteis, '2026-05-18');
  assert.equal(res.vencimentoCorridosProrrogado, '2026-05-18');
  assert.equal(res.vencimentoDefensivoDiasUteis, '2026-05-20');

  const substituido = calcularRenunciaMandato({
    dataNotificacaoCliente: '2026-05-04',
    dataJuntadaNosAutos: '2026-05-06',
    dataSubstituicaoPatrono: '2026-05-11',
  });
  assert.equal(substituido.dataEfetivaCessacao, '2026-05-11');
  assert.equal(substituido.motivoCessacao, 'substituicao_anterior_por_novo_patrono');

  const outroPatrono = calcularRenunciaMandato({
    dataJuntadaNosAutos: '2026-05-06',
    outroPatronoPermanece: true,
  });
  assert.equal(outroPatrono.dispensadaContinuacaoArt112Par2, true);
  assert.equal(outroPatrono.motivoCessacao, 'dispensa_art_112_par_2_outro_patrono_remanescente');
});

test('A05: avaliarTolerancia180Dias exige confirmacao de clausula expressa e retorna cenarios separados quando omitida', () => {
  const omitida = avaliarTolerancia180Dias({
    dataPrevistaEntrega: '2025-06-01',
    dataReferencia: '2025-06-02',
  });
  assert.equal(omitida.statusTolerancia, 'indeterminada_confirmar_clausula_expressa');
  assert.equal(omitida.atrasoCaracterizado, null);
  assert.equal(omitida.cenarios.comClausulaExpressa.atrasoCaracterizado, false);
  assert.equal(omitida.cenarios.semClausulaExpressa.atrasoCaracterizado, true);

  const semClausula = avaliarTolerancia180Dias({
    dataPrevistaEntrega: '2025-06-01',
    dataReferencia: '2025-06-02',
    clausulaToleranciaExpressa: false,
  });
  assert.equal(semClausula.diasToleranciaEfetivos, 0);
  assert.equal(semClausula.atrasoCaracterizado, true);
  assert.equal(semClausula.diasAtrasoAlemTolerancia, 1);
});

test('A06: distrato nao presume retencao de 25% ou 50% quando percentualRetencaoContratual e omitido', () => {
  const comumSemClausula = calcularDistratoLei13786({ valorTotalPago: 1_000 });
  assert.equal(comumSemClausula.retencao.percentualAplicadoPct, 0);
  assert.equal(comumSemClausula.retencao.origemPercentualRetencao, 'ausente_sem_clausula_contratual');
  assert.equal(comumSemClausula.resumoBrl.valorDevolucao, 1_000);
  assert.ok(comumSemClausula.retencao.alertaRetencao);

  const afetacaoHipotese = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_patrimonio_afetacao',
    valorTotalPago: 1_000,
    aplicarTetoComoHipotese: true,
  });
  assert.equal(afetacaoHipotese.retencao.percentualAplicadoPct, 50);
  assert.equal(afetacaoHipotese.resumoBrl.valorDevolucao, 500);
});

test('A07: art. 67-A par. 4o limita deducoes ordinarias aos valores pagos sem criar saldo devedor de encargos', () => {
  const res = calcularDistratoLei13786({
    valorTotalPago: 100,
    percentualRetencaoContratual: 0,
    houveEntregaImovel: true,
    encargosPosse: 200,
  });
  assert.equal(res.resumoBrl.deducoesOrdinariasLimitadas, 100);
  assert.equal(res.resumoBrl.deducoesOrdinariasExcedentesDescartadas, 100);
  assert.equal(res.resumoBrl.totalDeducoes, 100);
  assert.equal(res.resumoBrl.valorDevolucao, 0);
  assert.equal(res.resumoBrl.saldoExcedenteFruicao, 0);
  assert.equal(res.resumoBrl.saldoNaoCoberto, 0);
});

test('A08: fruicao aceita fracao diaria, datas de posse e valorContratoAtualizado (art. 67-A par. 2o III)', () => {
  const fracionario = calcularDistratoLei13786({
    valorTotalPago: 10_000,
    valorContrato: 100_000,
    houveEntregaImovel: true,
    mesesPosse: 0.5,
  });
  assert.equal(fracionario.resumoBrl.taxaFruicao, 250);

  const porDatas = calcularDistratoLei13786({
    valorTotalPago: 10_000,
    valorContrato: 100_000,
    valorContratoAtualizado: 120_000,
    houveEntregaImovel: true,
    dataDisponibilizacaoPosse: '2025-01-01',
    dataDevolucaoPosse: '2025-01-16',
  });
  assert.equal(porDatas.fruicaoDetalhe.diasPosse, 15);
  assert.equal(porDatas.fruicaoDetalhe.baseOrigem, 'valor_contrato_atualizado');
  assert.equal(porDatas.resumoBrl.taxaFruicao, 300);
});

test('A09: revenda antecipada antecipa prazo de restituicao para 30 dias (art. 67-A pars. 7o e 8o)', () => {
  const res = calcularDistratoLei13786({
    modalidade: 'iniciativa_comprador_comum',
    valorTotalPago: 50_000,
    percentualRetencaoContratual: 20,
    dataDesfazimento: '2025-06-01',
    dataRevenda: '2025-06-15',
  });
  assert.equal(res.prazoRestituicao.antecipadoPorRevenda, true);
  assert.equal(res.prazoRestituicao.dias, 30);
  assert.equal(res.prazoRestituicao.dataLimiteRestituicao, '2025-07-15');
});

test('A10: culpa_incorporadora_atraso rejeita atraso nao caracterizado e calcula multa contratual de resolucao', () => {
  assert.throws(() => calcularDistratoLei13786({
    modalidade: 'culpa_incorporadora_atraso',
    valorTotalPago: 1_000,
    dataPrevistaEntrega: '2025-06-01',
    dataReferenciaEntrega: '2025-06-02',
    diasToleranciaContratual: 180,
    clausulaToleranciaExpressa: true,
  }), RangeError);

  const comMulta = calcularDistratoLei13786({
    modalidade: 'culpa_incorporadora_atraso',
    valorContrato: 400_000,
    valorTotalPago: 100_000,
    dataPrevistaEntrega: '2025-01-01',
    dataReferenciaEntrega: '2025-09-01',
    clausulaToleranciaExpressa: true,
    multaContratualResolucaoPct: 10,
  });
  assert.equal(comMulta.resumoBrl.valorDevolucao, 100_000);
  assert.equal(comMulta.resumoBrl.multaResolucaoIncorporadora, 10_000);
  assert.equal(comMulta.resumoBrl.totalDevidoAoCompradorNaResolucao, 110_000);
  assert.match(comMulta.analiseAtraso.avisoNaoCumulacaoArt43APar3, /nao se cumula/);
});

test('M01, M02 e M03: aritmetica racional exata em empates de metade e limites monetarios estritos', () => {
  const empate = calcularTaxaLegalMensal(0.5000005, 0);
  assert.equal(empate.taxaLegalBrutaPct, 0.500001);

  const metade = calcularAtualizacaoLei14905({
    valorOriginal: 103,
    dataInicial: '2024-09-01',
    dataFinal: '2024-09-30',
    seriesMensais: { '2024-09': { ipcaPct: 0.5, selicPct: 0.5 } },
  });
  assert.equal(metade.resumoBrl.principalCorrigido, 103.52);

  const distratoMetade = calcularDistratoLei13786({
    parcelasPagas: [{ data: '2025-01-01', valor: 103, fatorCorrecao: 1.005 }],
  });
  assert.equal(distratoMetade.resumoBrl.totalPagoCorrigido, 103.52);

  assert.throws(() => calcularAtualizacaoLei14905({
    valorOriginal: 1e307,
    dataInicial: '2024-09-01',
    dataFinal: '2024-09-30',
    seriesMensais: { '2024-09': { ipcaPct: 0, selicPct: 0 } },
  }), RangeError);
  assert.throws(() => calcularAtualizacaoLei14905({
    valorOriginal: 0.001,
    dataInicial: '2024-09-01',
    dataFinal: '2024-09-30',
    seriesMensais: { '2024-09': { ipcaPct: 0, selicPct: 0 } },
  }), RangeError);
  assert.throws(() => calcularDistratoLei13786({ valorTotalPago: 0.001 }), RangeError);
});

test('M04 e M05: CLI valida inteiros estritos, flags permitidas, duplicidades e combinacao com --input', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prazos-cli-strict-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const inp = join(dir, 'prazo.json');
  writeFileSync(inp, JSON.stringify({ dataInicio: '2026-05-04', dias: 5 }), 'utf8');

  assert.equal(runCli(['prazo', '--inicio', '2026-05-04', '--dias', '2.9']).status, 2);
  assert.equal(runCli(['prazo', '--inicio', '2026-05-04', '--dias', '1e1']).status, 2);
  assert.equal(runCli(['prazo', '--inicio', '2026-05-04', '--dias', '5', '--feriados', '2026-05-06']).status, 2);
  assert.equal(runCli(['prazo', '--inicio', '2026-05-04', '--dias', '2', '--dias', '1']).status, 2);
  assert.equal(runCli(['prazo', '--input', inp, '--dias', '10']).status, 2);
});

test('M08, M09 e B01: limite do ano 9999 sob demanda, validacao de campos isolados e limite inclusivo de 366 dias', () => {
  // Em 9999 a Pascoa cai em 28/03 e o Carnaval em 08/02 e 09/02, levando 5 dias uteis apos 01/02 para 10/02
  const ano9999 = calcularPrazoProcessual({ dataInicio: '9999-02-01', dias: 5 });
  assert.equal(ano9999.vencimento, '9999-02-10');
  assert.throws(() => addDaysIso('9999-12-31', 1), RangeError);

  // M09: data invalida ou tolerancia negativa nunca passam despercebidas quando falta a outra data
  assert.throws(() => calcularDistratoLei13786({
    valorTotalPago: 1_000,
    dataPrevistaEntrega: '2026-02-30',
  }), RangeError);
  assert.throws(() => calcularDistratoLei13786({
    valorTotalPago: 1_000,
    dataPrevistaEntrega: '2026-02-10',
  }), RangeError);
  assert.throws(() => calcularDistratoLei13786({
    valorTotalPago: 1_000,
    diasToleranciaContratual: -5,
  }), RangeError);

  // B01: 2024-01-01 a 2025-01-01 (ano bissexto) tem 367 dias inclusivos (> 366)
  assert.throws(() => calcularPrazoProcessual({
    dataInicio: '2026-05-04',
    dias: 5,
    suspensoesLocais: [{ inicio: '2024-01-01', fim: '2025-01-01' }],
  }), RangeError);
});
