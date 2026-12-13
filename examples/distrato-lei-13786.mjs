#!/usr/bin/env node
import { calcularDistratoLei13786 } from '../src/distrato.mjs';

const parcelas = [
  { data: '2024-01-10', valor: 25_000, fatorCorrecao: 1.08 },
  { data: '2024-06-10', valor: 25_000, fatorCorrecao: 1.05 },
  { data: '2025-01-10', valor: 50_000, fatorCorrecao: 1.02 },
];

const comum = calcularDistratoLei13786({
  modalidade: 'iniciativa_comprador_comum',
  valorContrato: 500_000,
  parcelasPagas: parcelas,
  percentualRetencaoContratual: 35,
  comissaoCorretagem: 5_000,
});

const afetacao = calcularDistratoLei13786({
  modalidade: 'iniciativa_comprador_patrimonio_afetacao',
  valorContrato: 500_000,
  parcelasPagas: parcelas,
  percentualRetencaoContratual: 50,
  comissaoCorretagem: 5_000,
});

const culpaIncorporadora = calcularDistratoLei13786({
  modalidade: 'culpa_incorporadora_atraso',
  valorContrato: 500_000,
  parcelasPagas: parcelas,
  comissaoCorretagem: 5_000,
  dataPrevistaEntrega: '2025-06-01',
  dataReferenciaEntrega: '2026-02-01',
  clausulaToleranciaExpressa: true,
});

console.log(JSON.stringify({
  comum: { retencao: comum.retencao, resumoBrl: comum.resumoBrl, prazoRestituicao: comum.prazoRestituicao },
  afetacao: { retencao: afetacao.retencao, resumoBrl: afetacao.resumoBrl, prazoRestituicao: afetacao.prazoRestituicao },
  culpaIncorporadora: {
    retencao: culpaIncorporadora.retencao,
    resumoBrl: culpaIncorporadora.resumoBrl,
    prazoRestituicao: culpaIncorporadora.prazoRestituicao,
    analiseAtraso: culpaIncorporadora.analiseAtraso,
  },
}, null, 2));
