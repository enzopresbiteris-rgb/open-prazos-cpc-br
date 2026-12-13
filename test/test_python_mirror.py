from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))

from open_prazos_cpc_br import (  # noqa: E402
    add_days_iso,
    avaliar_tolerancia_180_dias,
    calcular_atualizacao_lei_14905,
    calcular_distrato_lei_13786,
    calcular_prazo_processual,
    calcular_renuncia_mandato,
    calcular_taxa_legal_mensal,
    feriados_nacionais_ano,
    pascoa_gregoriana,
)

CLI = ROOT / "bin" / "cli.mjs"


def canon(obj: dict) -> str:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def run_node_cli(args: list[str]) -> dict:
    node = shutil.which("node")
    assert node is not None, "Node.js 22+ obrigatorio para testes de paridade."
    proc = subprocess.run(
        [node, str(CLI), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout)


@pytest.mark.parametrize(
    ("ano", "esperado"),
    [(2025, "2025-04-20"), (2026, "2026-04-05"), (2027, "2027-03-28")],
)
def test_pascoa_gregoriana_2025_2027(ano: int, esperado: str) -> None:
    assert pascoa_gregoriana(ano) == esperado


def test_feriados_nacionais_incluem_20_novembro_a_partir_2024() -> None:
    d2023 = {f["data"] for f in feriados_nacionais_ano(2023)}
    d2025 = {f["data"] for f in feriados_nacionais_ano(2025)}
    assert "2023-11-20" not in d2023
    assert "2025-11-20" in d2025


@pytest.mark.parametrize(
    ("regime", "inicio", "dias", "esperado"),
    [
        ("cpc_dias_uteis", "2026-12-15", 15, "2027-02-05"),
        ("clt_dias_uteis", "2026-06-03", 8, "2026-06-16"),
        ("fonaje_juizados", "2026-06-03", 10, "2026-06-18"),
        ("dias_corridos", "2026-03-04", 3, "2026-03-09"),
    ],
)
def test_paridade_node_python_prazos(regime: str, inicio: str, dias: int, esperado: str) -> None:
    py_res = calcular_prazo_processual(data_inicio=inicio, dias=dias, regime=regime)
    node_res = run_node_cli(["prazo", "--inicio", inicio, "--dias", str(dias), "--regime", regime, "--json"])
    assert py_res["vencimento"] == esperado
    assert canon(py_res) == canon(node_res)


def test_paridade_node_python_prazo_com_feriado_e_expediente_reduzido(tmp_path: Path) -> None:
    py_res = calcular_prazo_processual(
        data_inicio="2026-02-12",
        dias=2,
        regime="cpc_dias_uteis",
        expedientes_reduzidos=["2026-02-18"],
    )
    node_res = run_node_cli(
        [
            "prazo",
            "--inicio",
            "2026-02-12",
            "--dias",
            "2",
            "--expediente-reduzido",
            "2026-02-18",
            "--json",
        ]
    )
    assert py_res["vencimento"] == "2026-02-19"
    assert py_res["prorrogado"] is True
    assert canon(py_res) == canon(node_res)

    payload = {
        "dataInicio": "2026-03-09",
        "dias": 3,
        "regime": "cpc_dias_uteis",
        "suspensoesLocais": [{"inicio": "2026-03-10", "fim": "2026-03-12", "motivo": "indisponibilidade"}],
    }
    p = tmp_path / "prazo_susp.json"
    p.write_text(json.dumps(payload), encoding="utf-8")
    py_susp = calcular_prazo_processual(
        data_inicio=payload["dataInicio"],
        dias=payload["dias"],
        regime=payload["regime"],
        suspensoes_locais=payload["suspensoesLocais"],
    )
    node_susp = run_node_cli(["prazo", "--input", str(p), "--json"])
    assert canon(py_susp) == canon(node_susp)
    assert py_susp["vencimento"] == "2026-03-17"


@pytest.mark.parametrize(
    ("juntada", "notificacao"),
    [("2026-05-06", "2026-05-04"), ("2026-12-18", None)],
)
def test_paridade_node_python_renuncia_art_112(juntada: str, notificacao: str | None) -> None:
    py_res = calcular_renuncia_mandato(data_juntada_nos_autos=juntada, data_notificacao_cliente=notificacao)
    args = ["renuncia", "--juntada", juntada, "--json"]
    if notificacao is not None:
        args.extend(["--notificacao", notificacao])
    node_res = run_node_cli(args)
    assert canon(py_res) == canon(node_res)
    assert py_res["marcoDefensivoAdotado"] == "juntada_nos_autos"


@pytest.mark.parametrize(
    ("selic", "ipca", "esperada", "piso"),
    [
        (0.907122, 0.30, 0.605306, False),
        (0.87, 0.12, 0.749101, False),
        (0.90, 0.95, 0, True),
        (0.50, 0.50, 0, False),
        (0.85, -0.10, 0.950951, False),
        (0.5000005, 0, 0.500001, False),
    ],
)
def test_taxa_legal_mensal_cmn_5171_e_piso_zero(selic: float, ipca: float, esperada: float, piso: bool) -> None:
    res = calcular_taxa_legal_mensal(selic, ipca)
    assert res["taxaLegalAplicadaPct"] == esperada
    assert res["pisoZeroAcionado"] is piso


def test_paridade_node_python_atualizacao_split_e_marco_2025_bcb(tmp_path: Path) -> None:
    payload = {
        "valorOriginal": 10_000,
        "dataInicial": "2024-07-01",
        "dataFinal": "2024-10-31",
        "aplicarMultaArt1336": True,
        "seriesMensais": {
            "2024-07": {"indicePrePct": 0.38},
            "2024-08": {"indicePrePct": 0.25, "ipcaPct": 0.12, "selicPct": 0.87},
            "2024-09": {"ipcaPct": 0.44, "selicPct": 0.84},
            "2024-10": {"ipcaPct": 0.95, "selicPct": 0.90},
        },
    }
    p = tmp_path / "atualizacao.json"
    p.write_text(json.dumps(payload), encoding="utf-8")
    py_res = calcular_atualizacao_lei_14905(
        valor_original=payload["valorOriginal"],
        data_inicial=payload["dataInicial"],
        data_final=payload["dataFinal"],
        aplicar_multa_art_1336=True,
        series_mensais=payload["seriesMensais"],
    )
    node_res = run_node_cli(["atualizacao", "--input", str(p), "--json"])
    assert canon(py_res) == canon(node_res)
    assert py_res["corteLegal"]["houveSplitTransicao"] is True
    assert py_res["periodo"]["pisoZeroTaxaLegalAcionadoVezes"] == 1

    # C02 + A02 + A01 + M02 paridade canonica
    for nome, pl, py_fn in [
        (
            "marco2025_bcb42900",
            {
                "valorOriginal": 100_000,
                "dataInicial": "2025-03-01",
                "dataFinal": "2025-03-31",
                "seriesMensais": {"2025-03": {"ipcaCorrecaoPct": 0.56, "selicPct": 0.985322, "ipca15TaxaLegalPct": 1.23}},
            },
            lambda: calcular_atualizacao_lei_14905(
                valor_original=100_000,
                data_inicial="2025-03-01",
                data_final="2025-03-31",
                series_mensais={"2025-03": {"ipcaCorrecaoPct": 0.56, "selicPct": 0.985322, "ipca15TaxaLegalPct": 1.23}},
            ),
        ),
        (
            "bcb_exclusivo_inicio",
            {
                "valorOriginal": 1_000,
                "dataInicial": "2024-08-30",
                "dataFinal": "2024-08-31",
                "convencaoDias": "bcb_exclusivo_inicio",
                "seriesMensais": {"2024-08": {"ipcaCorrecaoPct": 0, "taxaLegalOficialPct": 0.605306}},
            },
            lambda: calcular_atualizacao_lei_14905(
                valor_original=1_000,
                data_inicial="2024-08-30",
                data_final="2024-08-31",
                convencao_dias="bcb_exclusivo_inicio",
                series_mensais={"2024-08": {"ipcaCorrecaoPct": 0, "taxaLegalOficialPct": 0.605306}},
            ),
        ),
        (
            "selic_tema_1368",
            {
                "valorOriginal": 10_000,
                "dataInicial": "2024-07-01",
                "dataFinal": "2024-07-31",
                "regimePreLei14905": "selic_tema_1368",
                "seriesMensais": {"2024-07": {"selicPct": 0.91}},
            },
            lambda: calcular_atualizacao_lei_14905(
                valor_original=10_000,
                data_inicial="2024-07-01",
                data_final="2024-07-31",
                regime_pre_lei_14905="selic_tema_1368",
                series_mensais={"2024-07": {"selicPct": 0.91}},
            ),
        ),
        (
            "empate_103_515",
            {
                "valorOriginal": 103,
                "dataInicial": "2024-09-01",
                "dataFinal": "2024-09-30",
                "seriesMensais": {"2024-09": {"ipcaPct": 0.5, "selicPct": 0.5}},
            },
            lambda: calcular_atualizacao_lei_14905(
                valor_original=103,
                data_inicial="2024-09-01",
                data_final="2024-09-30",
                series_mensais={"2024-09": {"ipcaPct": 0.5, "selicPct": 0.5}},
            ),
        ),
    ]:
        f = tmp_path / f"{nome}.json"
        f.write_text(json.dumps(pl), encoding="utf-8")
        assert canon(py_fn()) == canon(run_node_cli(["atualizacao", "--input", str(f), "--json"]))


@pytest.mark.parametrize(
    ("modalidade", "percentual_contratual", "teto_esperado"),
    [
        ("iniciativa_comprador_comum", 35, 25),
        ("iniciativa_comprador_patrimonio_afetacao", 60, 50),
        ("culpa_incorporadora_atraso", 50, 0),
    ],
)
def test_paridade_node_python_distrato_modalidades(
    tmp_path: Path,
    modalidade: str,
    percentual_contratual: float,
    teto_esperado: float,
) -> None:
    parcelas = [
        {"data": "2024-01-10", "valor": 25_000, "fatorCorrecao": 1.08},
        {"data": "2025-01-10", "valor": 75_000, "fatorCorrecao": 1.02},
    ]
    payload = {
        "modalidade": modalidade,
        "valorContrato": 500_000,
        "parcelasPagas": parcelas,
        "percentualRetencaoContratual": percentual_contratual,
        "comissaoCorretagem": 5_000,
        "dataPrevistaEntrega": "2025-06-01",
        "dataReferenciaEntrega": "2026-02-01",
        "clausulaToleranciaExpressa": True,
        "dataDesfazimento": "2026-02-10",
        "dataRevenda": "2026-03-01",
    }
    p = tmp_path / f"{modalidade}.json"
    p.write_text(json.dumps(payload), encoding="utf-8")
    py_res = calcular_distrato_lei_13786(
        modalidade=modalidade,
        valor_contrato=500_000,
        parcelas_pagas=parcelas,
        percentual_retencao_contratual=percentual_contratual,
        comissao_corretagem=5_000,
        data_prevista_entrega="2025-06-01",
        data_referencia_entrega="2026-02-01",
        clausula_tolerancia_expressa=True,
        data_desfazimento="2026-02-10",
        data_revenda="2026-03-01",
    )
    node_res = run_node_cli(["distrato", "--input", str(p), "--json"])
    assert canon(py_res) == canon(node_res)
    assert py_res["retencao"]["percentualAplicadoPct"] == teto_esperado


def test_tolerancia_180_dias_clausula_expressa_e_ano_9999() -> None:
    ok = avaliar_tolerancia_180_dias(
        data_prevista_entrega="2025-06-01",
        data_referencia="2025-11-28",
        clausula_tolerancia_expressa=True,
    )
    assert ok["atrasoCaracterizado"] is False
    indet = avaliar_tolerancia_180_dias(data_prevista_entrega="2025-06-01", data_referencia="2025-06-02")
    assert indet["atrasoCaracterizado"] is None
    assert indet["statusTolerancia"] == "indeterminada_confirmar_clausula_expressa"
    assert calcular_prazo_processual(data_inicio="9999-02-01", dias=5)["vencimento"] == "9999-02-10"


@pytest.mark.parametrize(
    "fn",
    [
        lambda: pascoa_gregoriana(1500),
        lambda: calcular_prazo_processual(data_inicio="2026-02-29", dias=5),
        lambda: calcular_prazo_processual(data_inicio="2024-02-29\n", dias=1),
        lambda: calcular_prazo_processual(data_inicio="\u0662\u0660\u0662\u0666-\u0660\u0665-\u0660\u0664", dias=1),
        lambda: add_days_iso("9999-12-31", 1),
        lambda: calcular_prazo_processual(data_inicio="2026-12-18", dias=1, considerar_recesso=None),
        lambda: calcular_prazo_processual(data_inicio="2026-12-18", dias=1, considerar_recesso="false"),
        lambda: calcular_prazo_processual(data_inicio="2026-05-04", dias=0),
        lambda: calcular_renuncia_mandato(data_juntada_nos_autos="2026-05-04", data_notificacao_cliente="2026-05-06"),
        lambda: calcular_taxa_legal_mensal(float("nan"), 0.5),
        lambda: calcular_atualizacao_lei_14905(valor_original=-10, data_inicial="2024-09-01", data_final="2024-09-30", series_mensais={}),
        lambda: calcular_atualizacao_lei_14905(valor_original=0.001, data_inicial="2024-09-01", data_final="2024-09-30", series_mensais={}),
        lambda: calcular_atualizacao_lei_14905(valor_original=1e307, data_inicial="2024-09-01", data_final="2024-09-30", series_mensais={}),
        lambda: calcular_distrato_lei_13786(modalidade="invalida", valor_total_pago=1000),
        lambda: calcular_distrato_lei_13786(valor_total_pago=1000, houve_entrega_imovel=True, meses_posse=2, valor_contrato=0),
        lambda: calcular_distrato_lei_13786(valor_total_pago=1000, data_prevista_entrega="2026-02-30"),
        lambda: calcular_distrato_lei_13786(
            modalidade="culpa_incorporadora_atraso",
            valor_total_pago=1000,
            data_prevista_entrega="2025-06-01",
            data_referencia_entrega="2025-06-02",
            clausula_tolerancia_expressa=True,
        ),
        lambda: calcular_prazo_processual(data_inicio="2026-05-04", dias=5, regime="invalido"),
        lambda: calcular_prazo_processual(data_inicio="2026-05-04", dias=5, suspensoes_locais=[{"inicio": "2026-05-10", "fim": "2026-05-08"}]),
        lambda: calcular_prazo_processual(data_inicio="2026-05-04", dias=5, suspensoes_locais=[{"inicio": "2024-01-01", "fim": "2025-01-01"}]),
        lambda: calcular_atualizacao_lei_14905(valor_original=100, data_inicial="2024-09-10", data_final="2024-09-01", series_mensais={}),
        lambda: avaliar_tolerancia_180_dias(data_prevista_entrega="2025-06-01", data_referencia="2025-07-01", dias_tolerancia_contratual=-1),
    ],
)
def test_python_mirror_rejeita_entradas_invalidas(fn) -> None:
    with pytest.raises(ValueError):
        fn()
