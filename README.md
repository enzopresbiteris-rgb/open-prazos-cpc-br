# open-prazos-cpc-br

[Read in English](README.en.md)

Biblioteca e CLI de código aberto em Node.js ESM puro (zero dependências de runtime) acompanhada de espelho determinístico em Python (biblioteca padrão), mantida por Enzo Bakker de Presbiteris (OAB/SP 511.579). O pacote reúne três motores de cálculo diário para a advocacia brasileira com memória detalhada passo a passo: prazos processuais no CPC, CLT e FONAJE (incluindo renúncia de mandato pelo art. 112 do CPC), atualização monetária e juros no marco da Lei 14.905/2024 e distrato imobiliário pela Lei 13.786/2018.

```text
[CLI / API Node ESM / Espelho Python]
       |
       +--> Motor 1: Prazos (CPC 219-224, CLT 775, Lei 9.099 art. 12-A, Renuncia art. 112)
       +--> Motor 2: Atualizacao e Juros (Split 29/08 vs 30/08/2024, Lei 14.905/2024)
       +--> Motor 3: Distrato Imobiliario (Lei 13.786/2018, 25%/50%, Tolerancia 180d)
```

## Início rápido

Requer Node.js 22 ou superior. Python 3.12 ou superior é opcional para executar o espelho `python/open_prazos_cpc_br/` e a suíte `pytest` de paridade cruzada. No PowerShell do Windows, use `npm.cmd`, `npx.cmd` e `py -3`.

```sh
node bin/cli.mjs prazo --inicio 2026-12-15 --dias 15 --regime cpc_dias_uteis --feriado 2027-01-25 --json
node bin/cli.mjs renuncia --juntada 2026-05-06 --notificacao 2026-05-04 --json
node examples/prazos-e-renuncia.mjs
node examples/atualizacao-lei-14905.mjs
node examples/distrato-lei-13786.mjs
python examples/paridade_python.py
npm test
npm run bench
```

Após publicação da versão `1.0.0` no registro npm, o executável poderá ser invocado diretamente com `npx --yes open-prazos-cpc-br@1.0.0 --help`.

## Motor 1: Prazos processuais e renúncia de mandato

O módulo `src/prazos.mjs` calcula o vencimento com memória diária de cada exclusão, acumulação e prorrogação.

- **CPC (`cpc_dias_uteis`):** aplica os arts. 219, 220 e 224 do CPC, exclui o dia do começo, inclui o vencimento e suspende a contagem de 20 de dezembro a 20 de janeiro inclusive.
- **CLT (`clt_dias_uteis`):** aplica os arts. 775 e 775-A da CLT com contagem em dias úteis e recesso trabalhista de 20/12 a 20/01.
- **Juizados Especiais (`fonaje_juizados`):** aplica o art. 12-A da Lei 9.099/1995 em dias úteis, com `considerarRecesso` configurável.
- **Dias corridos (`dias_corridos`):** aplica o art. 132 do Código Civil, contando fins de semana e prorrogando o vencimento ao próximo dia útil por padrão (`prorrogarVencimento: false` para prazos materiais ou decadenciais).
- **Calendário 2025 a 2027, suspensões e expediente reduzido:** inclui feriados nacionais fixos (Lei 662/1949, Lei 6.802/1980 e 20 de novembro pela Lei 14.759/2023 a partir de 2024), Páscoa gregoriana exata (Carnaval, Sexta-feira da Paixão e Corpus Christi), lista `feriadosLocais`, intervalos `suspensoesLocais` e `expedientesReduzidos` (CPC, art. 224, § 1º, protraindo começo e vencimento sem suspender dias intermediários).
- **Renúncia de mandato (`calcularRenunciaMandato`):** calcula separadamente o marco legal da notificação do cliente (Estatuto da Advocacia, art. 5º, § 3º) e o controle defensivo a partir da **juntada da comprovação nos autos** (CPC, art. 112, § 1º), exibindo 10 dias corridos prorrogados e dias úteis (`termoFinalMaisProtetivo`), além de suportar substituição anterior (`dataSubstituicaoPatrono`) e dispensa por outro patrono constituído (`outroPatronoPermanece`, art. 112, § 2º).

## Motor 2: Atualização monetária e juros pré e pós-Lei 14.905/2024

O módulo `src/atualizacao.mjs` executa o split exato no marco de vigência da Lei 14.905/2024 (arts. 389, parágrafo único, e 406, §§ 1º a 3º do Código Civil, regulamentados pela Resolução CMN 5.171/2024), usando aritmética racional exata (`BigInt` no Node e `Fraction` no Python) com arredondamento final em centavos inteiros.

