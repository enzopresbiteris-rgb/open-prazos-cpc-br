# Política de segurança | open-prazos-cpc-br

Esta política define as versões suportadas, os limites de execução local e o canal reservado para relatar vulnerabilidades no `open-prazos-cpc-br`, mantido por Enzo Bakker de Presbiteris (OAB/SP 511.579).

## Versões suportadas

Correções de segurança, ajustes de validação de entrada e atualizações normativas são aplicados à linha estável mais recente.

| Versão | Suporte ativo | Observação |
| --- | --- | --- |
| `1.0.x` | Sim | Linha atual recomendada para uso em Node.js 22+ e Python 3.12+ |
| `< 1.0.0` | Não | Versões preliminares sem manutenção |

## Relato privado de vulnerabilidades

Não abra issues públicas para relatar falhas de segurança, desvios numéricos exploráveis ou suspeita de exposição de dados. Use o recurso [Security Advisories do GitHub](https://github.com/enzopresbiteris-rgb/open-prazos-cpc-br/security/advisories/new) quando disponível ou escreva em caráter reservado para [enzopresbiteris@adv.oabsp.org.br](mailto:enzopresbiteris@adv.oabsp.org.br).

Informe a versão do pacote, o sistema operacional, a versão do Node.js ou Python, o impacto avaliado e uma entrada sintética mínima capaz de reproduzir o problema. Mantenha peças processuais reais, contratos de clientes, números CNJ e credenciais fora do reporte.

## Modelo de execução e limites defensivos

Tanto a biblioteca Node.js quanto o espelho Python executam 100% offline e em memória, sem abrir soquetes de rede, sem telemetria e sem invocar comandos externos com dados do usuário. A CLI lê apenas o caminho explicitado em `--input` e grava somente em `stdout`.

- **Limites de calendário:** `dias` aceita inteiros entre 1 e 3.660, `feriadosLocais` limita-se a 1.000 datas, `suspensoesLocais` limita-se a 200 intervalos de até 366 dias e o loop interno corta qualquer execução anômala em 10.000 iterações.
- **Limites financeiros:** taxas mensais fora do intervalo `-50%` a `100%`, valores não finitos (`NaN`/`Infinity`), datas inexistentes ou percentuais fora dos limites legais geram erro imediato sem ecoar conteúdos sensíveis do arquivo de entrada.

## Privacidade e conformidade com a LGPD

O projeto não coleta, armazena ou transmite dados pessoais regulados pela Lei 13.709/2018 (LGPD). Ao integrar a CLI ou a API a sistemas de escritório ou pipelines de automação, configure retenção de logs na aplicação chamadora para evitar gravação de valores contratuais ou dados de clientes em saída padrão compartilhada.
