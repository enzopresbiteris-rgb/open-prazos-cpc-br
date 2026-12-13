#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import {
  calcularAtualizacaoLei14905,
  calcularDistratoLei13786,
  calcularPrazoProcessual,
  calcularRenunciaMandato,
} from '../src/index.mjs';

const USAGE = [
  'Uso:',
  '  open-prazos-cpc-br prazo --inicio YYYY-MM-DD --dias N [--regime cpc_dias_uteis|clt_dias_uteis|fonaje_juizados|dias_corridos] [--feriado YYYY-MM-DD] [--expediente-reduzido YYYY-MM-DD] [--sem-moveis] [--sem-recesso] [--sem-prorrogacao] [--json]',
  '  open-prazos-cpc-br prazo --input entrada.json [--json]',
  '  open-prazos-cpc-br renuncia --juntada YYYY-MM-DD [--notificacao YYYY-MM-DD] [--substituicao YYYY-MM-DD] [--outro-patrono] [--dias 10] [--feriado YYYY-MM-DD] [--expediente-reduzido YYYY-MM-DD] [--sem-moveis] [--json]',
  '  open-prazos-cpc-br renuncia --input entrada.json [--json]',
  '  open-prazos-cpc-br atualizacao --input entrada.json [--json]',
  '  open-prazos-cpc-br distrato --input entrada.json [--json]',
].join('\n');

const BOOLEAN_FLAGS = new Set([
  '--json',
  '--sem-moveis',
  '--sem-recesso',
  '--sem-prorrogacao',
  '--outro-patrono',
]);

const MULTI_FLAGS = new Set([
  '--feriado',
  '--expediente-reduzido',
]);

const COMMAND_ALLOWED_FLAGS = {
  prazo: new Set([
    '--input',
    '--inicio',
    '--dias',
    '--regime',
    '--feriado',
    '--expediente-reduzido',
    '--sem-moveis',
    '--sem-recesso',
    '--sem-prorrogacao',
    '--json',
  ]),
  renuncia: new Set([
    '--input',
    '--juntada',
    '--notificacao',
    '--substituicao',
    '--outro-patrono',
    '--dias',
    '--feriado',
    '--expediente-reduzido',
    '--sem-moveis',
    '--json',
  ]),
  atualizacao: new Set(['--input', '--json']),
  distrato: new Set(['--input', '--json']),
};

function parseStrictPositiveInt(raw, flagName) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new RangeError(`${flagName} deve ser um inteiro decimal positivo sem casas decimais ou notacao cientifica.`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`${flagName} fora do intervalo seguro de inteiros.`);
  }
  return n;
}

function parseFlags(command, args) {
  const allowed = COMMAND_ALLOWED_FLAGS[command];
  const flags = new Map();
  const multi = new Map();

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!token.startsWith('--')) {
      throw new RangeError(`Argumento posicional inesperado: ${token}`);
    }
    if (!allowed.has(token)) {
      throw new RangeError(`Opcao desconhecida ou nao permitida para ${command}: ${token}`);
    }
    if (BOOLEAN_FLAGS.has(token)) {
      if (flags.has(token)) {
        throw new RangeError(`Opcao duplicada nao permitida: ${token}`);
      }
      flags.set(token, true);
      continue;
    }
    const val = args[i + 1];
    if (val === undefined || val.startsWith('--')) {
      throw new RangeError(`Valor ausente para ${token}.`);
    }
    i += 1;
    if (MULTI_FLAGS.has(token)) {
      const list = multi.get(token) ?? [];
      list.push(val);
      multi.set(token, list);
    } else {
      if (flags.has(token)) {
        throw new RangeError(`Opcao duplicada nao permitida: ${token}`);
      }
      flags.set(token, val);
    }
  }

  if (flags.has('--input')) {
    const extras = [...flags.keys()].filter((k) => k !== '--input' && k !== '--json');
    if (extras.length > 0 || multi.size > 0) {
      throw new RangeError('Nao combine --input com flags inline de calculo (apenas --json e permitido junto com --input).');
    }
  }

  return { flags, multi };
}

function readJsonInput(path) {
  const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RangeError('Arquivo JSON de entrada deve conter um objeto na raiz.');
  }
  return parsed;
}

