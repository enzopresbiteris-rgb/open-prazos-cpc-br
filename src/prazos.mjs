import { validarBooleanoEstrito } from './rational.mjs';

const MS_DIA = 86_400_000;
const ISO_DATA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const REGIMES_PRAZO = Object.freeze([
  'cpc_dias_uteis',
  'clt_dias_uteis',
  'fonaje_juizados',
  'dias_corridos',
]);

export function parseIsoDate(iso, campo = 'data') {
  if (typeof iso !== 'string') {
    throw new RangeError(`${campo} deve ser uma string YYYY-MM-DD.`);
  }
  const m = ISO_DATA_RE.exec(iso);
  if (!m) {
    throw new RangeError(`${campo} deve seguir o formato YYYY-MM-DD.`);
  }
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (ano < 1583 || ano > 9999) {
    throw new RangeError(`${campo} fora do intervalo gregoriano suportado (1583 a 9999).`);
  }
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    dt.getUTCFullYear() !== ano
    || dt.getUTCMonth() !== mes - 1
    || dt.getUTCDate() !== dia
  ) {
    throw new RangeError(`${campo} representa uma data civil inexistente.`);
  }
  return dt;
}

export function formatIsoDate(dt) {
  const ano = dt.getUTCFullYear();
  if (ano < 1583 || ano > 9999) {
    throw new RangeError('Data resultante fora do intervalo gregoriano suportado (1583 a 9999).');
  }
  const y = String(ano).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso, deltaDays) {
  if (!Number.isInteger(deltaDays)) {
    throw new RangeError('deltaDays deve ser um inteiro.');
  }
  const base = parseIsoDate(iso, 'data');
  const resultante = new Date(base.getTime() + deltaDays * MS_DIA);
  return formatIsoDate(resultante);
}

export function diffDaysIso(inicioIso, fimIso) {
  const inicio = parseIsoDate(inicioIso, 'inicio');
  const fim = parseIsoDate(fimIso, 'fim');
  return Math.round((fim.getTime() - inicio.getTime()) / MS_DIA);
}

export function pascoaGregoriana(ano) {
  if (!Number.isInteger(ano) || ano < 1583 || ano > 9999) {
    throw new RangeError('ano deve ser um inteiro entre 1583 e 9999.');
  }
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return formatIsoDate(new Date(Date.UTC(ano, mes - 1, dia)));
}

export function feriadosNacionaisAno(ano, { incluirDatasMoveis } = {}) {
  const usarMoveis = validarBooleanoEstrito(incluirDatasMoveis, 'incluirDatasMoveis', true);
  const pascoa = pascoaGregoriana(ano);
  const anoStr = String(ano).padStart(4, '0');
  const fixos = [
    [`${anoStr}-01-01`, 'Confraternizacao Universal (Lei 662/1949)', 'feriado_nacional_fixo'],
    [`${anoStr}-04-21`, 'Tiradentes (Lei 662/1949)', 'feriado_nacional_fixo'],
    [`${anoStr}-05-01`, 'Dia do Trabalho (Lei 662/1949)', 'feriado_nacional_fixo'],
    [`${anoStr}-09-07`, 'Independencia do Brasil (Lei 662/1949)', 'feriado_nacional_fixo'],
    [`${anoStr}-10-12`, 'Nossa Senhora Aparecida (Lei 6.802/1980)', 'feriado_nacional_fixo'],
    [`${anoStr}-11-02`, 'Finados (Lei 662/1949)', 'feriado_nacional_fixo'],
    [`${anoStr}-11-15`, 'Proclamacao da Republica (Lei 662/1949)', 'feriado_nacional_fixo'],
    [`${anoStr}-12-25`, 'Natal (Lei 662/1949)', 'feriado_nacional_fixo'],
  ];
  if (ano >= 2024) {
    fixos.push([`${anoStr}-11-20`, 'Dia Nacional de Zumbi e da Consciencia Negra (Lei 14.759/2023)', 'feriado_nacional_fixo']);
  }

  const moveis = usarMoveis
    ? [
      [addDaysIso(pascoa, -48), 'Segunda-feira de Carnaval', 'data_movel_adotada'],
      [addDaysIso(pascoa, -47), 'Terca-feira de Carnaval', 'data_movel_adotada'],
      [addDaysIso(pascoa, -2), 'Sexta-feira da Paixao', 'data_movel_adotada'],
      [addDaysIso(pascoa, 60), 'Corpus Christi', 'data_movel_adotada'],
    ]
    : [];

  return [...fixos, ...moveis]
    .map(([data, nome, tipo]) => ({ data, nome, tipo }))
    .sort((left, right) => (left.data < right.data ? -1 : Number(left.data > right.data)));
}

