"""Motor de atualizacao monetaria e juros pre/pos-Lei 14.905/2024."""

from __future__ import annotations

import calendar
import math
from fractions import Fraction
from typing import Any

from ._rational import (
    MAX_SAFE_INTEGER,
    UNSET,
    centavos_para_brl,
    normalizar_numero_json,
    round6_rat,
    round_half_up_safe_int,
    to_rat,
    validar_booleano_estrito,
    validar_valor_monetario_centavos,
)
from .prazos import add_days_iso, diff_days_iso, parse_iso_date

ULTIMO_DIA_PRE_LEI_14905 = "2024-08-29"
DATA_CORTE_LEI_14905 = "2024-08-30"
MULTA_ART_1336_CC_PCT = 2

REGIMES_PRE_LEI_14905 = (
    "juros_contratual_ou_titulo",
    "selic_tema_1368",
)

CONVENCOES_DIAS = (
    "inclusivo_extremos",
    "bcb_exclusivo_inicio",
)

_FRAC_ZERO = Fraction(0, 1)
_FRAC_UM = Fraction(1, 1)
_FRAC_CEM = Fraction(100, 1)


def _validar_taxa(valor: Any, campo: str) -> int | float:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor) or valor < -50 or valor > 100:
        raise ValueError(f"{campo} deve ser um numero finito entre -50 e 100 (% ao mes).")
    return normalizar_numero_json(valor)


def calcular_taxa_legal_mensal(selic_pct: float, ipca15_pct: float) -> dict[str, Any]:
    s = _validar_taxa(selic_pct, "selicPct")
    i = _validar_taxa(ipca15_pct, "ipcaPct")
    s_rat = to_rat(s, "selicPct")
    i_rat = to_rat(i, "ipcaPct")
    bruta_rat = ((s_rat - i_rat) * _FRAC_CEM) / (_FRAC_CEM + i_rat)
    bruta = round6_rat(bruta_rat)
    piso = bruta < 0
    aplicada = 0 if piso else bruta
    return {
        "selicPct": s,
        "ipcaPct": i,
        "ipca15Pct": i,
        "taxaLegalBrutaPct": bruta,
        "taxaLegalAplicadaPct": aplicada,
        "pisoZeroAcionado": piso,
        "formula": "((1 + selic/100) / (1 + ipca15/100) - 1) * 100",
        "fundamento": "Codigo Civil, art. 406, pars. 1o a 3o (Lei 14.905/2024) e Resolucao CMN 5.171/2024",
    }


