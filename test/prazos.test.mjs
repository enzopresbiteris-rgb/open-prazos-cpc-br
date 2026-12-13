import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDaysIso,
  calcularPrazoProcessual,
  calcularRenunciaMandato,
  diffDaysIso,
  feriadosNacionaisAno,
  parseIsoDate,
  pascoaGregoriana,
} from '../src/prazos.mjs';

for (const [ano, pascoa, segCarn, terCarn, paixao, corpus] of [
  [2025, '2025-04-20', '2025-03-03', '2025-03-04', '2025-04-18', '2025-06-19'],
  [2026, '2026-04-05', '2026-02-16', '2026-02-17', '2026-04-03', '2026-06-04'],
  [2027, '2027-03-28', '2027-02-08', '2027-02-09', '2027-03-26', '2027-05-27'],
]) {
  test(`Pascoa gregoriana exata em ${ano} (${pascoa})`, () => {
    assert.equal(pascoaGregoriana(ano), pascoa);
  });

  test(`Datas moveis de ${ano} coincidem com o calendario oficial`, () => {
    const feriados = feriadosNacionaisAno(ano, { incluirDatasMoveis: true });
    const datas = new Set(feriados.map((f) => f.data));
    assert.ok(datas.has(segCarn));
    assert.ok(datas.has(terCarn));
    assert.ok(datas.has(paixao));
    assert.ok(datas.has(corpus));
    assert.ok(datas.has(`${ano}-11-20`));
  });
}

test('Feriado nacional de 20 de novembro entra em vigor apenas a partir de 2024', () => {
  const f2023 = new Set(feriadosNacionaisAno(2023).map((f) => f.data));
  const f2024 = new Set(feriadosNacionaisAno(2024).map((f) => f.data));
  assert.equal(f2023.has('2023-11-20'), false);
  assert.equal(f2024.has('2024-11-20'), true);
});

test('feriadosNacionaisAno omite datas moveis quando incluirDatasMoveis=false', () => {
  const fixos = feriadosNacionaisAno(2026, { incluirDatasMoveis: false });
  assert.equal(fixos.length, 9);
  assert.ok(fixos.every((f) => f.tipo === 'feriado_nacional_fixo'));
});

test('addDaysIso e diffDaysIso atravessam ano bissexto e ano comum', () => {
  assert.equal(addDaysIso('2024-02-28', 1), '2024-02-29');
  assert.equal(addDaysIso('2024-02-28', 2), '2024-03-01');
  assert.equal(addDaysIso('2026-02-28', 1), '2026-03-01');
  assert.equal(diffDaysIso('2026-01-01', '2026-12-31'), 364);
  assert.equal(diffDaysIso('2024-01-01', '2024-12-31'), 365);
});

test('parseIsoDate aceita 29 de fevereiro em ano divisivel por 400 e rejeita secular comum', () => {
  assert.equal(parseIsoDate('2000-02-29').getUTCDate(), 29);
  assert.throws(() => parseIsoDate('1900-02-29'), RangeError);
  assert.throws(() => parseIsoDate('2026-02-29'), RangeError);
  assert.throws(() => parseIsoDate('2026-04-31'), RangeError);
  assert.throws(() => parseIsoDate('1582-10-15'), RangeError);
  assert.throws(() => parseIsoDate('2026/05/01'), RangeError);
});

test('CPC exclui data do comeco e inclui vencimento em semana comum', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, regime: 'cpc_dias_uteis' });
  assert.equal(res.vencimento, '2026-05-11');
  assert.equal(res.memoriaCalculo[0].acao, 'excluido_inicio');
  assert.equal(res.memoriaCalculo.at(-1).acumulado, 5);
});

test('CPC suspende integralmente de 20/12 a 20/01 inclusive (art. 220 CPC)', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-12-18', dias: 2, regime: 'cpc_dias_uteis' });
  assert.equal(res.vencimento, '2027-01-22');
  const recessoDias = res.memoriaCalculo.filter((d) => d.motivos.includes('recesso_forense_art_220_cpc'));
  assert.equal(recessoDias.length, 32);
  assert.equal(recessoDias[0].data, '2026-12-20');
  assert.equal(recessoDias.at(-1).data, '2027-01-20');
});