function ehRecessoForense(dt) {
  const mes = dt.getUTCMonth() + 1;
  const dia = dt.getUTCDate();
  return (mes === 12 && dia >= 20) || (mes === 1 && dia <= 20);
}

function normalizarListaDatas(lista, campo) {
  if (!Array.isArray(lista) || lista.length > 1000) {
    throw new RangeError(`${campo} deve ser uma lista com ate 1000 datas YYYY-MM-DD.`);
  }
  return [...new Set(
    lista.map((item, idx) => formatIsoDate(parseIsoDate(item, `${campo}[${idx}]`))),
  )].sort();
}

function expandirSuspensoesLocais(suspensoesLocais) {
  const mapa = new Map();
  if (!Array.isArray(suspensoesLocais)) {
    throw new RangeError('suspensoesLocais deve ser uma lista de intervalos.');
  }
  if (suspensoesLocais.length > 200) {
    throw new RangeError('suspensoesLocais aceita no maximo 200 intervalos.');
  }
  for (let idx = 0; idx < suspensoesLocais.length; idx += 1) {
    const item = suspensoesLocais[idx];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new RangeError(`suspensoesLocais[${idx}] deve ser um objeto com inicio e fim.`);
    }
    const inicio = parseIsoDate(item.inicio, `suspensoesLocais[${idx}].inicio`);
    const fim = parseIsoDate(item.fim, `suspensoesLocais[${idx}].fim`);
    const span = Math.round((fim.getTime() - inicio.getTime()) / MS_DIA);
    if (span < 0) {
      throw new RangeError(`suspensoesLocais[${idx}] possui fim anterior ao inicio.`);
    }
    if (span + 1 > 366) {
      throw new RangeError(`suspensoesLocais[${idx}] excede o limite de 366 dias por intervalo.`);
    }
    const motivo = typeof item.motivo === 'string' && item.motivo.trim()
      ? item.motivo.trim()
      : 'suspensao_local_informada';
    for (let d = 0; d <= span; d += 1) {
      const iso = formatIsoDate(new Date(inicio.getTime() + d * MS_DIA));
      if (!mapa.has(iso)) mapa.set(iso, motivo);
    }
  }
  return mapa;
}

function adicionarFeriadosAno(mapa, ano, incluirDatasMoveis) {
  for (const item of feriadosNacionaisAno(ano, { incluirDatasMoveis })) {
    const lista = mapa.get(item.data) ?? [];
    lista.push(`${item.tipo}: ${item.nome}`);
    mapa.set(item.data, lista);
  }
}

function classificarImpedimentosDia(iso, dt, {
  feriadosMapa,
  feriadosLocaisSet,
  suspensoesMapa,
  aplicarRecesso,
  regime,
}) {
  const motivos = [];
  const dow = dt.getUTCDay();
  if (dow === 0) motivos.push('domingo');
  if (dow === 6) motivos.push('sabado');
  if (aplicarRecesso && ehRecessoForense(dt)) {
    if (regime === 'clt_dias_uteis') motivos.push('recesso_forense_art_775a_clt');
    else motivos.push('recesso_forense_art_220_cpc');
  }
  const feriadosDia = feriadosMapa.get(iso);
  if (feriadosDia) motivos.push(...feriadosDia);
  if (feriadosLocaisSet.has(iso)) motivos.push('feriado_local_informado');
  if (suspensoesMapa.has(iso)) motivos.push(`suspensao_local: ${suspensoesMapa.get(iso)}`);
  return motivos;
}

