#!/usr/bin/env python3
"""Exemplo executavel em Python (stdlib) validando paridade canonica exata contra os 4 motores Node.js."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))

from open_prazos_cpc_br import (  # noqa: E402
    calcular_atualizacao_lei_14905,
    calcular_distrato_lei_13786,
    calcular_prazo_processual,
    calcular_renuncia_mandato,
)


def _canon(obj: dict) -> str:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def _run_node(node_bin: str, args: list[str]) -> dict:
    proc = subprocess.run(
        [node_bin, str(ROOT / "bin" / "cli.mjs"), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout)


def main() -> int:
    prazo_py = calcular_prazo_processual(
        data_inicio="2026-12-15",
        dias=15,
        regime="cpc_dias_uteis",
        feriados_locais=["2027-01-25"],
    )
    renuncia_py = calcular_renuncia_mandato(
        data_juntada_nos_autos="2026-05-06",
        data_notificacao_cliente="2026-05-04",
    )
    atualizacao_payload = {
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
    atualizacao_py = calcular_atualizacao_lei_14905(
        valor_original=atualizacao_payload["valorOriginal"],
        data_inicial=atualizacao_payload["dataInicial"],
        data_final=atualizacao_payload["dataFinal"],
        aplicar_multa_art_1336=True,
        series_mensais=atualizacao_payload["seriesMensais"],
    )
    distrato_payload = {
        "modalidade": "culpa_incorporadora_atraso",
        "valorContrato": 500_000,
        "valorTotalPago": 100_000,
        "dataPrevistaEntrega": "2025-06-01",
        "dataReferenciaEntrega": "2026-02-01",
        "clausulaToleranciaExpressa": True,
    }
    distrato_py = calcular_distrato_lei_13786(
        modalidade="culpa_incorporadora_atraso",
        valor_contrato=500_000,
        valor_total_pago=100_000,
        data_prevista_entrega="2025-06-01",
        data_referencia_entrega="2026-02-01",
        clausula_tolerancia_expressa=True,
    )

    paridade_node = None
    node_bin = shutil.which("node")
    if node_bin:
        prazo_node = _run_node(
            node_bin,
            [
                "prazo",
                "--inicio",
                "2026-12-15",
                "--dias",
                "15",
                "--regime",
                "cpc_dias_uteis",
                "--feriado",
                "2027-01-25",
                "--json",
            ],
        )
        renuncia_node = _run_node(
            node_bin,
            [
                "renuncia",
                "--juntada",
                "2026-05-06",
                "--notificacao",
                "2026-05-04",
                "--json",
            ],
        )
        with tempfile.TemporaryDirectory(prefix="prazos-paridade-") as tmp:
            a_file = Path(tmp) / "atualizacao.json"
            d_file = Path(tmp) / "distrato.json"
            a_file.write_text(json.dumps(atualizacao_payload), encoding="utf-8")
            d_file.write_text(json.dumps(distrato_payload), encoding="utf-8")
            atualizacao_node = _run_node(node_bin, ["atualizacao", "--input", str(a_file), "--json"])
            distrato_node = _run_node(node_bin, ["distrato", "--input", str(d_file), "--json"])

        for nome, py_obj, node_obj in [
            ("prazo", prazo_py, prazo_node),
            ("renuncia", renuncia_py, renuncia_node),
            ("atualizacao", atualizacao_py, atualizacao_node),
            ("distrato", distrato_py, distrato_node),
        ]:
            if _canon(py_obj) != _canon(node_obj):
                raise RuntimeError(f"Divergencia canonica detectada entre Node.js e Python no motor {nome}.")
        paridade_node = True

    print(
        json.dumps(
            {
                "paridade_node_prazo_cpc": paridade_node,
                "paridade_node_todos_os_motores": paridade_node,
                "prazo_vencimento": prazo_py["vencimento"],
                "renuncia_termo_mais_protetivo": renuncia_py["termoFinalMaisProtetivo"],
                "atualizacao_total_brl": atualizacao_py["resumoBrl"]["totalAtualizado"],
                "atualizacao_split_lei_14905": atualizacao_py["corteLegal"]["houveSplitTransicao"],
                "distrato_devolucao_brl": distrato_py["resumoBrl"]["valorDevolucao"],
                "distrato_atraso_alem_180d": distrato_py["analiseAtraso"]["diasAtrasoAlemTolerancia"],
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