test('CPC pula Corpus Christi 2026 quando datas moveis estao ativas', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-06-03', dias: 1, regime: 'cpc_dias_uteis' });
  assert.equal(res.vencimento, '2026-06-05');
});

test('CPC conta Corpus Christi quando considerarDatasMoveis=false', () => {
  const res = calcularPrazoProcessual({
    dataInicio: '2026-06-03',
    dias: 1,
    regime: 'cpc_dias_uteis',
    considerarDatasMoveis: false,
  });
  assert.equal(res.vencimento, '2026-06-04');
});

test('CPC deduplica feriadosLocais e registra motivo na memoria', () => {
  const res = calcularPrazoProcessual({
    dataInicio: '2026-01-22',
    dias: 2,
    regime: 'cpc_dias_uteis',
    feriadosLocais: ['2026-01-26', '2026-01-26'],
  });
  assert.deepEqual(res.parametros.feriadosLocais, ['2026-01-26']);
  assert.equal(res.vencimento, '2026-01-27');
  const linha = res.memoriaCalculo.find((d) => d.data === '2026-01-26');
  assert.ok(linha.motivos.includes('feriado_local_informado'));
});

test('CPC aplica suspensoesLocais por intervalo com motivo customizado', () => {
  const res = calcularPrazoProcessual({
    dataInicio: '2026-03-09',
    dias: 3,
    regime: 'cpc_dias_uteis',
    suspensoesLocais: [{ inicio: '2026-03-10', fim: '2026-03-12', motivo: 'indisponibilidade_pje' }],
  });
  assert.equal(res.parametros.totalDiasSuspensaoLocal, 3);
  assert.equal(res.vencimento, '2026-03-17');
  const susp = res.memoriaCalculo.find((d) => d.data === '2026-03-11');
  assert.ok(susp.motivos.includes('suspensao_local: indisponibilidade_pje'));
});

test('CLT art. 775 conta dias uteis e aplica recesso trabalhista art. 775-A CLT', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-12-18', dias: 8, regime: 'clt_dias_uteis' });
  assert.equal(res.regime, 'clt_dias_uteis');
  assert.match(res.fundamento, /CLT, arts\. 775 e 775-A/);
  assert.ok(res.memoriaCalculo.some((d) => d.motivos.includes('recesso_forense_art_775a_clt')));
  assert.equal(res.vencimento, '2027-02-01');
});

test('Juizados Especiais (art. 12-A Lei 9.099/1995) conta em dias uteis sem citar Enunciado 165 cancelado', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-06-03', dias: 10, regime: 'fonaje_juizados' });
  assert.equal(res.regime, 'fonaje_juizados');
  assert.match(res.fundamento, /Lei 9\.099\/1995, art\. 12-A/);
  assert.doesNotMatch(res.fundamento, /Enunciado 165/);
  assert.equal(res.vencimento, '2026-06-18');
});

test('FONAJE permite desligar recesso forense explicitamente quando regulamento local divergir', () => {
  const comRecesso = calcularPrazoProcessual({ dataInicio: '2026-12-18', dias: 3, regime: 'fonaje_juizados', considerarRecesso: true });
  const semRecesso = calcularPrazoProcessual({ dataInicio: '2026-12-18', dias: 3, regime: 'fonaje_juizados', considerarRecesso: false });
  assert.equal(comRecesso.vencimento, '2027-01-25');
  assert.equal(semRecesso.vencimento, '2026-12-23');
});

test('dias_corridos conta fim de semana e prorroga vencimento em sabado para segunda util', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-03-04', dias: 3, regime: 'dias_corridos' });
  assert.equal(res.vencimentoAntesDaProrrogacao, '2026-03-07');
  assert.equal(res.vencimento, '2026-03-09');
  assert.equal(res.prorrogado, true);
});

test('dias_corridos prorroga sobre feriado local na segunda ate terca util', () => {
  const res = calcularPrazoProcessual({
    dataInicio: '2026-03-04',
    dias: 3,
    regime: 'dias_corridos',
    feriadosLocais: ['2026-03-09'],
  });
  assert.equal(res.vencimento, '2026-03-10');
  assert.equal(res.prorrogado, true);
});

