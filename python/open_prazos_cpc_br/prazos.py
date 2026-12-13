"""Motor de prazos processuais brasileiros (CPC, CLT, Juizados e renuncia art. 112 CPC)."""

from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Any

from ._rational import UNSET, validar_booleano_estrito

ISO_DATA_RE = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")

REGIMES_PRAZO = (
    "cpc_dias_uteis",
    "clt_dias_uteis",
    "fonaje_juizados",
    "dias_corridos",
)


def parse_iso_date(iso: Any, campo: str = "data") -> date:
    if not isinstance(iso, str):
        raise ValueError(f"{campo} deve ser uma string YYYY-MM-DD.")
    m = ISO_DATA_RE.fullmatch(iso)
    if not m:
        raise ValueError(f"{campo} deve seguir o formato YYYY-MM-DD.")
    ano, mes, dia = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if ano < 1583 or ano > 9999:
        raise ValueError(f"{campo} fora do intervalo gregoriano suportado (1583 a 9999).")
    try:
        return date(ano, mes, dia)
    except ValueError as exc:
        raise ValueError(f"{campo} representa uma data civil inexistente.") from exc


def add_days_iso(iso: str, delta_days: int) -> str:
    if isinstance(delta_days, bool) or not isinstance(delta_days, int):
        raise ValueError("delta_days deve ser um inteiro.")
    base = parse_iso_date(iso, "data")
    try:
        resultante = base + timedelta(days=delta_days)
    except OverflowError as exc:
        raise ValueError("Data resultante fora do intervalo gregoriano suportado (1583 a 9999).") from exc
    if resultante.year < 1583 or resultante.year > 9999:
        raise ValueError("Data resultante fora do intervalo gregoriano suportado (1583 a 9999).")
    return resultante.isoformat()


def diff_days_iso(inicio_iso: str, fim_iso: str) -> int:
    return (parse_iso_date(fim_iso, "fim") - parse_iso_date(inicio_iso, "inicio")).days


def pascoa_gregoriana(ano: int) -> str:
    if isinstance(ano, bool) or not isinstance(ano, int) or ano < 1583 or ano > 9999:
        raise ValueError("ano deve ser um inteiro entre 1583 e 9999.")
    a = ano % 19
    b = ano // 100
    c = ano % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    el = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * el) // 451
    mes = (h + el - 7 * m + 114) // 31
    dia = ((h + el - 7 * m + 114) % 31) + 1
    return date(ano, mes, dia).isoformat()


def feriados_nacionais_ano(ano: int, incluir_datas_moveis: Any = UNSET) -> list[dict[str, str]]:
    usar_moveis = validar_booleano_estrito(incluir_datas_moveis, "incluirDatasMoveis", True)
    pascoa = pascoa_gregoriana(ano)
    itens = [
        (f"{ano:04d}-01-01", "Confraternizacao Universal (Lei 662/1949)", "feriado_nacional_fixo"),
        (f"{ano:04d}-04-21", "Tiradentes (Lei 662/1949)", "feriado_nacional_fixo"),
        (f"{ano:04d}-05-01", "Dia do Trabalho (Lei 662/1949)", "feriado_nacional_fixo"),
        (f"{ano:04d}-09-07", "Independencia do Brasil (Lei 662/1949)", "feriado_nacional_fixo"),
        (f"{ano:04d}-10-12", "Nossa Senhora Aparecida (Lei 6.802/1980)", "feriado_nacional_fixo"),
        (f"{ano:04d}-11-02", "Finados (Lei 662/1949)", "feriado_nacional_fixo"),
        (f"{ano:04d}-11-15", "Proclamacao da Republica (Lei 662/1949)", "feriado_nacional_fixo"),
        (f"{ano:04d}-12-25", "Natal (Lei 662/1949)", "feriado_nacional_fixo"),
    ]
    if ano >= 2024:
        itens.append(
            (
                f"{ano:04d}-11-20",
                "Dia Nacional de Zumbi e da Consciencia Negra (Lei 14.759/2023)",
                "feriado_nacional_fixo",
            )
        )
    if usar_moveis:
        itens.extend(
            [
                (add_days_iso(pascoa, -48), "Segunda-feira de Carnaval", "data_movel_adotada"),
                (add_days_iso(pascoa, -47), "Terca-feira de Carnaval", "data_movel_adotada"),
                (add_days_iso(pascoa, -2), "Sexta-feira da Paixao", "data_movel_adotada"),
                (add_days_iso(pascoa, 60), "Corpus Christi", "data_movel_adotada"),
            ]
        )
    itens.sort(key=lambda row: row[0])
    return [{"data": d, "nome": n, "tipo": t} for d, n, t in itens]


