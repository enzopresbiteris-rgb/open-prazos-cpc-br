"""Motor de calculo de distrato imobiliario pela Lei 13.786/2018."""

from __future__ import annotations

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

MODALIDADES_DISTRATO = (
    "iniciativa_comprador_comum",
    "iniciativa_comprador_patrimonio_afetacao",
    "culpa_incorporadora_atraso",
)

BASES_MULTA_RESOLUCAO = (
    "valor_pago_corrigido",
    "valor_contrato",
)

TETO_RETENCAO_COMUM_PCT = 25
TETO_RETENCAO_AFETACAO_PCT = 50
PRAZO_TOLERANCIA_MAXIMO_DIAS = 180
TAXA_FRUICAO_TETO_MENSAL_PCT = 0.5
INDENIZACAO_ATRASO_MENSAL_PCT = 1.0

_FRAC_ZERO = Fraction(0, 1)
_FRAC_CEM = Fraction(100, 1)
_FRAC_TRINTA = Fraction(30, 1)


def _validar_percentual(valor: Any, campo: str, maximo: float = 100.0) -> int | float:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor) or valor < 0 or valor > maximo:
        raise ValueError(f"{campo} deve ser um numero finito entre 0 e {maximo}.")
    return normalizar_numero_json(valor)


def _validar_clausula_tolerancia_opcional(valor: Any) -> bool | None:
    if valor is UNSET:
        return None
    if not isinstance(valor, bool):
        raise ValueError("clausulaToleranciaExpressa deve ser um booleano estrito (true ou false) quando informado.")
    return valor


def _validar_dias_tolerancia(dias_tolerancia_contratual: Any) -> int:
    if (
        isinstance(dias_tolerancia_contratual, bool)
        or not isinstance(dias_tolerancia_contratual, int)
        or dias_tolerancia_contratual < 0
        or dias_tolerancia_contratual > 730
    ):
        raise ValueError("diasToleranciaContratual deve ser um inteiro entre 0 e 730.")
    return dias_tolerancia_contratual


def avaliar_tolerancia_180_dias(
    *,
    data_prevista_entrega: str,
    data_referencia: str,
    dias_tolerancia_contratual: int = PRAZO_TOLERANCIA_MAXIMO_DIAS,
    clausula_tolerancia_expressa: Any = UNSET,
) -> dict[str, Any]:
    prevista_iso = parse_iso_date(data_prevista_entrega, "dataPrevistaEntrega").isoformat()
    referencia_iso = parse_iso_date(data_referencia, "dataReferencia").isoformat()
    _validar_dias_tolerancia(dias_tolerancia_contratual)
    clausula = _validar_clausula_tolerancia_opcional(clausula_tolerancia_expressa)

    atraso_bruto = max(0, diff_days_iso(prevista_iso, referencia_iso))
    limitada_se_exp = dias_tolerancia_contratual > PRAZO_TOLERANCIA_MAXIMO_DIAS
    efetivos_se_exp = min(dias_tolerancia_contratual, PRAZO_TOLERANCIA_MAXIMO_DIAS)
    limite_se_exp = add_days_iso(prevista_iso, efetivos_se_exp)
    atraso_alem_se_exp = max(0, diff_days_iso(limite_se_exp, referencia_iso))

    cenario_com = {
        "diasToleranciaEfetivos": efetivos_se_exp,
        "toleranciaLimitadaA180Dias": limitada_se_exp,
        "dataLimiteTolerancia": limite_se_exp,
        "diasAtrasoAlemTolerancia": atraso_alem_se_exp,
        "atrasoCaracterizado": atraso_alem_se_exp > 0,
    }
    cenario_sem = {
        "diasToleranciaEfetivos": 0,
        "toleranciaLimitadaA180Dias": False,
        "dataLimiteTolerancia": prevista_iso,
        "diasAtrasoAlemTolerancia": atraso_bruto,
        "atrasoCaracterizado": atraso_bruto > 0,
    }

    alerta_clausula: str | None = None
    if clausula is True:
        status = "clausula_expressa_confirmada"
        efetivos: int | None = cenario_com["diasToleranciaEfetivos"]
        limitada = cenario_com["toleranciaLimitadaA180Dias"]
        data_limite: str | None = cenario_com["dataLimiteTolerancia"]
        atraso_alem: int | None = cenario_com["diasAtrasoAlemTolerancia"]
        atraso_caract: bool | None = cenario_com["atrasoCaracterizado"]
    elif clausula is False:
        status = "sem_clausula_expressa"
        efetivos = 0
        limitada = False
        data_limite = prevista_iso
        atraso_alem = atraso_bruto
        atraso_caract = atraso_bruto > 0
    else:
        status = "indeterminada_confirmar_clausula_expressa"
        alerta_clausula = (
            "O art. 43-A da Lei 4.591/1964 exige pactuacao expressa, clara e destacada da clausula de tolerancia "
            "de ate 180 dias. Informe clausulaToleranciaExpressa=true ou false para definicao unica; enquanto "
            "omitida, os dois cenarios constam em cenarios."
        )
        if cenario_com["atrasoCaracterizado"] == cenario_sem["atrasoCaracterizado"]:
            atraso_caract = cenario_com["atrasoCaracterizado"]
        else:
            atraso_caract = None
        efetivos = None
        limitada = limitada_se_exp
        data_limite = None
        atraso_alem = atraso_alem_se_exp if cenario_com["atrasoCaracterizado"] else None

    return {
        "fundamento": "Lei 4.591/1964, art. 43-A (incluido pela Lei 13.786/2018)",
        "dataPrevistaEntrega": prevista_iso,
        "dataReferencia": referencia_iso,
        "clausulaToleranciaExpressa": clausula,
        "statusTolerancia": status,
        "diasToleranciaContratual": dias_tolerancia_contratual,
        "diasToleranciaEfetivos": efetivos,
        "toleranciaLimitadaA180Dias": limitada,
        "dataLimiteTolerancia": data_limite,
        "diasAtrasoBruto": atraso_bruto,
        "diasAtrasoAlemTolerancia": atraso_alem,
        "atrasoCaracterizado": atraso_caract,
        "alertaClausulaTolerancia": alerta_clausula,
        "cenarios": {
            "comClausulaExpressa": cenario_com,
            "semClausulaExpressa": cenario_sem,
        },
    }