- **Até `29/08/2024` (regime pré-Lei 14.905/2024):** suporta `regimePreLei14905: "selic_tema_1368"` (SELIC simples sem cumulação de correção monetária, conforme Tema 1.368 do STJ para juros legais civis) e `regimePreLei14905: "juros_contratual_ou_titulo"` (índice de tabela prática e taxa definida em contrato, título judicial ou norma especial).
- **A partir de `30/08/2024` (regime pós-Lei 14.905/2024):** aplica correção monetária pelo IPCA (`ipcaCorrecaoPct` ou `ipcaPct`) e juros simples pela **Taxa Legal oficial (`taxaLegalOficialPct`)** ou calculada pela fórmula exata da Resolução CMN 5.171/2024 (`max(0, ((1 + SELIC/100) / (1 + IPCA15/100) - 1) * 100)`), separando `ipcaCorrecaoPct` de `ipca15TaxaLegalPct` e garantindo piso estrito de 0%.
- **Transição automática e convenção de dias:** débitos que atravessam agosto de 2024 são divididos proporcionalmente sem dupla cobrança mesmo com `proRataMesParcial: false`. Aceita `convencaoDias: "bcb_exclusivo_inicio"` (compatível com a Calculadora do Cidadão do BCB) ou `"inclusivo_extremos"`.
- **Multa moratória opcional:** suporta ativação explícita da multa de 2% do art. 1.336, § 1º do Código Civil (`aplicarMultaArt1336: true`) ou alíquota contratual informada em `multaPct`.

## Motor 3: Distrato imobiliário pela Lei 13.786/2018

O módulo `src/distrato.mjs` implementa os cálculos dos arts. 43-A e 67-A da Lei 4.591/1964 (incluídos pela Lei 13.786/2018) e da Súmula 543 do STJ em aritmética racional exata.

- **Retenção por iniciativa do adquirente:** exige percentual contratado em `percentualRetencaoContratual` (ou opt-in explícito `aplicarTetoComoHipotese: true`), respeitando os tetos legais de 25% no regime comum (art. 67-A, II) e 50% com patrimônio de afetação (art. 67-A, § 5º). Aplica a limitação do art. 67-A, § 4º (deduções ordinárias limitadas aos valores pagos, isolando apenas eventual saldo excedente de fruição) e considera revenda antecipada em 30 dias (`dataRevenda`, art. 67-A, §§ 7º e 8º).
- **Culpa exclusiva da incorporadora:** valida coerência com o atraso além da tolerância, restitui 100% dos valores pagos em 60 dias corridos (`dataDesfazimento`), calcula eventual `multaContratualResolucaoPct` (art. 43-A, § 1º) e sinaliza a vedação de cumulação com a indenização mensal de manutenção do contrato (art. 43-A, §§ 2º e 3º).
- **Prazo de tolerância de 180 dias:** `avaliarTolerancia180Dias` exige confirmar `clausulaToleranciaExpressa` (art. 43-A), apresentando ambos os cenários quando omitida, limita cláusulas superiores a 180 dias corridos e estima a indenização mensal de 1% na hipótese de manutenção do contrato.
- **Parcelas, corretagem e fruição diária proporcional:** consolida parcelas com fatores individuais, separa corretagem destacada e calcula taxa de fruição de até 0,5% ao mês de forma diária proporcional (`dataDisponibilizacaoPosse`/`dataDevolucaoPosse`, `diasPosse` ou `mesesPosse` fracionário) sobre `valorContratoAtualizado` ou `valorContrato`.

## Benchmarks, exemplos e limites

Os tempos medidos em hardware local constam em [docs/BENCHMARKS.md](docs/BENCHMARKS.md). Todas as regras são 100% locais e determinísticas; confirme sempre a data jurídica do início do prazo, atos locais de suspensão, séries oficiais do IBGE e do Banco Central e o instrumento contratual completo antes de protocolar peças.

## Autoria e licença

Enzo Bakker de Presbiteris, advogado, OAB/SP 511.579. Contato profissional: `enzopresbiteris@adv.oabsp.org.br`. [Site profissional](https://enzo-presbiteris.web.app).

Licença [MIT](LICENSE) · [Citação](CITATION.cff) · [Benchmarks](docs/BENCHMARKS.md) · [Histórico](CHANGELOG.md) · [Como contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md) · [Código de conduta](CODE_OF_CONDUCT.md).