export function calcularPrazoProcessual({
  dataInicio,
  dias,
  regime = 'cpc_dias_uteis',
  feriadosLocais = [],
  suspensoesLocais = [],
  expedientesReduzidos = [],
  considerarDatasMoveis,
  considerarRecesso,
  prorrogarVencimento,
} = {}) {
  if (!REGIMES_PRAZO.includes(regime)) {
    throw new RangeError(`regime invalido. Use um de: ${REGIMES_PRAZO.join(', ')}.`);
  }
  if (!Number.isInteger(dias) || dias < 1 || dias > 3660) {
    throw new RangeError('dias deve ser um inteiro entre 1 e 3660.');
  }
  const feriadosLocaisNormalizados = normalizarListaDatas(feriadosLocais, 'feriadosLocais');
  const expedientesReduzidosNormalizados = normalizarListaDatas(expedientesReduzidos, 'expedientesReduzidos');
  const feriadosLocaisSet = new Set(feriadosLocaisNormalizados);
  const expedientesReduzidosSet = new Set(expedientesReduzidosNormalizados);
  const suspensoesMapa = expandirSuspensoesLocais(suspensoesLocais);

  const inicioDt = parseIsoDate(dataInicio, 'dataInicio');
  const inicioIso = formatIsoDate(inicioDt);
  const ehDiasUteis = regime !== 'dias_corridos';
  const usarDatasMoveis = validarBooleanoEstrito(considerarDatasMoveis, 'considerarDatasMoveis', ehDiasUteis);
  const aplicarRecesso = validarBooleanoEstrito(considerarRecesso, 'considerarRecesso', ehDiasUteis);
  const aplicarProrrogacao = validarBooleanoEstrito(prorrogarVencimento, 'prorrogarVencimento', true);

  const anosCarregados = new Set();
  const feriadosMapa = new Map();

  function garantirAno(ano) {
    if (ano < 1583 || ano > 9999) {
      throw new RangeError('Data resultante fora do intervalo gregoriano suportado (1583 a 9999).');
    }
    if (!anosCarregados.has(ano)) {
      anosCarregados.add(ano);
      adicionarFeriadosAno(feriadosMapa, ano, usarDatasMoveis);
    }
  }

  garantirAno(inicioDt.getUTCFullYear());

  const memoriaCalculo = [
    {
      data: inicioIso,
      acao: 'excluido_inicio',
      acumulado: 0,
      motivos: ['dia_do_comeco'],
    },
  ];

  let cursorMs = inicioDt.getTime();
  let acumulado = 0;
  let vencimentoAntesDaProrrogacao = null;
  let prorrogado = false;
  let passos = 0;
  const limitePassos = 10_000;

  while (acumulado < dias) {
    passos += 1;
    if (passos > limitePassos) {
      throw new RangeError('Limite maximo de iteracao de calendario atingido.');
    }
    cursorMs += MS_DIA;
    const dt = new Date(cursorMs);
    const iso = formatIsoDate(dt);
    garantirAno(dt.getUTCFullYear());

    const motivos = classificarImpedimentosDia(iso, dt, {
      feriadosMapa,
      feriadosLocaisSet,
      suspensoesMapa,
      aplicarRecesso,
      regime,
    });
    const ehExpedienteReduzido = expedientesReduzidosSet.has(iso);

    if (ehDiasUteis) {
      if (motivos.length > 0) {
        memoriaCalculo.push({ data: iso, acao: 'ignorado', acumulado, motivos });
      } else if (ehExpedienteReduzido && acumulado === 0 && aplicarProrrogacao) {
        memoriaCalculo.push({
          data: iso,
          acao: 'prorrogacao_comeco',
          acumulado,
          motivos: ['expediente_reduzido_art_224_par_1_comeco'],
        });
      } else if (ehExpedienteReduzido && acumulado + 1 === dias && aplicarProrrogacao) {
        acumulado += 1;
        vencimentoAntesDaProrrogacao = iso;
        prorrogado = true;
        memoriaCalculo.push({
          data: iso,
          acao: 'prorrogacao',
          acumulado,
          motivos: ['expediente_reduzido_art_224_par_1_vencimento'],
        });
        while (true) {
          passos += 1;
          if (passos > limitePassos) {
            throw new RangeError('Limite maximo de prorrogacao de calendario atingido.');
          }
          cursorMs += MS_DIA;
          const proxDt = new Date(cursorMs);
          const proxIso = formatIsoDate(proxDt);
          garantirAno(proxDt.getUTCFullYear());
          const proxMotivos = classificarImpedimentosDia(proxIso, proxDt, {
            feriadosMapa,
            feriadosLocaisSet,
            suspensoesMapa,
            aplicarRecesso,
            regime,
          });
          if (expedientesReduzidosSet.has(proxIso)) {
            proxMotivos.push('expediente_reduzido_art_224_par_1_vencimento');
          }
          if (proxMotivos.length > 0) {
            memoriaCalculo.push({ data: proxIso, acao: 'prorrogacao', acumulado, motivos: proxMotivos });
          } else {
            memoriaCalculo.push({ data: proxIso, acao: 'vencimento_prorrogado', acumulado, motivos: [] });
            break;
          }
        }
      } else {
        acumulado += 1;
        const motivosDia = ehExpedienteReduzido ? ['expediente_reduzido_art_224_par_1_intermediario'] : [];
        memoriaCalculo.push({ data: iso, acao: 'contado', acumulado, motivos: motivosDia });
        if (acumulado === dias) vencimentoAntesDaProrrogacao = iso;
      }
    } else {
      acumulado += 1;
      if (acumulado < dias) {
        const motivosDia = ehExpedienteReduzido
          ? [...motivos, 'expediente_reduzido_art_224_par_1_intermediario']
          : motivos;
        memoriaCalculo.push({ data: iso, acao: 'contado', acumulado, motivos: motivosDia });
      } else {
        vencimentoAntesDaProrrogacao = iso;
        const motivosFim = ehExpedienteReduzido
          ? [...motivos, 'expediente_reduzido_art_224_par_1_vencimento']
          : motivos;
        if (aplicarProrrogacao && motivosFim.length > 0) {
          prorrogado = true;
          memoriaCalculo.push({ data: iso, acao: 'prorrogacao', acumulado, motivos: motivosFim });
          while (true) {
            passos += 1;
            if (passos > limitePassos) {
              throw new RangeError('Limite maximo de prorrogacao de calendario atingido.');
            }
            cursorMs += MS_DIA;
            const proxDt = new Date(cursorMs);
            const proxIso = formatIsoDate(proxDt);
            garantirAno(proxDt.getUTCFullYear());
            const proxMotivos = classificarImpedimentosDia(proxIso, proxDt, {
              feriadosMapa,
              feriadosLocaisSet,
              suspensoesMapa,
              aplicarRecesso,
              regime,
            });
            if (expedientesReduzidosSet.has(proxIso)) {
              proxMotivos.push('expediente_reduzido_art_224_par_1_vencimento');
            }
            if (proxMotivos.length > 0) {
              memoriaCalculo.push({ data: proxIso, acao: 'prorrogacao', acumulado, motivos: proxMotivos });
            } else {
              memoriaCalculo.push({ data: proxIso, acao: 'vencimento_prorrogado', acumulado, motivos: [] });
              break;
            }
          }
        } else {
          const motivosSemProrrog = ehExpedienteReduzido
            ? [...motivos, 'expediente_reduzido_art_224_par_1_intermediario']
            : motivos;
          memoriaCalculo.push({ data: iso, acao: 'contado', acumulado, motivos: motivosSemProrrog });
        }
      }
    }
  }

  const vencimento = memoriaCalculo[memoriaCalculo.length - 1].data;
  const fundamentos = {
    cpc_dias_uteis: 'CPC, arts. 219, 220 e 224 (dias uteis e recesso 20/12 a 20/01)',
    clt_dias_uteis: 'CLT, arts. 775 e 775-A (dias uteis na Justica do Trabalho e recesso 20/12 a 20/01)',
    fonaje_juizados: 'Lei 9.099/1995, art. 12-A (dias uteis nos Juizados Especiais)',
    dias_corridos: 'Codigo Civil, art. 132 (dias corridos com prorrogacao configuravel)',
  };

  return {
    regime,
    fundamento: fundamentos[regime],
    dataInicio: inicioIso,
    dias,
    vencimentoAntesDaProrrogacao,
    vencimento,
    prorrogado,
    parametros: {
      considerarDatasMoveis: usarDatasMoveis,
      considerarRecesso: aplicarRecesso,
      prorrogarVencimento: aplicarProrrogacao,
      feriadosLocais: feriadosLocaisNormalizados,
      expedientesReduzidos: expedientesReduzidosNormalizados,
      totalDiasSuspensaoLocal: suspensoesMapa.size,
    },
    memoriaCalculo,
  };
}

