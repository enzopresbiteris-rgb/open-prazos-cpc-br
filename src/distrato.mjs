import { addDaysIso, diffDaysIso, formatIsoDate, parseIsoDate } from './prazos.mjs';
import {
  centavosParaBrl,
  rat,
  ratDiv,
  ratMul,
  round6Rat,
  roundHalfUpSafeNumber,
  toRat,
  validarBooleanoEstrito,
  validarValorMonetarioCentavos,
} from './rational.mjs';

export const MODALIDADES_DISTRATO = Object.freeze([
  'iniciativa_comprador_comum',
  'iniciativa_comprador_patrimonio_afetacao',
  'culpa_incorporadora_atraso',
]);

export const BASES_MULTA_RESOLUCAO = Object.freeze([
  'valor_pago_corrigido',
  'valor_contrato',
]);

export const TETO_RETENCAO_COMUM_PCT = 25;
export const TETO_RETENCAO_AFETACAO_PCT = 50;
export const PRAZO_TOLERANCIA_MAXIMO_DIAS = 180;
export const TAXA_FRUICAO_TETO_MENSAL_PCT = 0.5;
export const INDENIZACAO_ATRASO_MENSAL_PCT = 1.0;

const RAT_ZERO = rat(0n, 1n);
const RAT_CEM = rat(100n, 1n);
const RAT_TRINTA = rat(30n, 1n);

function validarPercentual(valor, campo, maximo = 100) {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > maximo) {
    throw new RangeError(`${campo} deve ser um numero finito entre 0 e ${maximo}.`);
  }
  return valor === 0 ? 0 : valor;
}

function validarClausulaToleranciaOpcional(valor) {
  if (valor === undefined) return null;
  if (typeof valor !== 'boolean') {
    throw new RangeError('clausulaToleranciaExpressa deve ser um booleano estrito (true ou false) quando informado.');
  }
  return valor;
}

function validarDiasTolerancia(diasToleranciaContratual) {
  if (!Number.isInteger(diasToleranciaContratual) || diasToleranciaContratual < 0 || diasToleranciaContratual > 730) {
    throw new RangeError('diasToleranciaContratual deve ser um inteiro entre 0 e 730.');
  }
  return diasToleranciaContratual;
}

