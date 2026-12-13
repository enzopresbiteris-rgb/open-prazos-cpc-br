"""Aritmetica racional exata compartilhada pelo espelho Python de open-prazos-cpc-br."""

from __future__ import annotations

import math
from decimal import Decimal
from fractions import Fraction
from typing import Any

MAX_VALOR_BRL = 1_000_000_000_000
MAX_SAFE_INTEGER = (1 << 53) - 1
UNSET: Any = object()


def to_rat(valor: Any, campo: str = "valor") -> Fraction:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor):
        raise ValueError(f"{campo} deve ser um numero finito.")
    if valor == 0:
        return Fraction(0, 1)
    return Fraction(Decimal(str(valor)))


def round_half_up_int(r: Fraction) -> int:
    n, d = r.numerator, r.denominator
    if n >= 0:
        return (2 * n + d) // (2 * d)
    return -((2 * (-n) + d) // (2 * d))


def round_half_up_safe_int(r: Fraction, campo: str = "resultado") -> int:
    rounded = round_half_up_int(r)
    if rounded > MAX_SAFE_INTEGER or rounded < -MAX_SAFE_INTEGER:
        raise ValueError(f"{campo} excede o limite seguro de centavos inteiros.")
    return rounded


def round6_rat(r: Fraction) -> int | float:
    scaled = round_half_up_int(r * 1_000_000)
    if scaled == 0:
        return 0
    if scaled % 1_000_000 == 0:
        return scaled // 1_000_000
    return scaled / 1_000_000


def centavos_para_brl(centavos: int) -> int | float:
    if centavos == 0:
        return 0
    if centavos % 100 == 0:
        return centavos // 100
    return centavos / 100


def normalizar_numero_json(valor: int | float) -> int | float:
    if isinstance(valor, float):
        if valor == 0:
            return 0
        if valor.is_integer():
            return int(valor)
    return valor


def validar_booleano_estrito(valor: Any, campo: str, padrao: bool) -> bool:
    if valor is UNSET:
        return padrao
    if not isinstance(valor, bool):
        raise ValueError(f"{campo} deve ser um booleano estrito (true ou false).")
    return valor


def validar_valor_monetario_centavos(valor: Any, campo: str, *, permitir_zero: bool = False) -> int:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor):
        raise ValueError(f"{campo} deve ser um numero finito em BRL.")
    if (valor < 0) if permitir_zero else (valor <= 0):
        raise ValueError(
            f"{campo} deve ser um numero finito nao negativo em BRL."
            if permitir_zero
            else f"{campo} deve ser um numero finito positivo em BRL."
        )
    if valor > MAX_VALOR_BRL:
        raise ValueError(f"{campo} excede o limite maximo suportado de R$ {MAX_VALOR_BRL}.")
    r = to_rat(valor, campo)
    em_centavos = r * 100
    if em_centavos.denominator != 1:
        raise ValueError(f"{campo} deve ter no maximo duas casas decimais (centavos exatos).")
    centavos = int(em_centavos.numerator)
    if not permitir_zero and centavos <= 0:
        raise ValueError(f"{campo} deve ser de pelo menos R$ 0,01.")
    return centavos