def _gerar_segmentos(inicio_iso: str, fim_iso: str, pro_rata: bool, convencao_dias: str) -> list[dict[str, Any]]:
    ini = parse_iso_date(inicio_iso, "dataInicial")
    fim = parse_iso_date(fim_iso, "dataFinal")
    if fim < ini:
        raise ValueError("dataFinal nao pode ser anterior a dataInicial.")

    efetivo_inicio_iso = inicio_iso
    if convencao_dias == "bcb_exclusivo_inicio":
        if inicio_iso == fim_iso:
            return []
        efetivo_inicio_iso = add_days_iso(inicio_iso, 1)
    efetivo_ini = parse_iso_date(efetivo_inicio_iso, "dataInicial")

    segmentos: list[dict[str, Any]] = []
    ano, mes = efetivo_ini.year, efetivo_ini.month
    while ano < fim.year or (ano == fim.year and mes <= fim.month):
        total_dias = calendar.monthrange(ano, mes)[1]
        dia_ini = efetivo_ini.day if (ano == efetivo_ini.year and mes == efetivo_ini.month) else 1
        dia_fim = fim.day if (ano == fim.year and mes == fim.month) else total_dias
        comp = f"{ano:04d}-{mes:02d}"

        if ano == 2024 and mes == 8:
            tem_pre = dia_ini <= 29
            tem_pos = dia_fim >= 30
            split_mesmo_mes = tem_pre and tem_pos
            dias_pre = (min(dia_fim, 29) - dia_ini + 1) if tem_pre else 0
            dias_pos = (dia_fim - max(dia_ini, 30) + 1) if tem_pos else 0
            denom_split = total_dias if pro_rata else (dias_pre + dias_pos)

            if tem_pre:
                pre_fim = min(dia_fim, 29)
                segmentos.append(
                    {
                        "competencia": comp,
                        "regime": "pre_lei_14905",
                        "inicioSegmento": f"{comp}-{dia_ini:02d}",
                        "fimSegmento": f"{comp}-{pre_fim:02d}",
                        "diasAtivos": dias_pre,
                        "totalDiasMes": total_dias,
                        "splitMesmoMes": split_mesmo_mes,
                        "fracaoRat": (
                            Fraction(dias_pre, denom_split)
                            if split_mesmo_mes
                            else (Fraction(dias_pre, total_dias) if pro_rata else _FRAC_UM)
                        ),
                    }
                )
            if tem_pos:
                pos_ini = max(dia_ini, 30)
                segmentos.append(
                    {
                        "competencia": comp,
                        "regime": "pos_lei_14905",
                        "inicioSegmento": f"{comp}-{pos_ini:02d}",
                        "fimSegmento": f"{comp}-{dia_fim:02d}",
                        "diasAtivos": dias_pos,
                        "totalDiasMes": total_dias,
                        "splitMesmoMes": split_mesmo_mes,
                        "fracaoRat": (
                            Fraction(dias_pos, denom_split)
                            if split_mesmo_mes
                            else (Fraction(dias_pos, total_dias) if pro_rata else _FRAC_UM)
                        ),
                    }
                )
        else:
            regime = "pre_lei_14905" if (ano < 2024 or (ano == 2024 and mes < 8)) else "pos_lei_14905"
            dias_ativos = dia_fim - dia_ini + 1
            segmentos.append(
                {
                    "competencia": comp,
                    "regime": regime,
                    "inicioSegmento": f"{comp}-{dia_ini:02d}",
                    "fimSegmento": f"{comp}-{dia_fim:02d}",
                    "diasAtivos": dias_ativos,
                    "totalDiasMes": total_dias,
                    "splitMesmoMes": False,
                    "fracaoRat": Fraction(dias_ativos, total_dias) if pro_rata else _FRAC_UM,
                }
            )
        mes += 1
        if mes > 12:
            mes = 1
            ano += 1
    return segmentos


def _dias_interseccao(seg_ini: str, seg_fim: str, juros_efetivo_ini: str | None) -> int:
    if juros_efetivo_ini is None:
        return 0
    if seg_fim < juros_efetivo_ini:
        return 0
    efetivo = seg_ini if seg_ini >= juros_efetivo_ini else juros_efetivo_ini
    return diff_days_iso(efetivo, seg_fim) + 1


