#!/usr/bin/env node
import { calcularPrazoProcessual, calcularRenunciaMandato } from '../src/prazos.mjs';

const prazoCpc = calcularPrazoProcessual({
  dataInicio: '2026-12-15',
  dias: 15,
  regime: 'cpc_dias_uteis',
  feriadosLocais: ['2027-01-25'],
});

const prazoClt = calcularPrazoProcessual({
  dataInicio: '2026-06-03',
  dias: 8,
  regime: 'clt_dias_uteis',
});

const prazoFonaje = calcularPrazoProcessual({
  dataInicio: '2026-06-03',
  dias: 10,
  regime: 'fonaje_juizados',
});

const renuncia = calcularRenunciaMandato({
  dataNotificacaoCliente: '2026-05-04',
  dataJuntadaNosAutos: '2026-05-06',
});

console.log(JSON.stringify({
  prazoCpc: {
    regime: prazoCpc.regime,
    vencimento: prazoCpc.vencimento,
    diasNaMemoria: prazoCpc.memoriaCalculo.length,
  },
  prazoClt: {
    regime: prazoClt.regime,
    vencimento: prazoClt.vencimento,
  },
  prazoFonaje: {
    regime: prazoFonaje.regime,
    vencimento: prazoFonaje.vencimento,
  },
  renunciaArt112: {
    marcoDefensivoAdotado: renuncia.marcoDefensivoAdotado,
    dataJuntadaNosAutos: renuncia.dataJuntadaNosAutos,
    diasEntreNotificacaoEJuntada: renuncia.diasEntreNotificacaoEJuntada,
    vencimentoCorridosProrrogado: renuncia.vencimentoCorridosProrrogado,
    vencimentoDefensivoDiasUteis: renuncia.vencimentoDefensivoDiasUteis,
    termoFinalMaisProtetivo: renuncia.termoFinalMaisProtetivo,
  },
}, null, 2));