export function avaliarTolerancia180Dias({
  dataPrevistaEntrega,
  dataReferencia,
  diasToleranciaContratual = PRAZO_TOLERANCIA_MAXIMO_DIAS,
  clausulaToleranciaExpressa,
} = {}) {
  const previstaIso = formatIsoDate(parseIsoDate(dataPrevistaEntrega, 'dataPrevistaEntrega'));
  const referenciaIso = formatIsoDate(parseIsoDate(dataReferencia, 'dataReferencia'));
  validarDiasTolerancia(diasToleranciaContratual);
  const clausula = validarClausulaToleranciaOpcional(clausulaToleranciaExpressa);

  const diasAtrasoBruto = Math.max(0, diffDaysIso(previstaIso, referenciaIso));
  const limitadaSeExpressa = diasToleranciaContratual > PRAZO_TOLERANCIA_MAXIMO_DIAS;
  const efetivosSeExpressa = Math.min(diasToleranciaContratual, PRAZO_TOLERANCIA_MAXIMO_DIAS);
  const limiteSeExpressa = addDaysIso(previstaIso, efetivosSeExpressa);
  const atrasoAlemSeExpressa = Math.max(0, diffDaysIso(limiteSeExpressa, referenciaIso));

  const cenarioComClausula = {
    diasToleranciaEfetivos: efetivosSeExpressa,
    toleranciaLimitadaA180Dias: limitadaSeExpressa,
    dataLimiteTolerancia: limiteSeExpressa,
    diasAtrasoAlemTolerancia: atrasoAlemSeExpressa,
    atrasoCaracterizado: atrasoAlemSeExpressa > 0,
  };
  const cenarioSemClausula = {
    diasToleranciaEfetivos: 0,
    toleranciaLimitadaA180Dias: false,
    dataLimiteTolerancia: previstaIso,
    diasAtrasoAlemTolerancia: diasAtrasoBruto,
    atrasoCaracterizado: diasAtrasoBruto > 0,
  };

  let statusTolerancia;
  let diasToleranciaEfetivos;
  let toleranciaLimitadaA180Dias;
  let dataLimiteTolerancia;
  let diasAtrasoAlemTolerancia;
  let atrasoCaracterizado;
  let alertaClausulaTolerancia = null;

  if (clausula === true) {
    statusTolerancia = 'clausula_expressa_confirmada';
    diasToleranciaEfetivos = cenarioComClausula.diasToleranciaEfetivos;
    toleranciaLimitadaA180Dias = cenarioComClausula.toleranciaLimitadaA180Dias;
    dataLimiteTolerancia = cenarioComClausula.dataLimiteTolerancia;
    diasAtrasoAlemTolerancia = cenarioComClausula.diasAtrasoAlemTolerancia;
    atrasoCaracterizado = cenarioComClausula.atrasoCaracterizado;
  } else if (clausula === false) {
    statusTolerancia = 'sem_clausula_expressa';
    diasToleranciaEfetivos = 0;
    toleranciaLimitadaA180Dias = false;
    dataLimiteTolerancia = previstaIso;
    diasAtrasoAlemTolerancia = diasAtrasoBruto;
    atrasoCaracterizado = diasAtrasoBruto > 0;
  } else {
    statusTolerancia = 'indeterminada_confirmar_clausula_expressa';
    alertaClausulaTolerancia = 'O art. 43-A da Lei 4.591/1964 exige pactuacao expressa, clara e destacada da clausula de tolerancia de ate 180 dias. Informe clausulaToleranciaExpressa=true ou false para definicao unica; enquanto omitida, os dois cenarios constam em cenarios.';
    if (cenarioComClausula.atrasoCaracterizado === cenarioSemClausula.atrasoCaracterizado) {
      atrasoCaracterizado = cenarioComClausula.atrasoCaracterizado;
    } else {
      atrasoCaracterizado = null;
    }
    diasToleranciaEfetivos = null;
    toleranciaLimitadaA180Dias = limitadaSeExpressa;
    dataLimiteTolerancia = null;
    diasAtrasoAlemTolerancia = cenarioComClausula.atrasoCaracterizado ? atrasoAlemSeExpressa : null;
  }

  return {
    fundamento: 'Lei 4.591/1964, art. 43-A (incluido pela Lei 13.786/2018)',
    dataPrevistaEntrega: previstaIso,
    dataReferencia: referenciaIso,
    clausulaToleranciaExpressa: clausula,
    statusTolerancia,
    diasToleranciaContratual,
    diasToleranciaEfetivos,
    toleranciaLimitadaA180Dias,
    dataLimiteTolerancia,
    diasAtrasoBruto,
    diasAtrasoAlemTolerancia,
    atrasoCaracterizado,
    alertaClausulaTolerancia,
    cenarios: {
      comClausulaExpressa: cenarioComClausula,
      semClausulaExpressa: cenarioSemClausula,
    },
  };
}