def _consolidar_parcelas(parcelas_pagas: list[dict[str, Any]] | None, valor_total_pago: float | None) -> dict[str, Any]:
    if parcelas_pagas is not None:
        if not isinstance(parcelas_pagas, list) or len(parcelas_pagas) == 0:
            raise ValueError("parcelasPagas deve ser uma lista nao vazia.")
        total_nom = 0
        total_corr = 0
        detalhes = []
        for idx, item in enumerate(parcelas_pagas):
            if not isinstance(item, dict):
                raise ValueError(f"parcelasPagas[{idx}] deve ser um objeto.")
            dt_iso = parse_iso_date(item.get("data"), f"parcelasPagas[{idx}].data").isoformat()
            nom_c = validar_valor_monetario_centavos(
                item.get("valor"), f"parcelasPagas[{idx}].valor", permitir_zero=False
            )
            fator = item.get("fatorCorrecao", 1)
            if isinstance(fator, bool) or not isinstance(fator, (int, float)) or not math.isfinite(fator) or fator <= 0 or fator > 100:
                raise ValueError(f"parcelasPagas[{idx}].fatorCorrecao deve ser finito e positivo.")
            fator_rat = to_rat(fator, f"parcelasPagas[{idx}].fatorCorrecao")
            corr_c = round_half_up_safe_int(Fraction(nom_c, 1) * fator_rat, f"parcelasPagas[{idx}].valorCorrigido")
            total_nom += nom_c
            total_corr += corr_c
            if total_nom > MAX_SAFE_INTEGER or total_corr > MAX_SAFE_INTEGER:
                raise ValueError("Soma de parcelas excede o limite seguro de centavos inteiros.")
            detalhes.append(
                {
                    "indice": idx + 1,
                    "data": dt_iso,
                    "valorNominal": centavos_para_brl(nom_c),
                    "fatorCorrecao": normalizar_numero_json(fator),
                    "valorCorrigido": centavos_para_brl(corr_c),
                }
            )
        return {
            "quantidadeParcelas": len(detalhes),
            "totalNominalCentavos": total_nom,
            "totalCorrigidoCentavos": total_corr,
            "parcelas": detalhes,
        }

    if valor_total_pago is None:
        raise ValueError("Informe parcelasPagas ou valorTotalPago positivo em BRL.")
    c = validar_valor_monetario_centavos(valor_total_pago, "valorTotalPago", permitir_zero=False)
    return {
        "quantidadeParcelas": 1,
        "totalNominalCentavos": c,
        "totalCorrigidoCentavos": c,
        "parcelas": [],
    }


