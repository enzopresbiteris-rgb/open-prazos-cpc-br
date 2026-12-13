# Como contribuir | open-prazos-cpc-br

Este guia orienta contribuições de código, testes de regressão e documentação para o `open-prazos-cpc-br`, projeto MIT mantido por Enzo Bakker de Presbiteris (OAB/SP 511.579). Para vulnerabilidades de segurança ou exposição de dados, use sempre o canal privado indicado em [SECURITY.md](SECURITY.md).

## Ambiente e verificação local

A biblioteca roda diretamente em Node.js 22 ou superior sem dependências de runtime. O espelho Python usa apenas biblioteca padrão do Python 3.12+, exigindo `pytest` somente para a execução dos testes. No PowerShell do Windows, substitua `npm` por `npm.cmd` e `python` por `py -3`.

```sh
npm test
npm run bench -- --iterations 50 --json
node scripts/hygiene.mjs
npm pack --dry-run --ignore-scripts --json | node scripts/check-package.mjs
python -m pytest -v
python examples/paridade_python.py
```

Para inspecionar cobertura de linhas no Node.js, rode `npm run test:coverage`.

## Critérios jurídicos e paridade Node/Python

Toda alteração em regra de cálculo exige implementação sincronizada em `src/*.mjs` e no espelho `python/open_prazos_cpc_br/*.py`, comprovada por teste de paridade em `test/test_python_mirror.py`.

- **Base legal obrigatória:** cite o artigo de lei, súmula ou resolução (CPC, CLT, FONAJE, Lei 14.905/2024, Resolução CMN 5.171/2024 ou Lei 13.786/2018) ao propor mudanças em prazos, índices, juros ou retenções.
- **Precisão numérica:** mantenha aritmética monetária em centavos inteiros exatos nos motores de atualização e distrato, com casos de borda cobrindo `29/08/2024`, `30/08/2024`, piso 0% da Taxa Legal e limite de 180 dias do art. 43-A da Lei 4.591/1964.
- **Codificação e estilo:** salve todos os arquivos em UTF-8 com fim de linha LF. Não use travessões tipográficos (U+2013 ou U+2014) nem aspas curvas em documentação ou código; escapes Unicode só entram em `test/`.

## Privacidade e dados sintéticos

Todo teste, exemplo, issue ou pull request deve usar exclusivamente dados inventados. Nunca inclua números CNJ reais de clientes, nomes de partes, CPFs, CNPJs privados, credenciais, portas internas ou caminhos locais de máquina, em estrita observância à Lei 13.709/2018 (LGPD).

## Fluxo de pull request

Abra uma issue antes de alterações estruturais nos subcomandos da CLI ou no contrato JSON dos motores. No pull request, registre a fundamentação legal, os comandos de teste rodados e a comprovação de paridade Node/Python. As interações seguem o [Código de conduta](CODE_OF_CONDUCT.md).