function consolidarParcelas(parcelasPagas, valorTotalPago) {
  if (parcelasPagas !== undefined && parcelasPagas !== null) {
    if (!Array.isArray(parcelasPagas) || parcelasPagas.length === 0) {
      throw new RangeError('parcelasPagas deve ser uma lista nao vazia.');
    }
    let totalNominalCentavos = 0;
    let totalCorrigidoCentavos = 0;
    const detalhamento = parcelasPagas.map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new RangeError(`parcelasPagas[${idx}] deve ser um objeto.`);
      }
      const data = formatIsoDate(parseIsoDate(item.data, `parcelasPagas[${idx}].data`));
      const nominalCentavos = validarValorMonetarioCentavos(
        item.valor,
        `parcelasPagas[${idx}].valor`,
        { permitirZero: false },
      );
      const fator = item.fatorCorrecao !== undefined ? item.fatorCorrecao : 1;
      if (typeof fator !== 'number' || !Number.isFinite(fator) || fator <= 0 || fator > 100) {
        throw new RangeError(`parcelasPagas[${idx}].fatorCorrecao deve ser finito e positivo.`);
      }
      const fatorRat = toRat(fator, `parcelasPagas[${idx}].fatorCorrecao`);
      const corrigidoCentavos = roundHalfUpSafeNumber(
        ratMul(rat(BigInt(nominalCentavos), 1n), fatorRat),
        `parcelasPagas[${idx}].valorCorrigido`,
      );
      totalNominalCentavos += nominalCentavos;
      totalCorrigidoCentavos += corrigidoCentavos;
      if (!Number.isSafeInteger(totalNominalCentavos) || !Number.isSafeInteger(totalCorrigidoCentavos)) {
        throw new RangeError('Soma de parcelas excede o limite seguro de centavos inteiros.');
      }
      return {
        indice: idx + 1,
        data,
        valorNominal: centavosParaBrl(nominalCentavos),
        fatorCorrecao: fator,
        valorCorrigido: centavosParaBrl(corrigidoCentavos),
      };
    });
    return {
      quantidadeParcelas: detalhamento.length,
      totalNominalCentavos,
      totalCorrigidoCentavos,
      parcelas: detalhamento,
    };
  }

  if (valorTotalPago === undefined || valorTotalPago === null) {
    throw new RangeError('Informe parcelasPagas ou valorTotalPago positivo em BRL.');
  }
  const centavos = validarValorMonetarioCentavos(valorTotalPago, 'valorTotalPago', { permitirZero: false });
  return {
    quantidadeParcelas: 1,
    totalNominalCentavos: centavos,
    totalCorrigidoCentavos: centavos,
    parcelas: [],
  };
}

