# Histórico de versões | open-prazos-cpc-br

Registro das entregas públicas da biblioteca e CLI `open-prazos-cpc-br`, mantida por Enzo Bakker de Presbiteris (OAB/SP 511.579). O projeto segue versionamento semântico (`MAJOR.MINOR.PATCH`) e preserva paridade exata entre Node.js 22+ e o espelho Python 3.12+.

## 1.0.0 (2026-12-12)

Lançamento inaugural da biblioteca determinística de prazos, atualização monetária e distrato imobiliário da Suite LegalTech Brasil sob licença MIT.

- **Motor de prazos processuais (`src/prazos.mjs` e `python/open_prazos_cpc_br/prazos.py`):** contagem em dias úteis e corridos para CPC (arts. 219, 220 e 224), CLT (arts. 775 e 775-A), Juizados Especiais (art. 12-A da Lei 9.099/1995) e Código Civil (art. 132), com recesso forense 20/12 a 20/01, feriados nacionais fixos e móveis de 2025 a 2027 (incluindo 20/11 a partir de 2024), feriados locais, suspensões por intervalo, expedientes reduzidos (art. 224, § 1º do CPC) e contagem dupla da renúncia de mandato pela notificação (art. 5º, § 3º da Lei 8.906/1994) e pela juntada nos autos (art. 112, §§ 1º e 2º do CPC).
- **Motor de atualização pré e pós-Lei 14.905/2024 (`src/atualizacao.mjs` e `python/open_prazos_cpc_br/atualizacao.py`):** split automático exato entre `29/08/2024` (com seleção entre `selic_tema_1368` conforme STJ Tema 1.368 e `juros_contratual_ou_titulo`) e `30/08/2024` (correção por IPCA separada do IPCA-15/Taxa Legal oficial do BCB pela razão multiplicativa da Resolução CMN 5.171/2024 com piso estrito de 0%), convenção de dias configurável (`bcb_exclusivo_inicio` ou `inclusivo_extremos`), aritmética racional exata em `BigInt`/`Fraction` e opção de multa moratória de 2% do art. 1.336, § 1º do Código Civil.
- **Motor de distrato imobiliário pela Lei 13.786/2018 (`src/distrato.mjs` e `python/open_prazos_cpc_br/distrato.py`):** cálculo de retenção contratual limitada aos tetos de 25% e 50% (com opt-in explícito para hipótese de teto), limitação das deduções ordinárias aos valores pagos com isolamento de excedente de fruição (art. 67-A, § 4º), fruição diária proporcional sobre valor atualizado do contrato (art. 67-A, § 2º, III), antecipação de restituição por revenda em 30 dias (art. 67-A, §§ 7º e 8º), validação de cláusula expressa de tolerância de 180 dias e resolução por atraso com multa contratual (art. 43-A e Súmula 543/STJ).
- **CLI, exemplos, benchmarks e CI:** executável `bin/cli.mjs` (`prazo`, `renuncia`, `atualizacao`, `distrato`), quatro exemplos executáveis (Node e Python), script `npm run bench` com medições reais em [docs/BENCHMARKS.md](docs/BENCHMARKS.md), portão de higiene `scripts/hygiene.mjs`, matriz de CI Node 22/24 e Python 3.12/3.13 em `.github/workflows/ci.yml` e mais de 120 testes automatizados com verificação de paridade bit a bit entre Node e Python.

## Política de versionamento

Alterações que quebrem a estrutura JSON de saída, a assinatura de funções exportadas ou a paridade entre Node e Python incrementam a versão principal (`MAJOR`). Novas modalidades retrocompatíveis incrementam `MINOR`, e correções de borda em calendários ou documentação incrementam `PATCH`.

## Escopo e referências legais

Todas as fórmulas referenciam normas federais vigentes na data de publicação (CPC Lei 13.105/2015, CLT Lei 13.467/2017, Lei 9.099/1995, Lei 14.905/2024, Lei 13.786/2018, Lei 4.591/1964 e Súmula 543/STJ) e não substituem conferência humana nos autos.
