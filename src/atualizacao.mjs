import { addDaysIso, diffDaysIso, formatIsoDate, parseIsoDate } from './prazos.mjs';
import {
  centavosParaBrl,
  rat,
  ratAdd,
  ratDiv,
  ratMul,
  ratSub,
  round6Rat,
  roundHalfUpSafeNumber,
  toRat,
  validarBooleanoEstrito,
  validarValorMonetarioCentavos,
} from './rational.mjs';

export const ULTIMO_DIA_PRE_LEI_14905 = '2024-08-29';
export const DATA_CORTE_LEI_14905 = '2024-08-30';
export const MULTA_ART_1336_CC_PCT = 2;

export const REGIMES_PRE_LEI_14905 = Object.freeze([
  'juros_contratual_ou_titulo',
  'selic_tema_1368',
]);

export const CONVENCOES_DIAS = Object.freeze([
  'inclusivo_extremos',
  'bcb_exclusivo_inicio',
]);

const RAT_ZERO = rat(0n, 1n);
const RAT_UM = rat(1n, 1n);
const RAT_CEM = rat(100n, 1n);

function diasNoMes(ano, mes) {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

function chaveCompetencia(ano, mes) {
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}`;
}

function validarTaxaMensal(valor, campo) {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < -50 || valor > 100) {
    throw new RangeError(`${campo} deve ser um numero finito entre -50 e 100 (% ao mes).`);
  }
  return valor === 0 ? 0 : valor;
}

export function calcularTaxaLegalMensal(selicPct, ipca15Pct) {
  const s = validarTaxaMensal(selicPct, 'selicPct');
  const i = validarTaxaMensal(ipca15Pct, 'ipcaPct');
  const sRat = toRat(s, 'selicPct');
  const iRat = toRat(i, 'ipcaPct');
  // CMN Resolucao 5.171/2024, art. 2o: ((1 + selic/100) / (1 + ipca15/100) - 1) * 100
  const brutaRat = ratDiv(ratMul(ratSub(sRat, iRat), RAT_CEM), ratAdd(RAT_CEM, iRat));
  const bruta = round6Rat(brutaRat);
  const pisoZeroAcionado = bruta < 0;
  const aplicada = pisoZeroAcionado ? 0 : bruta;
  return {
    selicPct: s,
    ipcaPct: i,
    ipca15Pct: i,
    taxaLegalBrutaPct: bruta,
    taxaLegalAplicadaPct: aplicada,
    pisoZeroAcionado,
    formula: '((1 + selic/100) / (1 + ipca15/100) - 1) * 100',
    fundamento: 'Codigo Civil, art. 406, pars. 1o a 3o (Lei 14.905/2024) e Resolucao CMN 5.171/2024',
  };
}

function gerarSegmentosMensais(inicioIso, fimIso, proRata, convencaoDias) {
  const inicioDt = parseIsoDate(inicioIso, 'dataInicial');
  const fimDt = parseIsoDate(fimIso, 'dataFinal');
  if (fimDt.getTime() < inicioDt.getTime()) {
    throw new RangeError('dataFinal nao pode ser anterior a dataInicial.');
  }

  let efetivoInicioIso = inicioIso;
  if (convencaoDias === 'bcb_exclusivo_inicio') {
    if (inicioIso === fimIso) return [];
    efetivoInicioIso = addDaysIso(inicioIso, 1);
  }
  const efetivoInicioDt = parseIsoDate(efetivoInicioIso, 'dataInicial');

  const segmentos = [];
  let ano = efetivoInicioDt.getUTCFullYear();
  let mes = efetivoInicioDt.getUTCMonth() + 1;
  const anoFim = fimDt.getUTCFullYear();
  const mesFim = fimDt.getUTCMonth() + 1;

  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    const totalDiasMes = diasNoMes(ano, mes);
    const diaIni = (ano === efetivoInicioDt.getUTCFullYear() && mes === efetivoInicioDt.getUTCMonth() + 1)
      ? efetivoInicioDt.getUTCDate()
      : 1;
    const diaFim = (ano === anoFim && mes === mesFim)
      ? fimDt.getUTCDate()
      : totalDiasMes;
    const competencia = chaveCompetencia(ano, mes);

    if (ano === 2024 && mes === 8) {
      const temPre = diaIni <= 29;
      const temPos = diaFim >= 30;
      const splitMesmoMes = temPre && temPos;
      const diasPre = temPre ? Math.min(diaFim, 29) - diaIni + 1 : 0;
      const diasPos = temPos ? diaFim - Math.max(diaIni, 30) + 1 : 0;
      const denomSplit = proRata ? totalDiasMes : (diasPre + diasPos);

      if (temPre) {
        const preFim = Math.min(diaFim, 29);
        segmentos.push({
          competencia,
          regime: 'pre_lei_14905',
          inicioSegmento: `${competencia}-${String(diaIni).padStart(2, '0')}`,
          fimSegmento: `${competencia}-${String(preFim).padStart(2, '0')}`,
          diasAtivos: diasPre,
          totalDiasMes,
          splitMesmoMes,
          fracaoRat: splitMesmoMes
            ? rat(BigInt(diasPre), BigInt(denomSplit))
            : (proRata ? rat(BigInt(diasPre), BigInt(totalDiasMes)) : RAT_UM),
        });
      }
      if (temPos) {
        const posIni = Math.max(diaIni, 30);
        segmentos.push({
          competencia,
          regime: 'pos_lei_14905',
          inicioSegmento: `${competencia}-${String(posIni).padStart(2, '0')}`,
          fimSegmento: `${competencia}-${String(diaFim).padStart(2, '0')}`,
          diasAtivos: diasPos,
          totalDiasMes,
          splitMesmoMes,
          fracaoRat: splitMesmoMes
            ? rat(BigInt(diasPos), BigInt(denomSplit))
            : (proRata ? rat(BigInt(diasPos), BigInt(totalDiasMes)) : RAT_UM),
        });
      }
    } else {
      const regime = (ano < 2024 || (ano === 2024 && mes < 8))
        ? 'pre_lei_14905'
        : 'pos_lei_14905';
      const diasAtivos = diaFim - diaIni + 1;
      segmentos.push({
        competencia,
        regime,
        inicioSegmento: `${competencia}-${String(diaIni).padStart(2, '0')}`,
        fimSegmento: `${competencia}-${String(diaFim).padStart(2, '0')}`,
        diasAtivos,
        totalDiasMes,
        splitMesmoMes: false,
        fracaoRat: proRata ? rat(BigInt(diasAtivos), BigInt(totalDiasMes)) : RAT_UM,
      });
    }

    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }
  return segmentos;
}

function diasInterseccao(segIniIso, segFimIso, jurosEfetivoIniIso) {
  if (jurosEfetivoIniIso === null) return 0;
  if (segFimIso < jurosEfetivoIniIso) return 0;
  const efetivoIni = segIniIso >= jurosEfetivoIniIso ? segIniIso : jurosEfetivoIniIso;
  return diffDaysIso(efetivoIni, segFimIso) + 1;
}

export function calcularAtualizacaoLei14905({
  valorOriginal,
  dataInicial,
  dataFinal,
  dataInicioJuros,
  seriesMensais,
  regimePreLei14905 = 'juros_contratual_ou_titulo',
  convencaoDias = 'inclusivo_extremos',
  taxaJurosPreMensalPct = 1,
  multaPct,
  aplicarMultaArt1336,
  proRataMesParcial,
} = {}) {
  const valorOriginalCentavos = validarValorMonetarioCentavos(valorOriginal, 'valorOriginal', { permitirZero: false });
  if (!seriesMensais || typeof seriesMensais !== 'object' || Array.isArray(seriesMensais)) {
    throw new RangeError('seriesMensais deve ser um objeto indexado por competencia YYYY-MM.');
  }
  if (!REGIMES_PRE_LEI_14905.includes(regimePreLei14905)) {
    throw new RangeError(`regimePreLei14905 invalido. Use um de: ${REGIMES_PRE_LEI_14905.join(', ')}.`);
  }
  if (!CONVENCOES_DIAS.includes(convencaoDias)) {
    throw new RangeError(`convencaoDias invalida. Use uma de: ${CONVENCOES_DIAS.join(', ')}.`);
  }

  const jurosPreNominal = validarTaxaMensal(taxaJurosPreMensalPct, 'taxaJurosPreMensalPct');
  const aplicarMulta1336 = validarBooleanoEstrito(aplicarMultaArt1336, 'aplicarMultaArt1336', false);
  const proRata = validarBooleanoEstrito(proRataMesParcial, 'proRataMesParcial', true);

  const inicioIso = formatIsoDate(parseIsoDate(dataInicial, 'dataInicial'));
  const fimIso = formatIsoDate(parseIsoDate(dataFinal, 'dataFinal'));
  if (fimIso < inicioIso) {
    throw new RangeError('dataFinal nao pode ser anterior a dataInicial.');
  }
  const jurosIso = dataInicioJuros !== undefined && dataInicioJuros !== null
    ? formatIsoDate(parseIsoDate(dataInicioJuros, 'dataInicioJuros'))
    : inicioIso;

  if (jurosIso < inicioIso || jurosIso > fimIso) {
    throw new RangeError('dataInicioJuros deve estar entre dataInicial e dataFinal.');
  }

  let multaEfetivaPct = 0;
  if (multaPct !== undefined && multaPct !== null) {
    if (typeof multaPct !== 'number' || !Number.isFinite(multaPct) || multaPct < 0 || multaPct > 100) {
      throw new RangeError('multaPct deve estar entre 0 e 100.');
    }
    multaEfetivaPct = multaPct === 0 ? 0 : multaPct;
  } else if (aplicarMulta1336) {
    multaEfetivaPct = MULTA_ART_1336_CC_PCT;
  }

  const segmentos = gerarSegmentosMensais(inicioIso, fimIso, proRata, convencaoDias);
  const jurosEfetivoIniIso = convencaoDias === 'bcb_exclusivo_inicio'
    ? (jurosIso === fimIso ? null : addDaysIso(jurosIso, 1))
    : jurosIso;

  const diasJurosPorSeg = segmentos.map((seg) => diasInterseccao(seg.inicioSegmento, seg.fimSegmento, jurosEfetivoIniIso));
  let totalDiasJurosSplit202408 = 0;
  for (let idx = 0; idx < segmentos.length; idx += 1) {
    if (segmentos[idx].splitMesmoMes) {
      totalDiasJurosSplit202408 += diasJurosPorSeg[idx];
    }
  }

  let fatorCorrecaoPreRat = RAT_UM;
  let fatorCorrecaoPosRat = RAT_UM;
  let taxaJurosPreAcumRat = RAT_ZERO;
  let taxaJurosPosAcumRat = RAT_ZERO;
  let diasPreTotal = 0;
  let diasPosTotal = 0;
  let pisoZeroAcionadoCount = 0;

  const jurosPreNominalRat = toRat(jurosPreNominal, 'taxaJurosPreMensalPct');
  const memoriaMensal = [];

  for (let idx = 0; idx < segmentos.length; idx += 1) {
    const seg = segmentos[idx];
    const serie = seriesMensais[seg.competencia];
    if (!serie || typeof serie !== 'object' || Array.isArray(serie)) {
      throw new RangeError(`Serie mensal ausente para a competencia ${seg.competencia}.`);
    }

    const diasJuros = diasJurosPorSeg[idx];
    let fracaoJurosRat = RAT_ZERO;
    if (diasJuros > 0) {
      if (proRata) {
        fracaoJurosRat = rat(BigInt(diasJuros), BigInt(seg.totalDiasMes));
      } else if (seg.splitMesmoMes && totalDiasJurosSplit202408 > 0) {
        fracaoJurosRat = rat(BigInt(diasJuros), BigInt(totalDiasJurosSplit202408));
      } else {
        fracaoJurosRat = RAT_UM;
      }
    }

    if (seg.regime === 'pre_lei_14905') {
      if (regimePreLei14905 === 'selic_tema_1368') {
        const selicPrePct = validarTaxaMensal(serie.selicPct, `seriesMensais[${seg.competencia}].selicPct`);
        const selicPreRat = toRat(selicPrePct, `seriesMensais[${seg.competencia}].selicPct`);
        const jurosSegRat = ratMul(selicPreRat, fracaoJurosRat);
        taxaJurosPreAcumRat = ratAdd(taxaJurosPreAcumRat, jurosSegRat);
        diasPreTotal += seg.diasAtivos;

        memoriaMensal.push({
          competencia: seg.competencia,
          regime: seg.regime,
          regimePreLei14905,
          inicioSegmento: seg.inicioSegmento,
          fimSegmento: seg.fimSegmento,
          diasAtivos: seg.diasAtivos,
          totalDiasMes: seg.totalDiasMes,
          fracaoCorrecao: round6Rat(seg.fracaoRat),
          indiceCorrecaoNominalPct: 0,
          taxaCorrecaoAplicadaPct: 0,
          ipca15TaxaLegalNominalPct: null,
          origemTaxaLegal: null,
          taxaJurosNominalPct: selicPrePct,
          taxaJurosAplicadaPct: round6Rat(jurosSegRat),
          taxaLegalBrutaPct: null,
          pisoZeroAcionado: false,
        });
      } else {
        const indicePrePct = validarTaxaMensal(serie.indicePrePct, `seriesMensais[${seg.competencia}].indicePrePct`);
        const indicePreRat = toRat(indicePrePct, `seriesMensais[${seg.competencia}].indicePrePct`);
        const taxaCorrRat = ratMul(indicePreRat, seg.fracaoRat);
        fatorCorrecaoPreRat = ratMul(fatorCorrecaoPreRat, ratAdd(RAT_UM, ratDiv(taxaCorrRat, RAT_CEM)));
        const jurosSegRat = ratMul(jurosPreNominalRat, fracaoJurosRat);
        taxaJurosPreAcumRat = ratAdd(taxaJurosPreAcumRat, jurosSegRat);
        diasPreTotal += seg.diasAtivos;

        memoriaMensal.push({
          competencia: seg.competencia,
          regime: seg.regime,
          regimePreLei14905,
          inicioSegmento: seg.inicioSegmento,
          fimSegmento: seg.fimSegmento,
          diasAtivos: seg.diasAtivos,
          totalDiasMes: seg.totalDiasMes,
          fracaoCorrecao: round6Rat(seg.fracaoRat),
          indiceCorrecaoNominalPct: indicePrePct,
          taxaCorrecaoAplicadaPct: round6Rat(taxaCorrRat),
          ipca15TaxaLegalNominalPct: null,
          origemTaxaLegal: null,
          taxaJurosNominalPct: jurosPreNominal,
          taxaJurosAplicadaPct: round6Rat(jurosSegRat),
          taxaLegalBrutaPct: null,
          pisoZeroAcionado: false,
        });
      }
    } else {
      const temIpcaCorrecao = serie.ipcaCorrecaoPct !== undefined && serie.ipcaCorrecaoPct !== null;
      const ipcaCorrecaoPct = temIpcaCorrecao
        ? validarTaxaMensal(serie.ipcaCorrecaoPct, `seriesMensais[${seg.competencia}].ipcaCorrecaoPct`)
        : validarTaxaMensal(serie.ipcaPct, `seriesMensais[${seg.competencia}].ipcaPct`);

      let taxaLegalAplicadaPct;
      let taxaLegalBrutaPct;
      let pisoZeroAcionado;
      let ipca15NominalPct = null;
      let origemTaxaLegal;

      if (serie.taxaLegalOficialPct !== undefined && serie.taxaLegalOficialPct !== null) {
        const oficialBruta = validarTaxaMensal(
          serie.taxaLegalOficialPct,
          `seriesMensais[${seg.competencia}].taxaLegalOficialPct`,
        );
        taxaLegalBrutaPct = round6Rat(toRat(oficialBruta, `seriesMensais[${seg.competencia}].taxaLegalOficialPct`));
        pisoZeroAcionado = taxaLegalBrutaPct < 0;
        taxaLegalAplicadaPct = pisoZeroAcionado ? 0 : taxaLegalBrutaPct;
        origemTaxaLegal = 'oficial_bcb';
      } else {
        const selicPct = validarTaxaMensal(serie.selicPct, `seriesMensais[${seg.competencia}].selicPct`);
        const temIpca15 = serie.ipca15TaxaLegalPct !== undefined && serie.ipca15TaxaLegalPct !== null;
        ipca15NominalPct = temIpca15
          ? validarTaxaMensal(serie.ipca15TaxaLegalPct, `seriesMensais[${seg.competencia}].ipca15TaxaLegalPct`)
          : ipcaCorrecaoPct;
        const taxaLegal = calcularTaxaLegalMensal(selicPct, ipca15NominalPct);
        taxaLegalAplicadaPct = taxaLegal.taxaLegalAplicadaPct;
        taxaLegalBrutaPct = taxaLegal.taxaLegalBrutaPct;
        pisoZeroAcionado = taxaLegal.pisoZeroAcionado;
        origemTaxaLegal = 'calculada_cmn_5171';
      }

      if (pisoZeroAcionado) pisoZeroAcionadoCount += 1;

      const ipcaCorrRat = toRat(ipcaCorrecaoPct, `seriesMensais[${seg.competencia}].ipcaCorrecaoPct`);
      const taxaCorrRat = ratMul(ipcaCorrRat, seg.fracaoRat);
      fatorCorrecaoPosRat = ratMul(fatorCorrecaoPosRat, ratAdd(RAT_UM, ratDiv(taxaCorrRat, RAT_CEM)));

      const taxaLegalAplicRat = toRat(taxaLegalAplicadaPct, 'taxaLegalAplicadaPct');
      const jurosSegRat = ratMul(taxaLegalAplicRat, fracaoJurosRat);
      taxaJurosPosAcumRat = ratAdd(taxaJurosPosAcumRat, jurosSegRat);
      diasPosTotal += seg.diasAtivos;

      memoriaMensal.push({
        competencia: seg.competencia,
        regime: seg.regime,
        regimePreLei14905: null,
        inicioSegmento: seg.inicioSegmento,
        fimSegmento: seg.fimSegmento,
        diasAtivos: seg.diasAtivos,
        totalDiasMes: seg.totalDiasMes,
        fracaoCorrecao: round6Rat(seg.fracaoRat),
        indiceCorrecaoNominalPct: ipcaCorrecaoPct,
        taxaCorrecaoAplicadaPct: round6Rat(taxaCorrRat),
        ipca15TaxaLegalNominalPct: ipca15NominalPct,
        origemTaxaLegal,
        taxaJurosNominalPct: taxaLegalAplicadaPct,
        taxaJurosAplicadaPct: round6Rat(jurosSegRat),
        taxaLegalBrutaPct,
        pisoZeroAcionado,
      });
    }
  }

  const fatorCorrecaoTotalRat = ratMul(fatorCorrecaoPreRat, fatorCorrecaoPosRat);
  const valorOriginalRat = rat(BigInt(valorOriginalCentavos), 1n);
  const principalCorrigidoCentavos = roundHalfUpSafeNumber(
    ratMul(valorOriginalRat, fatorCorrecaoTotalRat),
    'principalCorrigido',
  );
  const correcaoMonetariaCentavos = principalCorrigidoCentavos - valorOriginalCentavos;
  const principalCorrigidoRat = rat(BigInt(principalCorrigidoCentavos), 1n);

  const jurosPreCentavos = roundHalfUpSafeNumber(
    ratMul(principalCorrigidoRat, ratDiv(taxaJurosPreAcumRat, RAT_CEM)),
    'jurosPreLei14905',
  );
  const jurosPosCentavos = roundHalfUpSafeNumber(
    ratMul(principalCorrigidoRat, ratDiv(taxaJurosPosAcumRat, RAT_CEM)),
    'jurosPosLei14905',
  );
  const jurosTotalCentavos = jurosPreCentavos + jurosPosCentavos;
  const multaRat = toRat(multaEfetivaPct, 'multaPct');
  const multaCentavos = roundHalfUpSafeNumber(
    ratMul(principalCorrigidoRat, ratDiv(multaRat, RAT_CEM)),
    'multa',
  );
  const totalAtualizadoCentavos = principalCorrigidoCentavos + jurosTotalCentavos + multaCentavos;
  if (!Number.isSafeInteger(totalAtualizadoCentavos)) {
    throw new RangeError('totalAtualizado excede o limite seguro de centavos inteiros.');
  }

  return {
    corteLegal: {
      ultimoDiaPreLei14905: ULTIMO_DIA_PRE_LEI_14905,
      inicioVigenciaLei14905: DATA_CORTE_LEI_14905,
      houveSplitTransicao: diasPreTotal > 0 && diasPosTotal > 0,
      regimePreLei14905,
      notaRegimePreLei14905: regimePreLei14905 === 'selic_tema_1368'
        ? 'Regime legal civil pre-Lei 14.905 conforme STJ Tema 1.368 (SELIC simples sem cumulacao de correcao monetaria).'
        : 'Regime pre-Lei 14.905 configurado por titulo judicial, contrato ou norma especial; para juros legais civis sem taxa pactuada antes de 30/08/2024, utilize regimePreLei14905="selic_tema_1368" (STJ Tema 1.368).',
      fundamento: 'Lei 14.905/2024 (arts. 389 par. unico e 406 pars. 1o a 3o CC) e Resolucao CMN 5.171/2024',
    },
    periodo: {
      dataInicial: inicioIso,
      dataFinal: fimIso,
      dataInicioJuros: jurosIso,
      convencaoDias,
      diasPreLei14905: diasPreTotal,
      diasPosLei14905: diasPosTotal,
      pisoZeroTaxaLegalAcionadoVezes: pisoZeroAcionadoCount,
    },
    resumoBrl: {
      valorOriginal: centavosParaBrl(valorOriginalCentavos),
      correcaoMonetaria: centavosParaBrl(correcaoMonetariaCentavos),
      principalCorrigido: centavosParaBrl(principalCorrigidoCentavos),
      jurosPreLei14905: centavosParaBrl(jurosPreCentavos),
      jurosPosLei14905: centavosParaBrl(jurosPosCentavos),
      jurosTotal: centavosParaBrl(jurosTotalCentavos),
      multaPct: multaEfetivaPct,
      multaFundamento: multaEfetivaPct === MULTA_ART_1336_CC_PCT && aplicarMulta1336
        ? 'Codigo Civil, art. 1.336, par. 1o (multa moratoria de 2%)'
        : (multaEfetivaPct > 0 ? 'Multa moratoria configurada pelo solicitante' : null),
      multa: centavosParaBrl(multaCentavos),
      totalAtualizado: centavosParaBrl(totalAtualizadoCentavos),
    },
    centavos: {
      valorOriginal: valorOriginalCentavos,
      correcaoMonetaria: correcaoMonetariaCentavos,
      principalCorrigido: principalCorrigidoCentavos,
      jurosPreLei14905: jurosPreCentavos,
      jurosPosLei14905: jurosPosCentavos,
      jurosTotal: jurosTotalCentavos,
      multa: multaCentavos,
      totalAtualizado: totalAtualizadoCentavos,
    },
    fatores: {
      correcaoPre: round6Rat(fatorCorrecaoPreRat),
      correcaoPos: round6Rat(fatorCorrecaoPosRat),
      correcaoTotal: round6Rat(fatorCorrecaoTotalRat),
      jurosPreAcumuladoPct: round6Rat(taxaJurosPreAcumRat),
      jurosPosAcumuladoPct: round6Rat(taxaJurosPosAcumRat),
    },
    memoriaMensal,
  };
}
