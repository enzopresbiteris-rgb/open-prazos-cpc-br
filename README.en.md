# open-prazos-cpc-br

[Leia em português](README.md)

An open-source, zero-dependency Node.js ESM library and CLI with a deterministic Python standard-library mirror, maintained by Enzo Bakker de Presbiteris (OAB/SP 511.579). It delivers three daily Brazilian legal calculation engines with auditable traces: procedural deadlines under the CPC, CLT, and FONAJE (including defensive mandate resignation under CPC art. 112), monetary indexation and interest across the Law 14.905/2024 cutoff, and real-estate contract termination under Law 13.786/2018.

```text
[CLI / Node ESM API / Python Mirror]
       |
       +--> Engine 1: Deadlines (CPC 219-224, CLT 775, Law 9.099 art. 12-A, Resignation art. 112)
       +--> Engine 2: Indexation and Interest (2024-08-29 vs 2024-08-30 split, Law 14.905/2024)
       +--> Engine 3: Real-Estate Termination (Law 13.786/2018, 25%/50% caps, 180-day grace)
```

## Quick start

Requires Node.js 22 or later. Python 3.12 or later is optional to run the `python/open_prazos_cpc_br/` mirror and cross-language `pytest` parity tests. On Windows PowerShell, use `npm.cmd`, `npx.cmd`, and `py -3`.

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

## Engine 1: Procedural deadlines and mandate resignation

`src/prazos.mjs` computes due dates with a day-by-day trace covering exclusions, business-day accumulation, and rollovers.

- **CPC (`cpc_dias_uteis`):** implements CPC arts. 219, 220, and 224, excluding the start date, counting business days, and suspending counts from December 20 through January 20 inclusive.
- **CLT (`clt_dias_uteis`):** implements CLT arts. 775 and 775-A for labor-court business days and the December 20 through January 20 recess.
- **Small Claims Courts (`fonaje_juizados`):** implements Law 9.099/1995 art. 12-A in business days with configurable recess handling.
- **Calendar days (`dias_corridos`):** implements Brazilian Civil Code art. 132 with configurable rollover (`prorrogarVencimento`).
- **2025 to 2027 calendar, local suspensions, and reduced court hours:** includes Brazilian fixed national holidays (including November 20 starting in 2024 under Law 14.759/2023), exact Gregorian Easter movable dates, `feriadosLocais`, `suspensoesLocais` ranges, and `expedientesReduzidos` (CPC art. 224, par. 1, extending start and due dates while preserving intermediate days).
- **Mandate resignation (`calcularRenunciaMandato`):** computes both the client-notification schedule (Statute of Advocacy art. 5, par. 3) and the defensive court-filing schedule (`dataJuntadaNosAutos`, CPC art. 112, par. 1), plus prior replacement (`dataSubstituicaoPatrono`) and remaining co-counsel exemption (`outroPatronoPermanece`, art. 112, par. 2).

## Engine 2: Indexation and interest across Law 14.905/2024

`src/atualizacao.mjs` splits periods cleanly across `2024-08-29` and `2024-08-30` (Brazilian Civil Code arts. 389 and 406 as amended by Law 14.905/2024 and CMN Resolution 5.171/2024) using exact rational arithmetic (`BigInt` in Node and `Fraction` in Python) rounded to integer cents.

- **Through `2024-08-29`:** supports `regimePreLei14905: "selic_tema_1368"` (simple SELIC without cumulative monetary correction per STJ Theme 1.368) and `"juros_contratual_ou_titulo"` (caller-supplied court indexation plus contractual or judgment rate).
- **From `2024-08-30` onward:** applies IPCA indexation (`ipcaCorrecaoPct` or `ipcaPct`) and either the official BCB Legal Rate (`taxaLegalOficialPct`) or the exact CMN Resolution 5.171/2024 ratio `max(0, ((1 + SELIC/100) / (1 + IPCA15/100) - 1) * 100)` separating `ipcaCorrecaoPct` from `ipca15TaxaLegalPct`, with a strict 0% monthly floor.
- **August 2024 transition split and day-count conventions:** splits August 2024 proportionally without double-charging even when `proRataMesParcial: false`, and supports `convencaoDias: "bcb_exclusivo_inicio"` (matching the BCB Calculadora do Cidadao) or `"inclusivo_extremos"`, with optional 2% statutory late fine (`aplicarMultaArt1336`).

## Engine 3: Real-estate termination under Law 13.786/2018

`src/distrato.mjs` computes buyer-initiated and developer-default refund schedules under Law 4.591/1964 arts. 43-A and 67-A (inserted by Law 13.786/2018) and STJ Precedent 543 using exact rational arithmetic.

- **Retention caps and art. 67-A par. 4 limit:** requires an explicit contractual rate (`percentualRetencaoContratual`) or explicit cap-hypothesis opt-in (`aplicarTetoComoHipotese: true`), caps ordinary deductions at total paid sums (isolating only occupancy-fee excess), supports daily pro-rata occupancy fees on `valorContratoAtualizado`, and handles early-resale 30-day refund acceleration (`dataRevenda`, art. 67-A, pars. 7 and 8).
- **180-day grace window and developer default:** `avaliarTolerancia180Dias` requires confirming `clausulaToleranciaExpressa` (returning both scenarios when omitted), validates delay coherence for `culpa_incorporadora_atraso`, supports contractual termination penalty (`multaContratualResolucaoPct`), and flags art. 43-A par. 3 non-cumulation.

## Benchmarks, license, and authorship

Measured local timings are documented in [docs/BENCHMARKS.md](docs/BENCHMARKS.md). All calculations run 100% offline; always verify official court calendars, IBGE/BCB series, and full contract clauses before filing.

Authored by Enzo Bakker de Presbiteris, Brazilian lawyer, OAB/SP 511.579 (`enzopresbiteris@adv.oabsp.org.br`). Distributed under the [MIT license](LICENSE). See [CITATION.cff](CITATION.cff), [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