export function calcularDistratoLei13786({
  modalidade = 'iniciativa_comprador_comum',
  valorContrato = 0,
  valorContratoAtualizado = null,
  parcelasPagas,
  valorTotalPago,
  percentualRetencaoContratual,
  aplicarTetoComoHipotese,
  comissaoCorretagem = 0,
  corretagemDestacadaEmContrato,
  houveEntregaImovel,
  mesesPosse = null,
  diasPosse = null,
  dataDisponibilizacaoPosse = null,
  dataDevolucaoPosse = null,
  taxaFruicaoMensalPct = TAXA_FRUICAO_TETO_MENSAL_PCT,
  encargosPosse = 0,
  dataPrevistaEntrega = null,
  dataReferenciaEntrega = null,
  diasToleranciaContratual = PRAZO_TOLERANCIA_MAXIMO_DIAS,
  clausulaToleranciaExpressa,
  dataDesfazimento = null,
  dataHabiteSe = null,
  dataRevenda = null,
  multaContratualResolucaoPct = 0,
  baseMultaResolucao = 'valor_pago_corrigido',
} = {}) {
  if (!MODALIDADES_DISTRATO.includes(modalidade)) {
    throw new RangeError(`modalidade invalida. Use uma de: ${MODALIDADES_DISTRATO.join(', ')}.`);
  }
  if (!BASES_MULTA_RESOLUCAO.includes(baseMultaResolucao)) {
    throw new RangeError(`baseMultaResolucao invalida. Use uma de: ${BASES_MULTA_RESOLUCAO.join(', ')}.`);
  }

  const valorContratoCentavos = validarValorMonetarioCentavos(valorContrato, 'valorContrato', { permitirZero: true });
  const valorContratoAtualizadoCentavos = valorContratoAtualizado !== null && valorContratoAtualizado !== undefined
    ? validarValorMonetarioCentavos(valorContratoAtualizado, 'valorContratoAtualizado', { permitirZero: false })
    : null;
  const comissaoCentavosInput = validarValorMonetarioCentavos(comissaoCorretagem, 'comissaoCorretagem', { permitirZero: true });
  const encargosCentavosInput = validarValorMonetarioCentavos(encargosPosse, 'encargosPosse', { permitirZero: true });

  const usarTetoHipotese = validarBooleanoEstrito(aplicarTetoComoHipotese, 'aplicarTetoComoHipotese', false);
  const corretagemDestacada = validarBooleanoEstrito(corretagemDestacadaEmContrato, 'corretagemDestacadaEmContrato', true);
  const houveEntrega = validarBooleanoEstrito(houveEntregaImovel, 'houveEntregaImovel', false);
  const taxaFruicaoInformada = validarPercentual(taxaFruicaoMensalPct, 'taxaFruicaoMensalPct', 10);
  const multaResolucaoPct = validarPercentual(multaContratualResolucaoPct, 'multaContratualResolucaoPct', 100);

  // M09: validar sempre os campos temporais e de tolerancia fornecidos
  validarDiasTolerancia(diasToleranciaContratual);
  const clausulaTolValidada = validarClausulaToleranciaOpcional(clausulaToleranciaExpressa);

  const previstaEntregaIso = dataPrevistaEntrega !== null && dataPrevistaEntrega !== undefined
    ? formatIsoDate(parseIsoDate(dataPrevistaEntrega, 'dataPrevistaEntrega'))
    : null;
  const referenciaEntregaIso = dataReferenciaEntrega !== null && dataReferenciaEntrega !== undefined
    ? formatIsoDate(parseIsoDate(dataReferenciaEntrega, 'dataReferenciaEntrega'))
    : null;
  if ((previstaEntregaIso === null) !== (referenciaEntregaIso === null)) {
    throw new RangeError('Informe dataPrevistaEntrega e dataReferenciaEntrega em conjunto para analise de atraso.');
  }

  const desfazimentoIso = dataDesfazimento !== null && dataDesfazimento !== undefined
    ? formatIsoDate(parseIsoDate(dataDesfazimento, 'dataDesfazimento'))
    : null;
  const habiteSeIso = dataHabiteSe !== null && dataHabiteSe !== undefined
    ? formatIsoDate(parseIsoDate(dataHabiteSe, 'dataHabiteSe'))
    : null;
  const revendaIso = dataRevenda !== null && dataRevenda !== undefined
    ? formatIsoDate(parseIsoDate(dataRevenda, 'dataRevenda'))
    : null;

  // A08: duracao de posse diaria proporcional (datas, diasPosse ou mesesPosse fracionario)
  const temMeses = mesesPosse !== null && mesesPosse !== undefined;
  const temDias = diasPosse !== null && diasPosse !== undefined;
  const temDatasPosse = (dataDisponibilizacaoPosse !== null && dataDisponibilizacaoPosse !== undefined)
    || (dataDevolucaoPosse !== null && dataDevolucaoPosse !== undefined);

  if (temMeses) {
    if (typeof mesesPosse !== 'number' || !Number.isFinite(mesesPosse) || mesesPosse < 0 || mesesPosse > 600) {
      throw new RangeError('mesesPosse deve ser um numero finito entre 0 e 600.');
    }
  }
  if (temDias) {
    if (!Number.isInteger(diasPosse) || diasPosse < 0 || diasPosse > 18_000) {
      throw new RangeError('diasPosse deve ser um inteiro entre 0 e 18000.');
    }
  }
  let dispPosseIso = null;
  let devPosseIso = null;
  if (temDatasPosse) {
    if (dataDisponibilizacaoPosse === null || dataDisponibilizacaoPosse === undefined
      || dataDevolucaoPosse === null || dataDevolucaoPosse === undefined) {
      throw new RangeError('Informe dataDisponibilizacaoPosse e dataDevolucaoPosse em conjunto.');
    }
    dispPosseIso = formatIsoDate(parseIsoDate(dataDisponibilizacaoPosse, 'dataDisponibilizacaoPosse'));
    devPosseIso = formatIsoDate(parseIsoDate(dataDevolucaoPosse, 'dataDevolucaoPosse'));
    if (devPosseIso < dispPosseIso) {
      throw new RangeError('dataDevolucaoPosse nao pode ser anterior a dataDisponibilizacaoPosse.');
    }
  }

  const fontesPosseAtivas = [
    temMeses && mesesPosse > 0,
    temDias && diasPosse > 0,
    temDatasPosse,
  ].filter(Boolean).length;
  if (fontesPosseAtivas > 1) {
    throw new RangeError('Informe apenas uma referencia de duracao de posse: datas de posse, diasPosse ou mesesPosse.');
  }

  let diasPosseEfetivos = null;
  let mesesFruicaoRat = RAT_ZERO;
  if (temDatasPosse) {
    diasPosseEfetivos = diffDaysIso(dispPosseIso, devPosseIso);
    mesesFruicaoRat = ratDiv(rat(BigInt(diasPosseEfetivos), 1n), RAT_TRINTA);
  } else if (temDias) {
    diasPosseEfetivos = diasPosse;
    mesesFruicaoRat = ratDiv(rat(BigInt(diasPosse), 1n), RAT_TRINTA);
  } else if (temMeses) {
    mesesFruicaoRat = toRat(mesesPosse, 'mesesPosse');
  }

  const consolidado = consolidarParcelas(parcelasPagas, valorTotalPago);

  let analiseAtraso = null;
  if (previstaEntregaIso !== null && referenciaEntregaIso !== null) {
    const baseAtraso = avaliarTolerancia180Dias({
      dataPrevistaEntrega: previstaEntregaIso,
      dataReferencia: referenciaEntregaIso,
      diasToleranciaContratual,
      ...(clausulaTolValidada !== null ? { clausulaToleranciaExpressa: clausulaTolValidada } : {}),
    });
    const diasExcedentesInden = baseAtraso.diasAtrasoAlemTolerancia ?? 0;
    const mesesAtrasoRat = ratDiv(rat(BigInt(diasExcedentesInden), 1n), RAT_TRINTA);
    const indenizacaoManutencaoCentavos = baseAtraso.diasAtrasoAlemTolerancia !== null
      ? roundHalfUpSafeNumber(
        ratMul(
          ratMul(rat(BigInt(consolidado.totalCorrigidoCentavos), 1n), ratDiv(toRat(INDENIZACAO_ATRASO_MENSAL_PCT), RAT_CEM)),
          mesesAtrasoRat,
        ),
        'indenizacaoManutencaoContrato',
      )
      : null;
    analiseAtraso = {
      ...baseAtraso,
      indenizacaoManutencaoContratoArt43APar2Brl: indenizacaoManutencaoCentavos !== null
        ? centavosParaBrl(indenizacaoManutencaoCentavos)
        : null,
      indenizacaoManutencaoContratoCentavos: indenizacaoManutencaoCentavos,
      avisoNaoCumulacaoArt43APar3: 'A indenizacao de 1% ao mes (art. 43-A, par. 2o) aplica-se apenas na manutencao do contrato e nao se cumula com a multa da resolucao (art. 43-A, par. 3o).',
    };
  }

  const ehCulpaIncorporadora = modalidade === 'culpa_incorporadora_atraso';
  if (ehCulpaIncorporadora && analiseAtraso !== null) {
    if (analiseAtraso.atrasoCaracterizado === false) {
      throw new RangeError('Modalidade culpa_incorporadora_atraso incompativel com os fatos informados: o atraso nao superou o prazo de tolerancia aplicavel (art. 43-A da Lei 4.591/1964).');
    }
    if (analiseAtraso.atrasoCaracterizado === null) {
      throw new RangeError('Modalidade culpa_incorporadora_atraso exige confirmar clausulaToleranciaExpressa (true ou false) quando a referencia esta dentro do periodo de 180 dias (art. 43-A da Lei 4.591/1964).');
    }
  }

  const tetoRetencaoLegalPct = modalidade === 'iniciativa_comprador_patrimonio_afetacao'
    ? TETO_RETENCAO_AFETACAO_PCT
    : (modalidade === 'iniciativa_comprador_comum' ? TETO_RETENCAO_COMUM_PCT : 0);

  let percentualSolicitado;
  let origemPercentualRetencao;
  let alertaRetencao = null;

  if (percentualRetencaoContratual !== undefined && percentualRetencaoContratual !== null) {
    percentualSolicitado = validarPercentual(percentualRetencaoContratual, 'percentualRetencaoContratual', 100);
    if (ehCulpaIncorporadora) {
      origemPercentualRetencao = 'afastado_culpa_incorporadora';
    } else {
      origemPercentualRetencao = percentualSolicitado > tetoRetencaoLegalPct
        ? 'contratual_limitado_ao_teto'
        : 'contratual';
    }
  } else if (ehCulpaIncorporadora) {
    percentualSolicitado = 0;
    origemPercentualRetencao = 'afastado_culpa_incorporadora';
  } else if (usarTetoHipotese) {
    percentualSolicitado = tetoRetencaoLegalPct;
    origemPercentualRetencao = 'hipotese_teto_legal';
  } else {
    percentualSolicitado = 0;
    origemPercentualRetencao = 'ausente_sem_clausula_contratual';
    alertaRetencao = 'Nenhuma pena convencional foi informada em percentualRetencaoContratual. Os tetos de 25% e 50% do art. 67-A sao limites maximos e exigem previsao contratual expressa; para simular o teto maximo como hipotese, informe aplicarTetoComoHipotese=true.';
  }

  const retencaoLimitadaPeloTetoLegal = percentualSolicitado > tetoRetencaoLegalPct;
  const percentualRetencaoAplicado = Math.min(percentualSolicitado, tetoRetencaoLegalPct);

  const corretagemDedutivelCentavos = (!ehCulpaIncorporadora && corretagemDestacada)
    ? comissaoCentavosInput
    : 0;

  // Base da pena convencional (art. 67-A, II): valores pagos deduzida a corretagem quando destacada
  const baseRetencaoCentavos = Math.max(0, consolidado.totalCorrigidoCentavos - corretagemDedutivelCentavos);
  const retencaoPenaConvencionalCentavos = ehCulpaIncorporadora
    ? 0
    : roundHalfUpSafeNumber(
      ratMul(rat(BigInt(baseRetencaoCentavos), 1n), ratDiv(toRat(percentualRetencaoAplicado), RAT_CEM)),
      'retencaoPenaConvencional',
    );

  const fruicaoLimitadaAoTeto = taxaFruicaoInformada > TAXA_FRUICAO_TETO_MENSAL_PCT;
  const taxaFruicaoEfetivaPct = Math.min(taxaFruicaoInformada, TAXA_FRUICAO_TETO_MENSAL_PCT);
  const baseContratoFruicaoCentavos = valorContratoAtualizadoCentavos ?? valorContratoCentavos;
  const baseContratoFruicaoOrigem = valorContratoAtualizadoCentavos !== null
    ? 'valor_contrato_atualizado'
    : 'valor_contrato';

  if (!ehCulpaIncorporadora && houveEntrega && mesesFruicaoRat.n > 0n && baseContratoFruicaoCentavos <= 0) {
    throw new RangeError('valorContrato ou valorContratoAtualizado positivo e obrigatorio para calcular taxa de fruicao.');
  }
  const fruicaoCentavos = (!ehCulpaIncorporadora && houveEntrega && mesesFruicaoRat.n > 0n)
    ? roundHalfUpSafeNumber(
      ratMul(
        ratMul(rat(BigInt(baseContratoFruicaoCentavos), 1n), ratDiv(toRat(taxaFruicaoEfetivaPct), RAT_CEM)),
        mesesFruicaoRat,
      ),
      'taxaFruicao',
    )
    : 0;

  const encargosDedutiveisCentavos = (!ehCulpaIncorporadora && houveEntrega)
    ? encargosCentavosInput
    : 0;

  // A07: art. 67-A, par. 4o limita descontos e retencoes ordinarias aos valores pagos, ressalvada a fruicao
  const deducoesOrdinariasBrutasCentavos = corretagemDedutivelCentavos
    + retencaoPenaConvencionalCentavos
    + encargosDedutiveisCentavos;
  const deducoesOrdinariasLimitadasCentavos = Math.min(
    deducoesOrdinariasBrutasCentavos,
    consolidado.totalCorrigidoCentavos,
  );
  const deducoesOrdinariasExcedentesDescartadasCentavos = deducoesOrdinariasBrutasCentavos
    - deducoesOrdinariasLimitadasCentavos;

  const saldoAposOrdinariasCentavos = consolidado.totalCorrigidoCentavos - deducoesOrdinariasLimitadasCentavos;
  const fruicaoCompensadaCentavos = Math.min(fruicaoCentavos, saldoAposOrdinariasCentavos);
  const valorDevolucaoCentavos = saldoAposOrdinariasCentavos - fruicaoCompensadaCentavos;
  const saldoExcedenteFruicaoCentavos = fruicaoCentavos - fruicaoCompensadaCentavos;
  const totalDeducoesCompensadasCentavos = deducoesOrdinariasLimitadasCentavos + fruicaoCompensadaCentavos;

  // A10: multa contratual de resolucao por culpa da incorporadora (art. 43-A, par. 1o)
  let multaResolucaoCentavos = 0;
  if (ehCulpaIncorporadora && multaResolucaoPct > 0) {
    const baseMultaCentavos = baseMultaResolucao === 'valor_contrato'
      ? (valorContratoAtualizadoCentavos ?? valorContratoCentavos)
      : consolidado.totalCorrigidoCentavos;
    if (baseMultaResolucao === 'valor_contrato' && baseMultaCentavos <= 0) {
      throw new RangeError('valorContrato ou valorContratoAtualizado positivo e obrigatorio quando baseMultaResolucao="valor_contrato".');
    }
    multaResolucaoCentavos = roundHalfUpSafeNumber(
      ratMul(rat(BigInt(baseMultaCentavos), 1n), ratDiv(toRat(multaResolucaoPct), RAT_CEM)),
      'multaResolucaoIncorporadora',
    );
  }
  const totalDevidoNaResolucaoCentavos = valorDevolucaoCentavos + multaResolucaoCentavos;

  // A09: prazo de restituicao com revenda antecipada (art. 67-A, pars. 5o a 8o)
  let prazoRestituicao;
  if (ehCulpaIncorporadora) {
    prazoRestituicao = {
      dias: 60,
      marco: 'dias corridos em parcela unica a contar da resolucao',
      fundamento: 'Lei 4.591/1964, art. 43-A, par. 1o e Sumula 543/STJ',
      antecipadoPorRevenda: false,
      dataDesfazimento: desfazimentoIso,
      dataHabiteSe: habiteSeIso,
      dataRevenda: revendaIso,
      dataLimiteRestituicao: desfazimentoIso !== null ? addDaysIso(desfazimentoIso, 60) : null,
    };
  } else if (modalidade === 'iniciativa_comprador_patrimonio_afetacao') {
    const limiteHabiteSe = habiteSeIso !== null ? addDaysIso(habiteSeIso, 30) : null;
    const limiteRevenda = revendaIso !== null ? addDaysIso(revendaIso, 30) : null;
    const antecipa = limiteRevenda !== null && (limiteHabiteSe === null || limiteRevenda < limiteHabiteSe);
    prazoRestituicao = antecipa
      ? {
        dias: 30,
        marco: 'dias corridos a contar da revenda antecipada da unidade',
        fundamento: 'Lei 4.591/1964, art. 67-A, pars. 7o e 8o (revenda antecipada)',
        antecipadoPorRevenda: true,
        dataDesfazimento: desfazimentoIso,
        dataHabiteSe: habiteSeIso,
        dataRevenda: revendaIso,
        dataLimiteRestituicao: limiteRevenda,
      }
      : {
        dias: 30,
        marco: 'dias apos a expedicao do habite-se ou documento equivalente',
        fundamento: 'Lei 4.591/1964, art. 67-A, par. 5o (patrimonio de afetacao)',
        antecipadoPorRevenda: false,
        dataDesfazimento: desfazimentoIso,
        dataHabiteSe: habiteSeIso,
        dataRevenda: revendaIso,
        dataLimiteRestituicao: limiteHabiteSe,
      };
  } else {
    const limiteDesfazimento = desfazimentoIso !== null ? addDaysIso(desfazimentoIso, 180) : null;
    const limiteRevenda = revendaIso !== null ? addDaysIso(revendaIso, 30) : null;
    const antecipa = limiteRevenda !== null && (limiteDesfazimento === null || limiteRevenda < limiteDesfazimento);
    prazoRestituicao = antecipa
      ? {
        dias: 30,
        marco: 'dias corridos a contar da revenda antecipada da unidade',
        fundamento: 'Lei 4.591/1964, art. 67-A, pars. 7o e 8o (revenda antecipada)',
        antecipadoPorRevenda: true,
        dataDesfazimento: desfazimentoIso,
        dataHabiteSe: habiteSeIso,
        dataRevenda: revendaIso,
        dataLimiteRestituicao: limiteRevenda,
      }
      : {
        dias: 180,
        marco: 'dias corridos a contar da data do desfazimento do contrato',
        fundamento: 'Lei 4.591/1964, art. 67-A, par. 6o',
        antecipadoPorRevenda: false,
        dataDesfazimento: desfazimentoIso,
        dataHabiteSe: habiteSeIso,
        dataRevenda: revendaIso,
        dataLimiteRestituicao: limiteDesfazimento,
      };
  }

  return {
    modalidade,
    fundamento: 'Lei 13.786/2018 (arts. 43-A e 67-A da Lei 4.591/1964) e Sumula 543/STJ',
    retencao: {
      tetoLegalPct: tetoRetencaoLegalPct,
      percentualSolicitadoPct: percentualSolicitado,
      percentualAplicadoPct: percentualRetencaoAplicado,
      origemPercentualRetencao,
      retencaoLimitadaPeloTetoLegal,
      fruicaoLimitadaAoTeto,
      alertaRetencao,
    },
    fruicaoDetalhe: {
      baseValorContratoBrl: centavosParaBrl(baseContratoFruicaoCentavos),
      baseOrigem: baseContratoFruicaoOrigem,
      dataDisponibilizacaoPosse: dispPosseIso,
      dataDevolucaoPosse: devPosseIso,
      diasPosse: diasPosseEfetivos,
      mesesEquivalentes: round6Rat(mesesFruicaoRat),
      taxaMensalAplicadaPct: (!ehCulpaIncorporadora && houveEntrega && mesesFruicaoRat.n > 0n) ? taxaFruicaoEfetivaPct : 0,
      convencaoDiaria: 'pro_rata_30_dias',
    },
    resumoBrl: {
      totalPagoNominal: centavosParaBrl(consolidado.totalNominalCentavos),
      totalPagoCorrigido: centavosParaBrl(consolidado.totalCorrigidoCentavos),
      corretagemDeduzida: centavosParaBrl(corretagemDedutivelCentavos),
      baseCalculoPenaConvencional: centavosParaBrl(baseRetencaoCentavos),
      retencaoPenaConvencional: centavosParaBrl(retencaoPenaConvencionalCentavos),
      taxaFruicao: centavosParaBrl(fruicaoCentavos),
      encargosPosseDeduzidos: centavosParaBrl(encargosDedutiveisCentavos),
      deducoesOrdinariasLimitadas: centavosParaBrl(deducoesOrdinariasLimitadasCentavos),
      deducoesOrdinariasExcedentesDescartadas: centavosParaBrl(deducoesOrdinariasExcedentesDescartadasCentavos),
      totalDeducoes: centavosParaBrl(totalDeducoesCompensadasCentavos),
      valorDevolucao: centavosParaBrl(valorDevolucaoCentavos),
      saldoExcedenteFruicao: centavosParaBrl(saldoExcedenteFruicaoCentavos),
      saldoNaoCoberto: centavosParaBrl(saldoExcedenteFruicaoCentavos),
      multaResolucaoIncorporadora: centavosParaBrl(multaResolucaoCentavos),
      totalDevidoAoCompradorNaResolucao: centavosParaBrl(totalDevidoNaResolucaoCentavos),
    },
    centavos: {
      totalPagoNominal: consolidado.totalNominalCentavos,
      totalPagoCorrigido: consolidado.totalCorrigidoCentavos,
      corretagemDeduzida: corretagemDedutivelCentavos,
      baseCalculoPenaConvencional: baseRetencaoCentavos,
      retencaoPenaConvencional: retencaoPenaConvencionalCentavos,
      taxaFruicao: fruicaoCentavos,
      encargosPosseDeduzidos: encargosDedutiveisCentavos,
      deducoesOrdinariasLimitadas: deducoesOrdinariasLimitadasCentavos,
      deducoesOrdinariasExcedentesDescartadas: deducoesOrdinariasExcedentesDescartadasCentavos,
      totalDeducoes: totalDeducoesCompensadasCentavos,
      valorDevolucao: valorDevolucaoCentavos,
      saldoExcedenteFruicao: saldoExcedenteFruicaoCentavos,
      saldoNaoCoberto: saldoExcedenteFruicaoCentavos,
      multaResolucaoIncorporadora: multaResolucaoCentavos,
      totalDevidoAoCompradorNaResolucao: totalDevidoNaResolucaoCentavos,
    },
    prazoRestituicao,
    analiseAtraso,
    quantidadeParcelas: consolidado.quantidadeParcelas,
    parcelas: consolidado.parcelas,
  };
}
