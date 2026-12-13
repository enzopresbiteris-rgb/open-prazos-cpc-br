export const MAX_VALOR_BRL = 1_000_000_000_000;

const DEC_RE = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/;

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function rat(n, d = 1n) {
  if (d === 0n) throw new RangeError('Divisao por zero em aritmetica racional.');
  let num = n;
  let den = d;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  if (num === 0n) return { n: 0n, d: 1n };
  const g = gcd(num, den);
  return { n: num / g, d: den / g };
}

export function toRat(valor, campo = 'valor') {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new RangeError(`${campo} deve ser um numero finito.`);
  }
  if (valor === 0) return { n: 0n, d: 1n };
  const text = String(valor);
  const m = DEC_RE.exec(text);
  if (!m) {
    throw new RangeError(`${campo} possui representacao numerica invalida.`);
  }
  const neg = m[1] === '-';
  const intPart = m[2];
  const fracPart = m[3] ?? '';
  const expPart = m[4] ? Number.parseInt(m[4], 10) : 0;
  const digits = BigInt(`${intPart}${fracPart}`);
  const exp = expPart - fracPart.length;
  let n;
  let d;
  if (exp >= 0) {
    n = digits * (10n ** BigInt(exp));
    d = 1n;
  } else {
    n = digits;
    d = 10n ** BigInt(-exp);
  }
  return rat(neg ? -n : n, d);
}

export function ratAdd(a, b) {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function ratSub(a, b) {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function ratMul(a, b) {
  return rat(a.n * b.n, a.d * b.d);
}

export function ratDiv(a, b) {
  if (b.n === 0n) throw new RangeError('Divisao por zero em aritmetica racional.');
  return rat(a.n * b.d, a.d * b.n);
}

export function roundHalfUpBigInt(r) {
  const { n, d } = r;
  if (n >= 0n) return (2n * n + d) / (2n * d);
  return -((2n * (-n) + d) / (2n * d));
}

export function roundHalfUpSafeNumber(r, campo = 'resultado') {
  const rounded = roundHalfUpBigInt(r);
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  if (rounded > maxSafe || rounded < -maxSafe) {
    throw new RangeError(`${campo} excede o limite seguro de centavos inteiros.`);
  }
  return Number(rounded);
}

export function round6Rat(r) {
  const scaled = roundHalfUpBigInt(ratMul(r, { n: 1_000_000n, d: 1n }));
  return scaled === 0n ? 0 : Number(scaled) / 1_000_000;
}

export function centavosParaBrl(centavos) {
  return centavos === 0 ? 0 : Number((centavos / 100).toFixed(2));
}

export function validarBooleanoEstrito(valor, campo, padrao) {
  if (valor === undefined) return padrao;
  if (typeof valor !== 'boolean') {
    throw new RangeError(`${campo} deve ser um booleano estrito (true ou false).`);
  }
  return valor;
}

export function validarValorMonetarioCentavos(valor, campo, { permitirZero = false } = {}) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new RangeError(`${campo} deve ser um numero finito em BRL.`);
  }
  if (permitirZero ? valor < 0 : valor <= 0) {
    throw new RangeError(
      permitirZero
        ? `${campo} deve ser um numero finito nao negativo em BRL.`
        : `${campo} deve ser um numero finito positivo em BRL.`,
    );
  }
  if (valor > MAX_VALOR_BRL) {
    throw new RangeError(`${campo} excede o limite maximo suportado de R$ ${MAX_VALOR_BRL}.`);
  }
  const r = toRat(valor, campo);
  const emCentavos = ratMul(r, { n: 100n, d: 1n });
  if (emCentavos.d !== 1n) {
    throw new RangeError(`${campo} deve ter no maximo duas casas decimais (centavos exatos).`);
  }
  const centavos = Number(emCentavos.n);
  if (!permitirZero && centavos <= 0) {
    throw new RangeError(`${campo} deve ser de pelo menos R$ 0,01.`);
  }
  return centavos;
}