def calcular_atualizacao_lei_14905(
    *,
    valor_original: float,
    data_inicial: str,
    data_final: str,
    series_mensais: dict[str, dict[str, float]],
    data_inicio_juros: str | None = None,
    regime_pre_lei_14905: str = "juros_contratual_ou_titulo",
    convencao_dias: str = "inclusivo_extremos",
    taxa_juros_pre_mensal_pct: float = 1,
    multa_pct: float | None = None,
    aplicar_multa_art_1336: Any = UNSET,
    pro_rata_mes_parcial: Any = UNSET,
) -> dict[str, Any]:
    valor_orig_c = validar_valor_monetario_centavos(valor_original, "valorOriginal", permitir_zero=False)
    if not isinstance(series_mensais, dict):
        raise ValueError("seriesMensais deve ser um objeto indexado por competencia YYYY-MM.")
    if regime_pre_lei_14905 not in REGIMES_PRE_LEI_14905:
        raise ValueError(f"regimePreLei14905 invalido. Use um de: {', '.join(REGIMES_PRE_LEI_14905)}.")
    if convencao_dias not in CONVENCOES_DIAS:
        raise ValueError(f"convencaoDias invalida. Use uma de: {', '.join(CONVENCOES_DIAS)}.")

    juros_pre_nom = _validar_taxa(taxa_juros_pre_mensal_pct, "taxaJurosPreMensalPct")
    aplicar_multa_1336 = validar_booleano_estrito(aplicar_multa_art_1336, "aplicarMultaArt1336", False)
    pro_rata = validar_booleano_estrito(pro_rata_mes_parcial, "proRataMesParcial", True)

    inicio_iso = parse_iso_date(data_inicial, "dataInicial").isoformat()
    fim_iso = parse_iso_date(data_final, "dataFinal").isoformat()
    if fim_iso < inicio_iso:
        raise ValueError("dataFinal nao pode ser anterior a dataInicial.")
    juros_iso = (
        parse_iso_date(data_inicio_juros, "dataInicioJuros").isoformat()
        if data_inicio_juros is not None
        else inicio_iso
    )
    if juros_iso < inicio_iso or juros_iso > fim_iso:
        raise ValueError("dataInicioJuros deve estar entre dataInicial e dataFinal.")

    multa_efetiva: int | float = 0
    if multa_pct is not None:
        if isinstance(multa_pct, bool) or not isinstance(multa_pct, (int, float)) or not math.isfinite(multa_pct) or multa_pct < 0 or multa_pct > 100:
            raise ValueError("multaPct deve estar entre 0 e 100.")
        multa_efetiva = normalizar_numero_json(multa_pct)
    elif aplicar_multa_1336:
        multa_efetiva = MULTA_ART_1336_CC_PCT

    segmentos = _gerar_segmentos(inicio_iso, fim_iso, pro_rata, convencao_dias)
    juros_efetivo_ini = (
        None if (convencao_dias == "bcb_exclusivo_inicio" and juros_iso == fim_iso)
        else (add_days_iso(juros_iso, 1) if convencao_dias == "bcb_exclusivo_inicio" else juros_iso)
    )

    dias_juros_por_seg = [
        _dias_interseccao(seg["inicioSegmento"], seg["fimSegmento"], juros_efetivo_ini)
        for seg in segmentos
    ]
    total_dias_juros_split = sum(
        dias_juros_por_seg[i] for i, seg in enumerate(segmentos) if seg["splitMesmoMes"]
    )

    fator_pre_rat = _FRAC_UM
    fator_pos_rat = _FRAC_UM
    juros_pre_acum_rat = _FRAC_ZERO
    juros_pos_acum_rat = _FRAC_ZERO
    dias_pre = 0
    dias_pos = 0
    piso_count = 0

    juros_pre_nom_rat = to_rat(juros_pre_nom, "taxaJurosPreMensalPct")
    memoria: list[dict[str, Any]] = []

    for idx, seg in enumerate(segmentos):
        comp = seg["competencia"]
        serie = series_mensais.get(comp)
        if not isinstance(serie, dict):
            raise ValueError(f"Serie mensal ausente para a competencia {comp}.")

        dias_j = dias_juros_por_seg[idx]
        if dias_j > 0:
            if pro_rata:
                frac_j_rat = Fraction(dias_j, seg["totalDiasMes"])
            elif seg["splitMesmoMes"] and total_dias_juros_split > 0:
                frac_j_rat = Fraction(dias_j, total_dias_juros_split)
            else:
                frac_j_rat = _FRAC_UM
        else:
            frac_j_rat = _FRAC_ZERO

        if seg["regime"] == "pre_lei_14905":
            if regime_pre_lei_14905 == "selic_tema_1368":
                selic_pre = _validar_taxa(serie.get("selicPct"), f"seriesMensais[{comp}].selicPct")
                selic_pre_rat = to_rat(selic_pre, f"seriesMensais[{comp}].selicPct")
                j_seg_rat = selic_pre_rat * frac_j_rat
                juros_pre_acum_rat += j_seg_rat
                dias_pre += seg["diasAtivos"]
                memoria.append(
                    {
                        "competencia": comp,
                        "regime": seg["regime"],
                        "regimePreLei14905": regime_pre_lei_14905,
                        "inicioSegmento": seg["inicioSegmento"],
                        "fimSegmento": seg["fimSegmento"],
                        "diasAtivos": seg["diasAtivos"],
                        "totalDiasMes": seg["totalDiasMes"],
                        "fracaoCorrecao": round6_rat(seg["fracaoRat"]),
                        "indiceCorrecaoNominalPct": 0,
                        "taxaCorrecaoAplicadaPct": 0,
                        "ipca15TaxaLegalNominalPct": None,
                        "origemTaxaLegal": None,
                        "taxaJurosNominalPct": selic_pre,
                        "taxaJurosAplicadaPct": round6_rat(j_seg_rat),
                        "taxaLegalBrutaPct": None,
                        "pisoZeroAcionado": False,
                    }
                )
            else:
                idx_pre = _validar_taxa(serie.get("indicePrePct"), f"seriesMensais[{comp}].indicePrePct")
                idx_pre_rat = to_rat(idx_pre, f"seriesMensais[{comp}].indicePrePct")
                taxa_corr_rat = idx_pre_rat * seg["fracaoRat"]
                fator_pre_rat *= _FRAC_UM + (taxa_corr_rat / _FRAC_CEM)
                j_seg_rat = juros_pre_nom_rat * frac_j_rat
                juros_pre_acum_rat += j_seg_rat
                dias_pre += seg["diasAtivos"]
                memoria.append(
                    {
                        "competencia": comp,
                        "regime": seg["regime"],
                        "regimePreLei14905": regime_pre_lei_14905,
                        "inicioSegmento": seg["inicioSegmento"],
                        "fimSegmento": seg["fimSegmento"],
                        "diasAtivos": seg["diasAtivos"],
                        "totalDiasMes": seg["totalDiasMes"],
                        "fracaoCorrecao": round6_rat(seg["fracaoRat"]),
                        "indiceCorrecaoNominalPct": idx_pre,
                        "taxaCorrecaoAplicadaPct": round6_rat(taxa_corr_rat),
                        "ipca15TaxaLegalNominalPct": None,
                        "origemTaxaLegal": None,
                        "taxaJurosNominalPct": juros_pre_nom,
                        "taxaJurosAplicadaPct": round6_rat(j_seg_rat),
                        "taxaLegalBrutaPct": None,
                        "pisoZeroAcionado": False,
                    }
                )
        else:
            tem_ipca_corr = serie.get("ipcaCorrecaoPct") is not None
            ipca_corr = (
                _validar_taxa(serie.get("ipcaCorrecaoPct"), f"seriesMensais[{comp}].ipcaCorrecaoPct")
                if tem_ipca_corr
                else _validar_taxa(serie.get("ipcaPct"), f"seriesMensais[{comp}].ipcaPct")
            )

            ipca15_nom: int | float | None = None
            if serie.get("taxaLegalOficialPct") is not None:
                oficial_bruta = _validar_taxa(
                    serie.get("taxaLegalOficialPct"), f"seriesMensais[{comp}].taxaLegalOficialPct"
                )
                tl_bruta = round6_rat(to_rat(oficial_bruta, f"seriesMensais[{comp}].taxaLegalOficialPct"))
                piso_zero = tl_bruta < 0
                tl_aplicada = 0 if piso_zero else tl_bruta
                origem_tl = "oficial_bcb"
            else:
                selic = _validar_taxa(serie.get("selicPct"), f"seriesMensais[{comp}].selicPct")
                ipca15_nom = (
                    _validar_taxa(serie.get("ipca15TaxaLegalPct"), f"seriesMensais[{comp}].ipca15TaxaLegalPct")
                    if serie.get("ipca15TaxaLegalPct") is not None
                    else ipca_corr
                )
                tl = calcular_taxa_legal_mensal(selic, ipca15_nom)
                tl_aplicada = tl["taxaLegalAplicadaPct"]
                tl_bruta = tl["taxaLegalBrutaPct"]
                piso_zero = tl["pisoZeroAcionado"]
                origem_tl = "calculada_cmn_5171"

            if piso_zero:
                piso_count += 1

            ipca_corr_rat = to_rat(ipca_corr, f"seriesMensais[{comp}].ipcaCorrecaoPct")
            taxa_corr_rat = ipca_corr_rat * seg["fracaoRat"]
            fator_pos_rat *= _FRAC_UM + (taxa_corr_rat / _FRAC_CEM)

            tl_aplic_rat = to_rat(tl_aplicada, "taxaLegalAplicadaPct")
            j_seg_rat = tl_aplic_rat * frac_j_rat
            juros_pos_acum_rat += j_seg_rat
            dias_pos += seg["diasAtivos"]

            memoria.append(
                {
                    "competencia": comp,
                    "regime": seg["regime"],
                    "regimePreLei14905": None,
                    "inicioSegmento": seg["inicioSegmento"],
                    "fimSegmento": seg["fimSegmento"],
                    "diasAtivos": seg["diasAtivos"],
                    "totalDiasMes": seg["totalDiasMes"],
                    "fracaoCorrecao": round6_rat(seg["fracaoRat"]),
                    "indiceCorrecaoNominalPct": ipca_corr,
                    "taxaCorrecaoAplicadaPct": round6_rat(taxa_corr_rat),
                    "ipca15TaxaLegalNominalPct": ipca15_nom,
                    "origemTaxaLegal": origem_tl,
                    "taxaJurosNominalPct": tl_aplicada,
                    "taxaJurosAplicadaPct": round6_rat(j_seg_rat),
                    "taxaLegalBrutaPct": tl_bruta,
                    "pisoZeroAcionado": piso_zero,
                }
            )

    fator_total_rat = fator_pre_rat * fator_pos_rat
    principal_corr_c = round_half_up_safe_int(Fraction(valor_orig_c, 1) * fator_total_rat, "principalCorrigido")
    correcao_c = principal_corr_c - valor_orig_c
    principal_rat = Fraction(principal_corr_c, 1)

    juros_pre_c = round_half_up_safe_int(principal_rat * (juros_pre_acum_rat / _FRAC_CEM), "jurosPreLei14905")
    juros_pos_c = round_half_up_safe_int(principal_rat * (juros_pos_acum_rat / _FRAC_CEM), "jurosPosLei14905")
    juros_total_c = juros_pre_c + juros_pos_c
    multa_rat = to_rat(multa_efetiva, "multaPct")
    multa_c = round_half_up_safe_int(principal_rat * (multa_rat / _FRAC_CEM), "multa")
    total_c = principal_corr_c + juros_total_c + multa_c
    if total_c > MAX_SAFE_INTEGER or total_c < -MAX_SAFE_INTEGER:
        raise ValueError("totalAtualizado excede o limite seguro de centavos inteiros.")

    return {
        "corteLegal": {
            "ultimoDiaPreLei14905": ULTIMO_DIA_PRE_LEI_14905,
            "inicioVigenciaLei14905": DATA_CORTE_LEI_14905,
            "houveSplitTransicao": dias_pre > 0 and dias_pos > 0,
            "regimePreLei14905": regime_pre_lei_14905,
            "notaRegimePreLei14905": (
                "Regime legal civil pre-Lei 14.905 conforme STJ Tema 1.368 (SELIC simples sem cumulacao de correcao monetaria)."
                if regime_pre_lei_14905 == "selic_tema_1368"
                else 'Regime pre-Lei 14.905 configurado por titulo judicial, contrato ou norma especial; para juros legais civis sem taxa pactuada antes de 30/08/2024, utilize regimePreLei14905="selic_tema_1368" (STJ Tema 1.368).'
            ),
            "fundamento": "Lei 14.905/2024 (arts. 389 par. unico e 406 pars. 1o a 3o CC) e Resolucao CMN 5.171/2024",
        },
        "periodo": {
            "dataInicial": inicio_iso,
            "dataFinal": fim_iso,
            "dataInicioJuros": juros_iso,
            "convencaoDias": convencao_dias,
            "diasPreLei14905": dias_pre,
            "diasPosLei14905": dias_pos,
            "pisoZeroTaxaLegalAcionadoVezes": piso_count,
        },
        "resumoBrl": {
            "valorOriginal": centavos_para_brl(valor_orig_c),
            "correcaoMonetaria": centavos_para_brl(correcao_c),
            "principalCorrigido": centavos_para_brl(principal_corr_c),
            "jurosPreLei14905": centavos_para_brl(juros_pre_c),
            "jurosPosLei14905": centavos_para_brl(juros_pos_c),
            "jurosTotal": centavos_para_brl(juros_total_c),
            "multaPct": multa_efetiva,
            "multaFundamento": (
                "Codigo Civil, art. 1.336, par. 1o (multa moratoria de 2%)"
                if (multa_efetiva == MULTA_ART_1336_CC_PCT and aplicar_multa_1336)
                else ("Multa moratoria configurada pelo solicitante" if multa_efetiva > 0 else None)
            ),
            "multa": centavos_para_brl(multa_c),
            "totalAtualizado": centavos_para_brl(total_c),
        },
        "centavos": {
            "valorOriginal": valor_orig_c,
            "correcaoMonetaria": correcao_c,
            "principalCorrigido": principal_corr_c,
            "jurosPreLei14905": juros_pre_c,
            "jurosPosLei14905": juros_pos_c,
            "jurosTotal": juros_total_c,
            "multa": multa_c,
            "totalAtualizado": total_c,
        },
        "fatores": {
            "correcaoPre": round6_rat(fator_pre_rat),
            "correcaoPos": round6_rat(fator_pos_rat),
            "correcaoTotal": round6_rat(fator_total_rat),
            "jurosPreAcumuladoPct": round6_rat(juros_pre_acum_rat),
            "jurosPosAcumuladoPct": round6_rat(juros_pos_acum_rat),
        },
        "memoriaMensal": memoria,
    }