test('dias_corridos respeita prorrogarVencimento=false em prazos materiais/decadenciais', () => {
  const res = calcularPrazoProcessual({
    dataInicio: '2026-03-04',
    dias: 3,
    regime: 'dias_corridos',
    prorrogarVencimento: false,
  });
  assert.equal(res.vencimento, '2026-03-07');
  assert.equal(res.prorrogado, false);
});

test('dias_corridos ignora recesso forense por padrao mas prorroga feriado nacional 25/12', () => {
  const res = calcularPrazoProcessual({ dataInicio: '2026-12-20', dias: 5, regime: 'dias_corridos' });
  assert.equal(res.vencimentoAntesDaProrrogacao, '2026-12-25');
  assert.equal(res.vencimento, '2026-12-28');
  assert.equal(res.prorrogado, true);
});

test('Renuncia de mandato art. 112 CPC parte defensivamente da juntada nos autos', () => {
  const res = calcularRenunciaMandato({
    dataNotificacaoCliente: '2026-05-04',
    dataJuntadaNosAutos: '2026-05-06',
  });
  assert.equal(res.marcoDefensivoAdotado, 'juntada_nos_autos');
  assert.equal(res.diasEntreNotificacaoEJuntada, 2);
  assert.equal(res.vencimentoCorridosProrrogado, '2026-05-18');
  assert.equal(res.vencimentoDefensivoDiasUteis, '2026-05-20');
  assert.equal(res.termoFinalMaisProtetivo, '2026-05-20');
});

test('Renuncia de mandato durante recesso forense mostra termo mais protetivo apos 20/01', () => {
  const res = calcularRenunciaMandato({ dataJuntadaNosAutos: '2026-12-18' });
  assert.equal(res.vencimentoCorridosProrrogado, '2026-12-28');
  assert.equal(res.vencimentoDefensivoDiasUteis, '2027-02-03');
  assert.equal(res.termoFinalMaisProtetivo, '2027-02-03');
});

test('Renuncia de mandato sem dataNotificacaoCliente funciona normalmente', () => {
  const res = calcularRenunciaMandato({ dataJuntadaNosAutos: '2026-08-03' });
  assert.equal(res.dataNotificacaoCliente, null);
  assert.equal(res.diasEntreNotificacaoEJuntada, null);
  assert.equal(res.vencimentoCorridosProrrogado, '2026-08-13');
  assert.equal(res.vencimentoDefensivoDiasUteis, '2026-08-17');
});

test('Renuncia rejeita dataNotificacaoCliente posterior a dataJuntadaNosAutos', () => {
  assert.throws(
    () => calcularRenunciaMandato({ dataJuntadaNosAutos: '2026-05-04', dataNotificacaoCliente: '2026-05-06' }),
    RangeError,
  );
});

for (const [label, fn] of [
  ['regime invalido', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, regime: 'penal' })],
  ['dias zero', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 0 })],
  ['dias negativo', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: -5 })],
  ['dias acima do teto', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 3661 })],
  ['dias fracionario', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 2.5 })],
  ['feriado local invalido', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, feriadosLocais: ['2026-02-30'] })],
  ['suspensao invertida', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, suspensoesLocais: [{ inicio: '2026-05-10', fim: '2026-05-08' }] })],
  ['suspensao longa demais', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, suspensoesLocais: [{ inicio: '2026-01-01', fim: '2027-06-01' }] })],
  ['pascoa ano fora do gregoriano', () => pascoaGregoriana(1500)],
  ['addDaysIso delta nao inteiro', () => addDaysIso('2026-05-04', 1.5)],
  ['feriadosLocais nao array', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, feriadosLocais: '2026-05-05' })],
  ['suspensoesLocais nao array', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, suspensoesLocais: '2026-05-05' })],
  ['suspensoesLocais item invalido', () => calcularPrazoProcessual({ dataInicio: '2026-05-04', dias: 5, suspensoesLocais: [null] })],
  ['dataInicio numerica', () => calcularPrazoProcessual({ dataInicio: 20260504, dias: 5 })],
]) {
  test(`Validacao rejeita ${label}`, () => {
    assert.throws(fn, RangeError);
  });
}