function formatText(command, data) {
  if (command === 'prazo') {
    return [
      `Regime: ${data.regime}`,
      `Fundamento: ${data.fundamento}`,
      `Inicio: ${data.dataInicio} | Dias: ${data.dias}`,
      `Vencimento: ${data.vencimento} (prorrogado: ${data.prorrogado ? 'sim' : 'nao'})`,
    ].join('\n');
  }
  if (command === 'renuncia') {
    const linhas = [
      `Marco defensivo: ${data.marcoDefensivoAdotado} (${data.dataJuntadaNosAutos})`,
      `Vencimento corridos prorrogado: ${data.vencimentoCorridosProrrogado}`,
      `Vencimento defensivo dias uteis: ${data.vencimentoDefensivoDiasUteis}`,
      `Termo final mais protetivo: ${data.termoFinalMaisProtetivo}`,
    ];
    if (data.vencimentoNotificacaoCorridosProrrogado) {
      linhas.push(`Notificacao (art. 5o par. 3o EAOAB): corridos ${data.vencimentoNotificacaoCorridosProrrogado} | uteis ${data.vencimentoNotificacaoDiasUteis}`);
    }
    return linhas.join('\n');
  }
  if (command === 'atualizacao') {
    return [
      `Periodo: ${data.periodo.dataInicial} a ${data.periodo.dataFinal} (split Lei 14.905/2024: ${data.corteLegal.houveSplitTransicao ? 'sim' : 'nao'})`,
      `Principal corrigido: R$ ${data.resumoBrl.principalCorrigido.toFixed(2)}`,
      `Juros total: R$ ${data.resumoBrl.jurosTotal.toFixed(2)} (pre: R$ ${data.resumoBrl.jurosPreLei14905.toFixed(2)} | pos: R$ ${data.resumoBrl.jurosPosLei14905.toFixed(2)})`,
      `Multa: R$ ${data.resumoBrl.multa.toFixed(2)}`,
      `Total atualizado: R$ ${data.resumoBrl.totalAtualizado.toFixed(2)}`,
    ].join('\n');
  }
  return [
    `Modalidade: ${data.modalidade}`,
    `Total pago corrigido: R$ ${data.resumoBrl.totalPagoCorrigido.toFixed(2)}`,
    `Retencao (${data.retencao.percentualAplicadoPct}%): R$ ${data.resumoBrl.retencaoPenaConvencional.toFixed(2)}`,
    `Valor de devolucao: R$ ${data.resumoBrl.valorDevolucao.toFixed(2)}`,
    `Prazo legal: ${data.prazoRestituicao.dias} ${data.prazoRestituicao.marco}`,
  ].join('\n');
}

function run(argv) {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const [command, ...rest] = argv;
  if (!['prazo', 'renuncia', 'atualizacao', 'distrato'].includes(command)) {
    console.error(`Comando desconhecido.\n${USAGE}`);
    return 2;
  }

  try {
    const { flags, multi } = parseFlags(command, rest);
    const asJson = Boolean(flags.get('--json'));
    let result;

    if (command === 'prazo') {
      if (flags.has('--input')) {
        result = calcularPrazoProcessual(readJsonInput(flags.get('--input')));
      } else {
        result = calcularPrazoProcessual({
          dataInicio: flags.get('--inicio'),
          dias: parseStrictPositiveInt(flags.get('--dias'), '--dias'),
          regime: flags.get('--regime') ?? 'cpc_dias_uteis',
          feriadosLocais: multi.get('--feriado') ?? [],
          expedientesReduzidos: multi.get('--expediente-reduzido') ?? [],
          considerarDatasMoveis: flags.has('--sem-moveis') ? false : undefined,
          considerarRecesso: flags.has('--sem-recesso') ? false : undefined,
          prorrogarVencimento: !flags.has('--sem-prorrogacao'),
        });
      }
    } else if (command === 'renuncia') {
      if (flags.has('--input')) {
        result = calcularRenunciaMandato(readJsonInput(flags.get('--input')));
      } else {
        result = calcularRenunciaMandato({
          dataJuntadaNosAutos: flags.get('--juntada'),
          dataNotificacaoCliente: flags.get('--notificacao') ?? null,
          dataSubstituicaoPatrono: flags.get('--substituicao') ?? null,
          outroPatronoPermanece: flags.has('--outro-patrono'),
          dias: flags.has('--dias') ? parseStrictPositiveInt(flags.get('--dias'), '--dias') : 10,
          feriadosLocais: multi.get('--feriado') ?? [],
          expedientesReduzidos: multi.get('--expediente-reduzido') ?? [],
          considerarDatasMoveis: !flags.has('--sem-moveis'),
        });
      }
    } else if (command === 'atualizacao') {
      const inputPath = flags.get('--input');
      if (!inputPath) throw new RangeError('Informe --input com o caminho do JSON.');
      result = calcularAtualizacaoLei14905(readJsonInput(inputPath));
    } else if (command === 'distrato') {
      const inputPath = flags.get('--input');
      if (!inputPath) throw new RangeError('Informe --input com o caminho do JSON.');
      result = calcularDistratoLei13786(readJsonInput(inputPath));
    }

    console.log(asJson ? JSON.stringify(result, null, 2) : formatText(command, result));
    return 0;
  } catch (err) {
    const msg = err instanceof RangeError || err instanceof SyntaxError
      ? err.message
      : 'Falha ao processar os parametros fornecidos.';
    console.error(msg);
    return 2;
  }
}

process.exitCode = run(process.argv.slice(2));