def calcular_distrato_lei_13786(
    *,
    modalidade: str = "iniciativa_comprador_comum",
    valor_contrato: float = 0,
    valor_contrato_atualizado: float | None = None,
    parcelas_pagas: list[dict[str, Any]] | None = None,
    valor_total_pago: float | None = None,
    percentual_retencao_contratual: float | None = None,
    aplicar_teto_como_hipotese: Any = UNSET,
    comissao_corretagem: float = 0,
    corretagem_destacada_em_contrato: Any = UNSET,
    houve_entrega_imovel: Any = UNSET,
    meses_posse: float | None = None,
    dias_posse: int | None = None,
    data_disponibilizacao_posse: str | None = None,
    data_devolucao_posse: str | None = None,
    taxa_fruicao_mensal_pct: float = TAXA_FRUICAO_TETO_MENSAL_PCT,
    encargos_posse: float = 0,
    data_prevista_entrega: str | None = None,
    data_referencia_entrega: str | None = None,
    dias_tolerancia_contratual: int = PRAZO_TOLERANCIA_MAXIMO_DIAS,
    clausula_tolerancia_expressa: Any = UNSET,
    data_desfazimento: str | None = None,
    data_habite_se: str | None = None,
    data_revenda: str | None = None,
    multa_contratual_resolucao_pct: float = 0,
    base_multa_resolucao: str = "valor_pago_corrigido",
) -> dict[str, Any]:
    if modalidade not in MODALIDADES_DISTRATO:
        raise ValueError(f"modalidade invalida. Use uma de: {', '.join(MODALIDADES_DISTRATO)}.")
    if base_multa_resolucao not in BASES_MULTA_RESOLUCAO:
        raise ValueError(f"baseMultaResolucao invalida. Use uma de: {', '.join(BASES_MULTA_RESOLUCAO)}.")

    valor_contrato_c = validar_valor_monetario_centavos(valor_contrato, "valorContrato", permitir_zero=True)
    valor_contrato_atual_c = (
        validar_valor_monetario_centavos(valor_contrato_atualizado, "valorContratoAtualizado", permitir_zero=False)
        if valor_contrato_atualizado is not None
        else None
    )
    comissao_c_in = validar_valor_monetario_centavos(comissao_corretagem, "comissaoCorretagem", permitir_zero=True)
    encargos_c_in = validar_valor_monetario_centavos(encargos_posse, "encargosPosse", permitir_zero=True)

    usar_teto_hipotese = validar_booleano_estrito(aplicar_teto_como_hipotese, "aplicarTetoComoHipotese", False)
    corretagem_destacada = validar_booleano_estrito(
        corretagem_destacada_em_contrato, "corretagemDestacadaEmContrato", True
    )
    houve_entrega = validar_booleano_estrito(houve_entrega_imovel, "houveEntregaImovel", False)
    taxa_fruicao_in = _validar_percentual(taxa_fruicao_mensal_pct, "taxaFruicaoMensalPct", 10)
    multa_resol_pct = _validar_percentual(multa_contratual_resolucao_pct, "multaContratualResolucaoPct", 100)

    _validar_dias_tolerancia(dias_tolerancia_contratual)
    clausula_tol = _validar_clausula_tolerancia_opcional(clausula_tolerancia_expressa)

    prevista_iso = (
        parse_iso_date(data_prevista_entrega, "dataPrevistaEntrega").isoformat()
        if data_prevista_entrega is not None
        else None
    )
    referencia_iso = (
        parse_iso_date(data_referencia_entrega, "dataReferenciaEntrega").isoformat()
        if data_referencia_entrega is not None
        else None
    )
    if (prevista_iso is None) != (referencia_iso is None):
        raise ValueError("Informe dataPrevistaEntrega e dataReferenciaEntrega em conjunto para analise de atraso.")

    desfazimento_iso = (
        parse_iso_date(data_desfazimento, "dataDesfazimento").isoformat()
        if data_desfazimento is not None
        else None
    )
    habite_se_iso = (
        parse_iso_date(data_habite_se, "dataHabiteSe").isoformat()
        if data_habite_se is not None
        else None
    )
    revenda_iso = (
        parse_iso_date(data_revenda, "dataRevenda").isoformat()
        if data_revenda is not None
        else None
    )

    tem_meses = meses_posse is not None
    tem_dias = dias_posse is not None
    tem_datas_posse = data_disponibilizacao_posse is not None or data_devolucao_posse is not None

    if tem_meses:
        if isinstance(meses_posse, bool) or not isinstance(meses_posse, (int, float)) or not math.isfinite(meses_posse) or meses_posse < 0 or meses_posse > 600:
            raise ValueError("mesesPosse deve ser um numero finito entre 0 e 600.")
    if tem_dias:
        if isinstance(dias_posse, bool) or not isinstance(dias_posse, int) or dias_posse < 0 or dias_posse > 18_000:
            raise ValueError("diasPosse deve ser um inteiro entre 0 e 18000.")

    disp_posse_iso: str | None = None
    dev_posse_iso: str | None = None
    if tem_datas_posse:
        if data_disponibilizacao_posse is None or data_devolucao_posse is None:
            raise ValueError("Informe dataDisponibilizacaoPosse e dataDevolucaoPosse em conjunto.")
        disp_posse_iso = parse_iso_date(data_disponibilizacao_posse, "dataDisponibilizacaoPosse").isoformat()
        dev_posse_iso = parse_iso_date(data_devolucao_posse, "dataDevolucaoPosse").isoformat()
        if dev_posse_iso < disp_posse_iso:
            raise ValueError("dataDevolucaoPosse nao pode ser anterior a dataDisponibilizacaoPosse.")

    fontes_posse_ativas = sum(
        [
            bool(tem_meses and meses_posse > 0),  # type: ignore[operator]
            bool(tem_dias and dias_posse > 0),  # type: ignore[operator]
            tem_datas_posse,
        ]
    )
    if fontes_posse_ativas > 1:
        raise ValueError("Informe apenas uma referencia de duracao de posse: datas de posse, diasPosse ou mesesPosse.")

    dias_posse_efetivos: int | None = None
    meses_fruicao_rat = _FRAC_ZERO
    if tem_datas_posse:
        dias_posse_efetivos = diff_days_iso(disp_posse_iso, dev_posse_iso)  # type: ignore[arg-type]
        meses_fruicao_rat = Fraction(dias_posse_efetivos, 30)
    elif tem_dias:
        dias_posse_efetivos = dias_posse
        meses_fruicao_rat = Fraction(dias_posse, 30)  # type: ignore[arg-type]
    elif tem_meses:
        meses_fruicao_rat = to_rat(meses_posse, "mesesPosse")

    consolidado = _consolidar_parcelas(parcelas_pagas, valor_total_pago)

    analise_atraso = None
    if prevista_iso is not None and referencia_iso is not None:
        tol_kwargs: dict[str, Any] = {
            "data_prevista_entrega": prevista_iso,
            "data_referencia": referencia_iso,
            "dias_tolerancia_contratual": dias_tolerancia_contratual,
        }
        if clausula_tol is not None:
            tol_kwargs["clausula_tolerancia_expressa"] = clausula_tol
        base_atraso = avaliar_tolerancia_180_dias(**tol_kwargs)
        if base_atraso["diasAtrasoAlemTolerancia"] is not None:
            meses_atraso_rat = Fraction(base_atraso["diasAtrasoAlemTolerancia"], 30)
            inden_c: int | None = round_half_up_safe_int(
                Fraction(consolidado["totalCorrigidoCentavos"], 1)
                * (to_rat(INDENIZACAO_ATRASO_MENSAL_PCT) / _FRAC_CEM)
                * meses_atraso_rat,
                "indenizacaoManutencaoContrato",
            )
        else:
            inden_c = None
        analise_atraso = {
            **base_atraso,
            "indenizacaoManutencaoContratoArt43APar2Brl": centavos_para_brl(inden_c) if inden_c is not None else None,
            "indenizacaoManutencaoContratoCentavos": inden_c,
            "avisoNaoCumulacaoArt43APar3": (
                "A indenizacao de 1% ao mes (art. 43-A, par. 2o) aplica-se apenas na manutencao do contrato "
                "e nao se cumula com a multa da resolucao (art. 43-A, par. 3o)."
            ),
        }

    culpa_inc = modalidade == "culpa_incorporadora_atraso"
    if culpa_inc and analise_atraso is not None:
        if analise_atraso["atrasoCaracterizado"] is False:
            raise ValueError(
                "Modalidade culpa_incorporadora_atraso incompativel com os fatos informados: "
                "o atraso nao superou o prazo de tolerancia aplicavel (art. 43-A da Lei 4.591/1964)."
            )
        if analise_atraso["atrasoCaracterizado"] is None:
            raise ValueError(
                "Modalidade culpa_incorporadora_atraso exige confirmar clausulaToleranciaExpressa "
                "(true ou false) quando a referencia esta dentro do periodo de 180 dias (art. 43-A da Lei 4.591/1964)."
            )

    teto_legal = (
        TETO_RETENCAO_AFETACAO_PCT
        if modalidade == "iniciativa_comprador_patrimonio_afetacao"
        else (TETO_RETENCAO_COMUM_PCT if modalidade == "iniciativa_comprador_comum" else 0)
    )

    alerta_retencao: str | None = None
    if percentual_retencao_contratual is not None:
        solicitado = _validar_percentual(percentual_retencao_contratual, "percentualRetencaoContratual", 100)
        if culpa_inc:
            origem_retencao = "afastado_culpa_incorporadora"
        else:
            origem_retencao = "contratual_limitado_ao_teto" if solicitado > teto_legal else "contratual"
    elif culpa_inc:
        solicitado = 0
        origem_retencao = "afastado_culpa_incorporadora"
    elif usar_teto_hipotese:
        solicitado = teto_legal
        origem_retencao = "hipotese_teto_legal"
    else:
        solicitado = 0
        origem_retencao = "ausente_sem_clausula_contratual"
        alerta_retencao = (
            "Nenhuma pena convencional foi informada em percentualRetencaoContratual. Os tetos de 25% e 50% "
            "do art. 67-A sao limites maximos e exigem previsao contratual expressa; para simular o teto maximo "
            "como hipotese, informe aplicarTetoComoHipotese=true."
        )

    limitada_teto = solicitado > teto_legal
    aplicado = normalizar_numero_json(min(solicitado, teto_legal))

    corretagem_c = comissao_c_in if (not culpa_inc and corretagem_destacada) else 0
    base_ret_c = max(0, consolidado["totalCorrigidoCentavos"] - corretagem_c)
    ret_pena_c = (
        0
        if culpa_inc
        else round_half_up_safe_int(
            Fraction(base_ret_c, 1) * (to_rat(aplicado) / _FRAC_CEM),
            "retencaoPenaConvencional",
        )
    )

    fruicao_lim = taxa_fruicao_in > TAXA_FRUICAO_TETO_MENSAL_PCT
    taxa_fruicao_ef = normalizar_numero_json(min(taxa_fruicao_in, TAXA_FRUICAO_TETO_MENSAL_PCT))
    base_contrato_c = valor_contrato_atual_c if valor_contrato_atual_c is not None else valor_contrato_c
    base_contrato_origem = "valor_contrato_atualizado" if valor_contrato_atual_c is not None else "valor_contrato"

    if not culpa_inc and houve_entrega and meses_fruicao_rat > 0 and base_contrato_c <= 0:
        raise ValueError("valorContrato ou valorContratoAtualizado positivo e obrigatorio para calcular taxa de fruicao.")
    fruicao_c = (
        round_half_up_safe_int(
            Fraction(base_contrato_c, 1) * (to_rat(taxa_fruicao_ef) / _FRAC_CEM) * meses_fruicao_rat,
            "taxaFruicao",
        )
        if (not culpa_inc and houve_entrega and meses_fruicao_rat > 0)
        else 0
    )
    encargos_c = encargos_c_in if (not culpa_inc and houve_entrega) else 0

    ded_ord_brutas_c = corretagem_c + ret_pena_c + encargos_c
    ded_ord_lim_c = min(ded_ord_brutas_c, consolidado["totalCorrigidoCentavos"])
    ded_ord_exc_desc_c = ded_ord_brutas_c - ded_ord_lim_c

    saldo_apos_ord_c = consolidado["totalCorrigidoCentavos"] - ded_ord_lim_c
    fruicao_comp_c = min(fruicao_c, saldo_apos_ord_c)
    devolucao_c = saldo_apos_ord_c - fruicao_comp_c
    saldo_exc_fruicao_c = fruicao_c - fruicao_comp_c
    total_ded_comp_c = ded_ord_lim_c + fruicao_comp_c

    multa_resol_c = 0
    if culpa_inc and multa_resol_pct > 0:
        base_multa_c = (
            (valor_contrato_atual_c if valor_contrato_atual_c is not None else valor_contrato_c)
            if base_multa_resolucao == "valor_contrato"
            else consolidado["totalCorrigidoCentavos"]
        )
        if base_multa_resolucao == "valor_contrato" and base_multa_c <= 0:
            raise ValueError(
                'valorContrato ou valorContratoAtualizado positivo e obrigatorio quando baseMultaResolucao="valor_contrato".'
            )
        multa_resol_c = round_half_up_safe_int(
            Fraction(base_multa_c, 1) * (to_rat(multa_resol_pct) / _FRAC_CEM),
            "multaResolucaoIncorporadora",
        )
    total_devido_resol_c = devolucao_c + multa_resol_c

    if culpa_inc:
        prazo_rest = {
            "dias": 60,
            "marco": "dias corridos em parcela unica a contar da resolucao",
            "fundamento": "Lei 4.591/1964, art. 43-A, par. 1o e Sumula 543/STJ",
            "antecipadoPorRevenda": False,
            "dataDesfazimento": desfazimento_iso,
            "dataHabiteSe": habite_se_iso,
            "dataRevenda": revenda_iso,
            "dataLimiteRestituicao": add_days_iso(desfazimento_iso, 60) if desfazimento_iso is not None else None,
        }
    elif modalidade == "iniciativa_comprador_patrimonio_afetacao":
        lim_hab = add_days_iso(habite_se_iso, 30) if habite_se_iso is not None else None
        lim_rev = add_days_iso(revenda_iso, 30) if revenda_iso is not None else None
        antecipa = lim_rev is not None and (lim_hab is None or lim_rev < lim_hab)
        prazo_rest = (
            {
                "dias": 30,
                "marco": "dias corridos a contar da revenda antecipada da unidade",
                "fundamento": "Lei 4.591/1964, art. 67-A, pars. 7o e 8o (revenda antecipada)",
                "antecipadoPorRevenda": True,
                "dataDesfazimento": desfazimento_iso,
                "dataHabiteSe": habite_se_iso,
                "dataRevenda": revenda_iso,
                "dataLimiteRestituicao": lim_rev,
            }
            if antecipa
            else {
                "dias": 30,
                "marco": "dias apos a expedicao do habite-se ou documento equivalente",
                "fundamento": "Lei 4.591/1964, art. 67-A, par. 5o (patrimonio de afetacao)",
                "antecipadoPorRevenda": False,
                "dataDesfazimento": desfazimento_iso,
                "dataHabiteSe": habite_se_iso,
                "dataRevenda": revenda_iso,
                "dataLimiteRestituicao": lim_hab,
            }
        )
    else:
        lim_desf = add_days_iso(desfazimento_iso, 180) if desfazimento_iso is not None else None
        lim_rev = add_days_iso(revenda_iso, 30) if revenda_iso is not None else None
        antecipa = lim_rev is not None and (lim_desf is None or lim_rev < lim_desf)
        prazo_rest = (
            {
                "dias": 30,
                "marco": "dias corridos a contar da revenda antecipada da unidade",
                "fundamento": "Lei 4.591/1964, art. 67-A, pars. 7o e 8o (revenda antecipada)",
                "antecipadoPorRevenda": True,
                "dataDesfazimento": desfazimento_iso,
                "dataHabiteSe": habite_se_iso,
                "dataRevenda": revenda_iso,
                "dataLimiteRestituicao": lim_rev,
            }
            if antecipa
            else {
                "dias": 180,
                "marco": "dias corridos a contar da data do desfazimento do contrato",
                "fundamento": "Lei 4.591/1964, art. 67-A, par. 6o",
                "antecipadoPorRevenda": False,
                "dataDesfazimento": desfazimento_iso,
                "dataHabiteSe": habite_se_iso,
                "dataRevenda": revenda_iso,
                "dataLimiteRestituicao": lim_desf,
            }
        )

    return {
        "modalidade": modalidade,
        "fundamento": "Lei 13.786/2018 (arts. 43-A e 67-A da Lei 4.591/1964) e Sumula 543/STJ",
        "retencao": {
            "tetoLegalPct": teto_legal,
            "percentualSolicitadoPct": solicitado,
            "percentualAplicadoPct": aplicado,
            "origemPercentualRetencao": origem_retencao,
            "retencaoLimitadaPeloTetoLegal": limitada_teto,
            "fruicaoLimitadaAoTeto": fruicao_lim,
            "alertaRetencao": alerta_retencao,
        },
        "fruicaoDetalhe": {
            "baseValorContratoBrl": centavos_para_brl(base_contrato_c),
            "baseOrigem": base_contrato_origem,
            "dataDisponibilizacaoPosse": disp_posse_iso,
            "dataDevolucaoPosse": dev_posse_iso,
            "diasPosse": dias_posse_efetivos,
            "mesesEquivalentes": round6_rat(meses_fruicao_rat),
            "taxaMensalAplicadaPct": taxa_fruicao_ef if (not culpa_inc and houve_entrega and meses_fruicao_rat > 0) else 0,
            "convencaoDiaria": "pro_rata_30_dias",
        },
        "resumoBrl": {
            "totalPagoNominal": centavos_para_brl(consolidado["totalNominalCentavos"]),
            "totalPagoCorrigido": centavos_para_brl(consolidado["totalCorrigidoCentavos"]),
            "corretagemDeduzida": centavos_para_brl(corretagem_c),
            "baseCalculoPenaConvencional": centavos_para_brl(base_ret_c),
            "retencaoPenaConvencional": centavos_para_brl(ret_pena_c),
            "taxaFruicao": centavos_para_brl(fruicao_c),
            "encargosPosseDeduzidos": centavos_para_brl(encargos_c),
            "deducoesOrdinariasLimitadas": centavos_para_brl(ded_ord_lim_c),
            "deducoesOrdinariasExcedentesDescartadas": centavos_para_brl(ded_ord_exc_desc_c),
            "totalDeducoes": centavos_para_brl(total_ded_comp_c),
            "valorDevolucao": centavos_para_brl(devolucao_c),
            "saldoExcedenteFruicao": centavos_para_brl(saldo_exc_fruicao_c),
            "saldoNaoCoberto": centavos_para_brl(saldo_exc_fruicao_c),
            "multaResolucaoIncorporadora": centavos_para_brl(multa_resol_c),
            "totalDevidoAoCompradorNaResolucao": centavos_para_brl(total_devido_resol_c),
        },
        "centavos": {
            "totalPagoNominal": consolidado["totalNominalCentavos"],
            "totalPagoCorrigido": consolidado["totalCorrigidoCentavos"],
            "corretagemDeduzida": corretagem_c,
            "baseCalculoPenaConvencional": base_ret_c,
            "retencaoPenaConvencional": ret_pena_c,
            "taxaFruicao": fruicao_c,
            "encargosPosseDeduzidos": encargos_c,
            "deducoesOrdinariasLimitadas": ded_ord_lim_c,
            "deducoesOrdinariasExcedentesDescartadas": ded_ord_exc_desc_c,
            "totalDeducoes": total_ded_comp_c,
            "valorDevolucao": devolucao_c,
            "saldoExcedenteFruicao": saldo_exc_fruicao_c,
            "saldoNaoCoberto": saldo_exc_fruicao_c,
            "multaResolucaoIncorporadora": multa_resol_c,
            "totalDevidoAoCompradorNaResolucao": total_devido_resol_c,
        },
        "prazoRestituicao": prazo_rest,
        "analiseAtraso": analise_atraso,
        "quantidadeParcelas": consolidado["quantidadeParcelas"],
        "parcelas": consolidado["parcelas"],
    }