def _eh_recesso_forense(dt: date) -> bool:
    return (dt.month == 12 and dt.day >= 20) or (dt.month == 1 and dt.day <= 20)


def _normalizar_lista_datas(lista: Any, campo: str) -> list[str]:
    if not isinstance(lista, list) or len(lista) > 1000:
        raise ValueError(f"{campo} deve ser uma lista com ate 1000 datas YYYY-MM-DD.")
    return sorted({parse_iso_date(x, f"{campo}[{i}]").isoformat() for i, x in enumerate(lista)})


def _expandir_suspensoes(suspensoes_locais: list[dict[str, Any]]) -> dict[str, str]:
    if not isinstance(suspensoes_locais, list):
        raise ValueError("suspensoesLocais deve ser uma lista de intervalos.")
    if len(suspensoes_locais) > 200:
        raise ValueError("suspensoesLocais aceita no maximo 200 intervalos.")
    mapa: dict[str, str] = {}
    for idx, item in enumerate(suspensoes_locais):
        if not isinstance(item, dict):
            raise ValueError(f"suspensoesLocais[{idx}] deve ser um objeto com inicio e fim.")
        inicio = parse_iso_date(item.get("inicio"), f"suspensoesLocais[{idx}].inicio")
        fim = parse_iso_date(item.get("fim"), f"suspensoesLocais[{idx}].fim")
        span = (fim - inicio).days
        if span < 0:
            raise ValueError(f"suspensoesLocais[{idx}] possui fim anterior ao inicio.")
        if span + 1 > 366:
            raise ValueError(f"suspensoesLocais[{idx}] excede o limite de 366 dias por intervalo.")
        motivo_raw = item.get("motivo")
        motivo = motivo_raw.strip() if isinstance(motivo_raw, str) and motivo_raw.strip() else "suspensao_local_informada"
        for d in range(span + 1):
            iso = (inicio + timedelta(days=d)).isoformat()
            mapa.setdefault(iso, motivo)
    return mapa


def _adicionar_feriados_ano(mapa: dict[str, list[str]], ano: int, incluir_datas_moveis: bool) -> None:
    for item in feriados_nacionais_ano(ano, incluir_datas_moveis=incluir_datas_moveis):
        mapa.setdefault(item["data"], []).append(f"{item['tipo']}: {item['nome']}")


def _classificar_impedimentos(
    iso: str,
    dt: date,
    feriados_mapa: dict[str, list[str]],
    feriados_locais_set: set[str],
    suspensoes_mapa: dict[str, str],
    aplicar_recesso: bool,
    regime: str,
) -> list[str]:
    motivos: list[str] = []
    wd = dt.weekday()
    if wd == 6:
        motivos.append("domingo")
    if wd == 5:
        motivos.append("sabado")
    if aplicar_recesso and _eh_recesso_forense(dt):
        if regime == "clt_dias_uteis":
            motivos.append("recesso_forense_art_775a_clt")
        else:
            motivos.append("recesso_forense_art_220_cpc")
    if iso in feriados_mapa:
        motivos.extend(feriados_mapa[iso])
    if iso in feriados_locais_set:
        motivos.append("feriado_local_informado")
    if iso in suspensoes_mapa:
        motivos.append(f"suspensao_local: {suspensoes_mapa[iso]}")
    return motivos


def _avancar_um_dia(cursor: date) -> date:
    try:
        prox = cursor + timedelta(days=1)
    except OverflowError as exc:
        raise ValueError("Data resultante fora do intervalo gregoriano suportado (1583 a 9999).") from exc
    if prox.year < 1583 or prox.year > 9999:
        raise ValueError("Data resultante fora do intervalo gregoriano suportado (1583 a 9999).")
    return prox