export function calcularRenunciaMandato({
  dataJuntadaNosAutos,
  dataNotificacaoCliente = null,
  dataSubstituicaoPatrono = null,
  outroPatronoPermanece,
  dias = 10,
  feriadosLocais = [],
  suspensoesLocais = [],
  expedientesReduzidos = [],
  considerarDatasMoveis,
} = {}) {
  const usarDatasMoveis = validarBooleanoEstrito(considerarDatasMoveis, 'considerarDatasMoveis', true);
  const permaneceOutro = validarBooleanoEstrito(outroPatronoPermanece, 'outroPatronoPermanece', false);
  const juntadaIso = formatIsoDate(parseIsoDate(dataJuntadaNosAutos, 'dataJuntadaNosAutos'));

  let notificacaoIso = null;
  let diasEntreNotificacaoEJuntada = null;
  if (dataNotificacaoCliente !== null && dataNotificacaoCliente !== undefined) {
    notificacaoIso = formatIsoDate(parseIsoDate(dataNotificacaoCliente, 'dataNotificacaoCliente'));
    diasEntreNotificacaoEJuntada = diffDaysIso(notificacaoIso, juntadaIso);
    if (diasEntreNotificacaoEJuntada < 0) {
      throw new RangeError('dataNotificacaoCliente nao pode ser posterior a dataJuntadaNosAutos.');
    }
  }

  let substituicaoIso = null;
  if (dataSubstituicaoPatrono !== null && dataSubstituicaoPatrono !== undefined) {
    substituicaoIso = formatIsoDate(parseIsoDate(dataSubstituicaoPatrono, 'dataSubstituicaoPatrono'));
  }

  const contagemCorridos = calcularPrazoProcessual({
    dataInicio: juntadaIso,
    dias,
    regime: 'dias_corridos',
    feriadosLocais,
    suspensoesLocais,
    expedientesReduzidos,
    considerarDatasMoveis: usarDatasMoveis,
    considerarRecesso: false,
    prorrogarVencimento: true,
  });

  const contagemDiasUteis = calcularPrazoProcessual({
    dataInicio: juntadaIso,
    dias,
    regime: 'cpc_dias_uteis',
    feriadosLocais,
    suspensoesLocais,
    expedientesReduzidos,
    considerarDatasMoveis: usarDatasMoveis,
    considerarRecesso: true,
    prorrogarVencimento: true,
  });

  let contagemNotificacaoCorridos = null;
  let contagemNotificacaoDiasUteis = null;
  if (notificacaoIso !== null) {
    contagemNotificacaoCorridos = calcularPrazoProcessual({
      dataInicio: notificacaoIso,
      dias,
      regime: 'dias_corridos',
      feriadosLocais,
      suspensoesLocais,
      expedientesReduzidos,
      considerarDatasMoveis: usarDatasMoveis,
      considerarRecesso: false,
      prorrogarVencimento: true,
    });
    contagemNotificacaoDiasUteis = calcularPrazoProcessual({
      dataInicio: notificacaoIso,
      dias,
      regime: 'cpc_dias_uteis',
      feriadosLocais,
      suspensoesLocais,
      expedientesReduzidos,
      considerarDatasMoveis: usarDatasMoveis,
      considerarRecesso: true,
      prorrogarVencimento: true,
    });
  }

  const termoFinalMaisProtetivo = contagemDiasUteis.vencimento >= contagemCorridos.vencimento
    ? contagemDiasUteis.vencimento
    : contagemCorridos.vencimento;

  let dataEfetivaCessacao = termoFinalMaisProtetivo;
  let motivoCessacao = 'termo_final_defensivo_juntada';
  if (permaneceOutro) {
    dataEfetivaCessacao = notificacaoIso ?? juntadaIso;
    motivoCessacao = 'dispensa_art_112_par_2_outro_patrono_remanescente';
  } else if (substituicaoIso !== null && substituicaoIso < termoFinalMaisProtetivo) {
    dataEfetivaCessacao = substituicaoIso;
    motivoCessacao = 'substituicao_anterior_por_novo_patrono';
  }

  return {
    fundamento: 'CPC, art. 112, pars. 1o e 2o; Estatuto da Advocacia (Lei 8.906/1994), art. 5o, par. 3o; CED, art. 16',
    marcoDefensivoAdotado: 'juntada_nos_autos',
    dataJuntadaNosAutos: juntadaIso,
    dataNotificacaoCliente: notificacaoIso,
    dataSubstituicaoPatrono: substituicaoIso,
    outroPatronoPermanece: permaneceOutro,
    dispensadaContinuacaoArt112Par2: permaneceOutro,
    diasEntreNotificacaoEJuntada,
    dias,
    vencimentoNotificacaoCorridosProrrogado: contagemNotificacaoCorridos ? contagemNotificacaoCorridos.vencimento : null,
    vencimentoNotificacaoDiasUteis: contagemNotificacaoDiasUteis ? contagemNotificacaoDiasUteis.vencimento : null,
    vencimentoCorridosProrrogado: contagemCorridos.vencimento,
    vencimentoDefensivoDiasUteis: contagemDiasUteis.vencimento,
    termoFinalMaisProtetivo,
    dataEfetivaCessacao,
    motivoCessacao,
    alertaDefensivo: permaneceOutro
      ? 'Ha outro patrono constituido na procuracao (CPC, art. 112, par. 2o), o que dispensa a notificacao e a continuacao obrigatoria pelo prazo de 10 dias, ressalvado o dever de comunicacao leal ao cliente e ao colega.'
      : 'O Estatuto da Advocacia (art. 5o, par. 3o) vincula os 10 dias a notificacao do cliente, enquanto a contagem a partir da juntada nos autos representa controle defensivo. Acompanhe intimacoes ate o termo final mais protetivo ou constituicao anterior de novo patrono.',
    memoriaNotificacaoCorridos: contagemNotificacaoCorridos ? contagemNotificacaoCorridos.memoriaCalculo : null,
    memoriaNotificacaoDiasUteis: contagemNotificacaoDiasUteis ? contagemNotificacaoDiasUteis.memoriaCalculo : null,
    memoriaCorridos: contagemCorridos.memoriaCalculo,
    memoriaDiasUteis: contagemDiasUteis.memoriaCalculo,
  };
}
