# Benchmarks locais | open-prazos-cpc-br v1.0.0

Medições executadas localmente com `npm run bench -- --json` sobre a versão `1.0.0` da biblioteca `open-prazos-cpc-br`, mantida por Enzo Bakker de Presbiteris (OAB/SP 511.579). O objetivo é documentar a latência e a vazão reais dos três motores jurídicos determinísticos em Node.js puro sem dependências externas.

## Ambiente e metodologia

O script [scripts/bench.mjs](../scripts/bench.mjs) roda inteiramente em memória e 100% offline. Cada operação passa por 25 iterações de aquecimento antes da coleta de 1.000 amostras medidas com `performance.now()`. As cargas usam exclusivamente entradas sintéticas: um prazo CPC de 15 dias úteis atravessando o recesso forense de 20/12/2026 a 20/01/2027 com feriado local em 25/01/2027, um par de cálculos CLT e FONAJE, a contagem defensiva da renúncia de mandato do art. 112 do CPC, uma atualização de 12 meses atravessando o marco `29/08/2024` vs `30/08/2024` da Lei 14.905/2024 com piso zero e multa de 2% (art. 1.336, § 1º do CC), um distrato imobiliário pela Lei 13.786/2018 com 24 parcelas corrigidas e a aferição da tolerância de 180 dias do art. 43-A da Lei 4.591/1964.

- **Runtime:** Node.js `v24.16.0` (`win32` / `x64`), zero dependências de produção.
- **Processador e memória:** AMD Ryzen 7 5800XT 8-Core Processor (16 threads), 32 GiB de RAM.

## Resultados medidos

A tabela abaixo registra os valores coletados em 12 de dezembro de 2026 em 1.000 iterações por operação.

| Operação | Iterações | Ops/s | Média (ms) | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `prazo_cpc_15d_recesso` | 1.000 | 9.567 | 0,1032 | 0,0672 | 0,2381 | 0,5813 |
| `prazo_clt_e_fonaje_8d_10d` | 1.000 | 10.295 | 0,0956 | 0,0633 | 0,2329 | 0,7455 |
| `renuncia_mandato_art_112` | 1.000 | 11.285 | 0,0873 | 0,0694 | 0,1778 | 0,4974 |
| `atualizacao_split_lei_14905_12m` | 1.000 | 16.760 | 0,0592 | 0,0462 | 0,0972 | 0,3358 |
| `distrato_lei_13786_24_parcelas` | 1.000 | 21.633 | 0,0458 | 0,0346 | 0,0618 | 0,2542 |
| `tolerancia_180_dias_art_43a` | 1.000 | 137.453 | 0,0070 | 0,0063 | 0,0077 | 0,0262 |

Todos os seis fluxos respondem abaixo de 0,07 ms na mediana e abaixo de 0,25 ms no percentil 95, permitindo validar centenas de carteiras processuais, planilhas de atualização da Lei 14.905/2024 e cenários de distrato em menos de um segundo em servidores locais ou pipelines de CI.

## Reprodução local

A partir de uma cópia do repositório, execute os comandos abaixo. No PowerShell do Windows, use `npm.cmd` e `py -3`.

```sh
npm run bench
npm run bench -- --json
npm run bench -- --iterations 50 --json
python examples/paridade_python.py
```

O workflow `.github/workflows/ci.yml` executa `--iterations 50 --json` em Ubuntu e Windows com Node.js 22 e 24, além de validar toda a suíte `pytest` de paridade Node/Python em Python 3.12 e 3.13.

## Limites de interpretação

Estes números refletem processamento puro em memória sem leitura de disco ou serialização HTTP. Prazos próximos ao teto de 3.660 dias ou memórias de atualização acima de 120 meses aumentam o tempo linearmente conforme o número de dias ou competências percorridas.