def calcular_prazo_processual(
    *,
    data_inicio: str,
    dias: int,
    regime: str = "cpc_dias_uteis",
    feriados_locais: list[str] | None = None,
    suspensoes_locais: list[dict[str, Any]] | None = None,
    expedientes_reduzidos: list[str] | None = None,
    considerar_datas_moveis: Any = UNSET,
    considerar_recesso: Any = UNSET,
    prorrogar_vencimento: Any = UNSET,
) -> dict[str, Any]:
    if regime not in REGIMES_PRAZO:
        raise ValueError(f"regime invalido. Use um de: {', '.join(REGIMES_PRAZO)}.")
    if isinstance(dias, bool) or not isinstance(dias, int) or dias < 1 or dias > 3660:
        raise ValueError("dias deve ser um inteiro entre 1 e 3660.")

    feriados_norm = _normalizar_lista_datas(
        feriados_locais if feriados_locais is not None else [], "feriadosLocais"
    )
    expedientes_norm = _normalizar_lista_datas(
        expedientes_reduzidos if expedientes_reduzidos is not None else [], "expedientesReduzidos"
    )
    feriados_set = set(feriados_norm)
    expedientes_set = set(expedientes_norm)
    suspensoes_mapa = _expandir_suspensoes(suspensoes_locais if suspensoes_locais is not None else [])

    inicio_dt = parse_iso_date(data_inicio, "dataInicio")
    inicio_iso = inicio_dt.isoformat()
    eh_dias_uteis = regime != "dias_corridos"
    usar_moveis = validar_booleano_estrito(considerar_datas_moveis, "considerarDatasMoveis", eh_dias_uteis)
    aplicar_recesso = validar_booleano_estrito(considerar_recesso, "considerarRecesso", eh_dias_uteis)
    aplicar_prorrogacao = validar_booleano_estrito(prorrogar_vencimento, "prorrogarVencimento", True)

    anos: set[int] = set()
    feriados_mapa: dict[str, list[str]] = {}

    def garantir_ano(ano: int) -> None:
        if ano < 1583 or ano > 9999:
            raise ValueError("Data resultante fora do intervalo gregoriano suportado (1583 a 9999).")
        if ano not in anos:
            anos.add(ano)
            _adicionar_feriados_ano(feriados_mapa, ano, usar_moveis)

    garantir_ano(inicio_dt.year)

    memoria: list[dict[str, Any]] = [
        {"data": inicio_iso, "acao": "excluido_inicio", "acumulado": 0, "motivos": ["dia_do_comeco"]}
    ]
    cursor = inicio_dt
    acumulado = 0
    vencimento_antes = None
    prorrogado = False
    passos = 0

    while acumulado < dias:
        passos += 1
        if passos > 10_000:
            raise ValueError("Limite maximo de iteracao de calendario atingido.")
        cursor = _avancar_um_dia(cursor)
        iso = cursor.isoformat()
        garantir_ano(cursor.year)
        motivos = _classificar_impedimentos(
            iso, cursor, feriados_mapa, feriados_set, suspensoes_mapa, aplicar_recesso, regime
        )
        eh_expediente_reduzido = iso in expedientes_set

        if eh_dias_uteis:
            if motivos:
                memoria.append({"data": iso, "acao": "ignorado", "acumulado": acumulado, "motivos": motivos})
            elif eh_expediente_reduzido and acumulado == 0 and aplicar_prorrogacao:
                memoria.append(
                    {
                        "data": iso,
                        "acao": "prorrogacao_comeco",
                        "acumulado": acumulado,
                        "motivos": ["expediente_reduzido_art_224_par_1_comeco"],
                    }
                )
            elif eh_expediente_reduzido and acumulado + 1 == dias and aplicar_prorrogacao:
                acumulado += 1
                vencimento_antes = iso
                prorrogado = True
                memoria.append(
                    {
                        "data": iso,
                        "acao": "prorrogacao",
                        "acumulado": acumulado,
                        "motivos": ["expediente_reduzido_art_224_par_1_vencimento"],
                    }
                )
                while True:
                    passos += 1
                    if passos > 10_000:
                        raise ValueError("Limite maximo de prorrogacao de calendario atingido.")
                    cursor = _avancar_um_dia(cursor)
                    prox_iso = cursor.isoformat()
                    garantir_ano(cursor.year)
                    prox_motivos = _classificar_impedimentos(
                        prox_iso, cursor, feriados_mapa, feriados_set, suspensoes_mapa, aplicar_recesso, regime
                    )
                    if prox_iso in expedientes_set:
                        prox_motivos.append("expediente_reduzido_art_224_par_1_vencimento")
                    if prox_motivos:
                        memoria.append({"data": prox_iso, "acao": "prorrogacao", "acumulado": acumulado, "motivos": prox_motivos})
                    else:
                        memoria.append({"data": prox_iso, "acao": "vencimento_prorrogado", "acumulado": acumulado, "motivos": []})
                        break
            else:
                acumulado += 1
                motivos_dia = ["expediente_reduzido_art_224_par_1_intermediario"] if eh_expediente_reduzido else []
                memoria.append({"data": iso, "acao": "contado", "acumulado": acumulado, "motivos": motivos_dia})
                if acumulado == dias:
                    vencimento_antes = iso
        else:
            acumulado += 1
            if acumulado < dias:
                motivos_dia = [*motivos, "expediente_reduzido_art_224_par_1_intermediario"] if eh_expediente_reduzido else motivos
                memoria.append({"data": iso, "acao": "contado", "acumulado": acumulado, "motivos": motivos_dia})
            else:
                vencimento_antes = iso
                motivos_fim = [*motivos, "expediente_reduzido_art_224_par_1_vencimento"] if eh_expediente_reduzido else motivos
                if aplicar_prorrogacao and motivos_fim:
                    prorrogado = True
                    memoria.append({"data": iso, "acao": "prorrogacao", "acumulado": acumulado, "motivos": motivos_fim})
                    while True:
                        passos += 1
                        if passos > 10_000:
                            raise ValueError("Limite maximo de prorrogacao de calendario atingido.")
                        cursor = _avancar_um_dia(cursor)
                        prox_iso = cursor.isoformat()
                        garantir_ano(cursor.year)
                        prox_motivos = _classificar_impedimentos(
                            prox_iso, cursor, feriados_mapa, feriados_set, suspensoes_mapa, aplicar_recesso, regime
                        )
                        if prox_iso in expedientes_set:
                            prox_motivos.append("expediente_reduzido_art_224_par_1_vencimento")
                        if prox_motivos:
                            memoria.append({"data": prox_iso, "acao": "prorrogacao", "acumulado": acumulado, "motivos": prox_motivos})
                        else:
                            memoria.append({"data": prox_iso, "acao": "vencimento_prorrogado", "acumulado": acumulado, "motivos": []})
                            break
                else:
                    motivos_sem = [*motivos, "expediente_reduzido_art_224_par_1_intermediario"] if eh_expediente_reduzido else motivos
                    memoria.append({"data": iso, "acao": "contado", "acumulado": acumulado, "motivos": motivos_sem})

    fundamentos = {
        "cpc_dias_uteis": "CPC, arts. 219, 220 e 224 (dias uteis e recesso 20/12 a 20/01)",
        "clt_dias_uteis": "CLT, arts. 775 e 775-A (dias uteis na Justica do Trabalho e recesso 20/12 a 20/01)",
        "fonaje_juizados": "Lei 9.099/1995, art. 12-A (dias uteis nos Juizados Especiais)",
        "dias_corridos": "Codigo Civil, art. 132 (dias corridos com prorrogacao configuravel)",
    }

    return {
        "regime": regime,
        "fundamento": fundamentos[regime],
        "dataInicio": inicio_iso,
        "dias": dias,
        "vencimentoAntesDaProrrogacao": vencimento_antes,
        "vencimento": memoria[-1]["data"],
        "prorrogado": prorrogado,
        "parametros": {
            "considerarDatasMoveis": usar_moveis,
            "considerarRecesso": aplicar_recesso,
            "prorrogarVencimento": aplicar_prorrogacao,
            "feriadosLocais": feriados_norm,
            "expedientesReduzidos": expedientes_norm,
            "totalDiasSuspensaoLocal": len(suspensoes_mapa),
        },
        "memoriaCalculo": memoria,
    }


def calcular_renuncia_mandato(
    *,
    data_juntada_nos_autos: str,
    data_notificacao_cliente: str | None = None,
    data_substituicao_patrono: str | None = None,
    outro_patrono_permanece: Any = UNSET,
    dias: int = 10,
    feriados_locais: list[str] | None = None,
    suspensoes_locais: list[dict[str, Any]] | None = None,
    expedientes_reduzidos: list[str] | None = None,
    considerar_datas_moveis: Any = UNSET,
) -> dict[str, Any]:
    usar_moveis = validar_booleano_estrito(considerar_datas_moveis, "considerarDatasMoveis", True)
    permanece_outro = validar_booleano_estrito(outro_patrono_permanece, "outroPatronoPermanece", False)
    juntada_iso = parse_iso_date(data_juntada_nos_autos, "dataJuntadaNosAutos").isoformat()

    notif_iso = None
    diff_notif = None
    if data_notificacao_cliente is not None:
        notif_iso = parse_iso_date(data_notificacao_cliente, "dataNotificacaoCliente").isoformat()
        diff_notif = diff_days_iso(notif_iso, juntada_iso)
        if diff_notif < 0:
            raise ValueError("dataNotificacaoCliente nao pode ser posterior a dataJuntadaNosAutos.")

    subst_iso = None
    if data_substituicao_patrono is not None:
        subst_iso = parse_iso_date(data_substituicao_patrono, "dataSubstituicaoPatrono").isoformat()

    corridos = calcular_prazo_processual(
        data_inicio=juntada_iso,
        dias=dias,
        regime="dias_corridos",
        feriados_locais=feriados_locais,
        suspensoes_locais=suspensoes_locais,
        expedientes_reduzidos=expedientes_reduzidos,
        considerar_datas_moveis=usar_moveis,
        considerar_recesso=False,
        prorrogar_vencimento=True,
    )
    uteis = calcular_prazo_processual(
        data_inicio=juntada_iso,
        dias=dias,
        regime="cpc_dias_uteis",
        feriados_locais=feriados_locais,
        suspensoes_locais=suspensoes_locais,
        expedientes_reduzidos=expedientes_reduzidos,
        considerar_datas_moveis=usar_moveis,
        considerar_recesso=True,
        prorrogar_vencimento=True,
    )

    notif_corridos = None
    notif_uteis = None
    if notif_iso is not None:
        notif_corridos = calcular_prazo_processual(
            data_inicio=notif_iso,
            dias=dias,
            regime="dias_corridos",
            feriados_locais=feriados_locais,
            suspensoes_locais=suspensoes_locais,
            expedientes_reduzidos=expedientes_reduzidos,
            considerar_datas_moveis=usar_moveis,
            considerar_recesso=False,
            prorrogar_vencimento=True,
        )
        notif_uteis = calcular_prazo_processual(
            data_inicio=notif_iso,
            dias=dias,
            regime="cpc_dias_uteis",
            feriados_locais=feriados_locais,
            suspensoes_locais=suspensoes_locais,
            expedientes_reduzidos=expedientes_reduzidos,
            considerar_datas_moveis=usar_moveis,
            considerar_recesso=True,
            prorrogar_vencimento=True,
        )

    termo = uteis["vencimento"] if uteis["vencimento"] >= corridos["vencimento"] else corridos["vencimento"]
    data_cessacao = termo
    motivo_cessacao = "termo_final_defensivo_juntada"
    if permanece_outro:
        data_cessacao = notif_iso if notif_iso is not None else juntada_iso
        motivo_cessacao = "dispensa_art_112_par_2_outro_patrono_remanescente"
    elif subst_iso is not None and subst_iso < termo:
        data_cessacao = subst_iso
        motivo_cessacao = "substituicao_anterior_por_novo_patrono"

    return {
        "fundamento": "CPC, art. 112, pars. 1o e 2o; Estatuto da Advocacia (Lei 8.906/1994), art. 5o, par. 3o; CED, art. 16",
        "marcoDefensivoAdotado": "juntada_nos_autos",
        "dataJuntadaNosAutos": juntada_iso,
        "dataNotificacaoCliente": notif_iso,
        "dataSubstituicaoPatrono": subst_iso,
        "outroPatronoPermanece": permanece_outro,
        "dispensadaContinuacaoArt112Par2": permanece_outro,
        "diasEntreNotificacaoEJuntada": diff_notif,
        "dias": dias,
        "vencimentoNotificacaoCorridosProrrogado": notif_corridos["vencimento"] if notif_corridos else None,
        "vencimentoNotificacaoDiasUteis": notif_uteis["vencimento"] if notif_uteis else None,
        "vencimentoCorridosProrrogado": corridos["vencimento"],
        "vencimentoDefensivoDiasUteis": uteis["vencimento"],
        "termoFinalMaisProtetivo": termo,
        "dataEfetivaCessacao": data_cessacao,
        "motivoCessacao": motivo_cessacao,
        "alertaDefensivo": (
            "Ha outro patrono constituido na procuracao (CPC, art. 112, par. 2o), o que dispensa a notificacao e a "
            "continuacao obrigatoria pelo prazo de 10 dias, ressalvado o dever de comunicacao leal ao cliente e ao colega."
            if permanece_outro
            else (
                "O Estatuto da Advocacia (art. 5o, par. 3o) vincula os 10 dias a notificacao do cliente, enquanto a "
                "contagem a partir da juntada nos autos representa controle defensivo. Acompanhe intimacoes ate o termo "
                "final mais protetivo ou constituicao anterior de novo patrono."
            )
        ),
        "memoriaNotificacaoCorridos": notif_corridos["memoriaCalculo"] if notif_corridos else None,
        "memoriaNotificacaoDiasUteis": notif_uteis["memoriaCalculo"] if notif_uteis else None,
        "memoriaCorridos": corridos["memoriaCalculo"],
        "memoriaDiasUteis": uteis["memoriaCalculo"],
    }
