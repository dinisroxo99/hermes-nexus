# NEX-ARCH-05 — Baseline determinística offline

## Protocolo congelado antes da medição

- Base: `main@37091eb` mais a correção YAML e a regressão revistas. Manifesto local `base-corrected-inputs.sha256`; runner `scripts/benchmarks/measure-icm-boundaries.mjs` com SHA-256 `3b5602deb40f48d3e0101d52d7985b06594427b0cae9aa44febe496279e69753`. O checkout WSL mantém os finais de linha existentes. Sandbox Linux x86_64, Node 22.22.2, Git 2.43.0 e dependências do lockfile montadas só de leitura, com loopback e scratch privado. Sem modelos, instalação ou outros projetos.
- Executar `node scripts/benchmarks/measure-icm-boundaries.mjs 37091eb-yaml` dentro da sandbox. O recibo JSON local contém amostras brutas e oráculos. As únicas fontes Git reais são os commits já mantidos no Nexus: positivo `b299cc822d4b2a000381fd3ec67e1e429c1bf541`, negativo `ea5fb2d624ac29af313d54fbff3ff0ad78f0f65e`. Um terceiro caso retira a concessão após a primeira leitura da ficha e confirma a recusa e a paragem das chamadas Git.
- Context usa três repositórios Git descartáveis e privados: `package.json`, `tsconfig.json`, `src/one.ts` e `tests/one.test.ts`, com ou sem `icm/review/CONTEXT.md`. A variante de alteração de fonte modifica realmente `src/one.ts` entre recolhas e verifica a recusa. Uso do fornecedor nativo TypeScript; identidade, revisão, hashes e envelope verificados, sem alterar orçamentos. O recibo compara o JSON completo; entre lotes só relocaliza os identificadores físicos previamente validados do worktree e os digests que dependem deles.
- Cada caso tem 30 pares frio/repetição, com ordem alternada. Frio: processo novo; repetição: um processo por caso, com uma operação de aquecimento antes das amostras. Cache do sistema operativo não controlada. A preparação do lote/processo, a recolha inicial, a revalidação e o restauro controlado são discriminados quando observáveis. A latência da operação inclui a revalidação, mas não a verificação posterior do resultado nem o reset de fixture.
- Contadores: chamadas e stdout do Git, subconjunto de blobs e verificações de identidade/concessão; número e bytes das fontes devolvidas em cada recolha do Context; tentativas do fornecedor declaradas no envelope e declaração da política de cache. Não se medem todas as leituras físicas, invocações internas do parser ou hits de cache; `null` significa não observado. Latências em microssegundos, mediana e p95. Comparar primeiro saídas, proveniência, recusas e contadores; perante mediana acima de 10% ou p95 acima de 20% no candidato comparável, repetir uma vez e encaminhar desvio persistente ao operador. Não se infere ganho.

## Resultados

Baseline `37091eb-yaml`: saída `0`; seis casos, 30 pares e um aquecimento por caso, sem alteração de resultados ou contadores entre amostras equivalentes. O validador local confirmou a ordem, os processos frio/repetição e as distribuições a partir das amostras. Recibo `baseline-37091eb-yaml.json`, SHA-256 `cab0cd041a4a1ec137099a7d73b3567475324b87f6c0ae73893415264ebb9e92`. Lote: 5:57,91 de parede, RSS máximo observado por `/usr/bin/time` 210324 KiB (não é o total de RSS concorrente).

| Caso | Resultado | Frio mediana / p95 (µs) | Repetição mediana / p95 (µs) | Observação por operação |
| --- | --- | ---: | ---: | --- |
| Git positivo | `resolved`, etapa `plano` | 2291100,5 / 3335315 | 2182702,5 / 5153296 | 41 comandos; 6 blobs, 52880 bytes; 123 verificações de concessão |
| Git negativo | `source_unavailable` | 579238 / 671020 | 510903,5 / 663711 | 9 comandos; zero blobs; 57 verificações de concessão |
| Revogação Git | `access_changed` | 523180,5 / 967774 | 528167 / 859962 | 8 comandos; 1 blob, 9152 bytes; nenhum comando após revogação |
| Context com ICM | `context_pack`, entrada coberta | 71778,5 / 87222 | 33498 / 48835 | 5 fontes e 158 bytes em cada recolha; 1 tentativa de fornecedor |
| Context sem ICM | `context_pack`, documento indisponível | 69149 / 98116 | 32183 / 58809 | 4 fontes e 102 bytes em cada recolha; 1 tentativa de fornecedor |
| Alteração de fonte | `context_sources_changed` | 57447,5 / 90494 | 18061 / 28725 | 5 fontes em ambas as recolhas, de 158 para 182 bytes; tentativas não observadas na recusa |

O p95 observado no Git positivo em repetição é superior ao p95 a frio neste lote. Não demonstra causa nem regressão; a decisão aplica os limites à comparação com o candidato nas mesmas condições.

## Cobertura adicional antes da extração

O primeiro lote verificou Context e a declaração de entradas, mas não chamava a observação de dependências/transições que o corte C extrai. Para a comparação de C, fixou-se antes da nova medição a variante `37091eb-yaml-observation`: o mesmo runner com a fixture Context a incluir `dependsOn: []`, uma autotransição declarada e os respetivos oráculos (`acyclic`, `declared`). SHA-256 do runner: `33574f236c8077a3e0ed23f733fd358d9b0c9c9b5e8056485a9b6b5c03d521aa`. Os seis casos, contadores, ordem, aquecimento, condições e limites mantêm-se. Esta variante mede a base ainda sem a extração; o lote anterior fica como referência histórica, não como denominador da comparação de C.

Lote `baseline-observation.json`, saída `0`; SHA-256 `55f65a0e54b30c8471d5bc730a2de8a5528736be5ee27eee16e46f5de99a1274`. Confirmados seis casos com 30 pares, as ordens, os oráculos, os contadores e os resumos a partir das amostras brutas. Estes são os valores a comparar no corte C:

| Caso | Frio mediana / p95 (µs) | Repetição mediana / p95 (µs) |
| --- | ---: | ---: |
| Git positivo | 2391722,5 / 5001147 | 2308132,5 / 2783072 |
| Git negativo | 460973,5 / 577159 | 462795,5 / 626984 |
| Revogação Git | 450841,5 / 507346 | 426356 / 502051 |
| Context com ICM | 81311 / 111264 | 38161 / 53408 |
| Context sem ICM | 72006 / 91458 | 35898,5 / 44322 |
| Alteração de fonte | 61995,5 / 79010 | 19894 / 26476 |

## Comparação do candidato C

Os pares frio/repetição alternam dentro de cada lote. Base e candidato foram executados em lotes separados, comparados por caso, condição e ordinal; as variantes não foram intercaladas. Os resultados não isolam o efeito do código do efeito da carga e do armazenamento do host.

Primeiro lote `candidate-observation.json`, saída do runner `0`, SHA-256 `12f6edd20b587fa1cc195d06acdec81758b5bf8b184695a42e90bb67e2b6ec7f`. `observation-comparison.txt`: paridade semântica e dos contadores nos seis casos, após relocalizar apenas a identidade de Context validada pelo runner; saída `2` devido a 11 desvios de latência nos três casos Git. Nenhum caso de Context ultrapassou os limites. Por exemplo, no Git negativo a frio a mediana subiu de 460973,5 para 672438,5 µs e o p95 de 577159 para 2067636 µs. A execução repetida usa o mesmo candidato, runner e denominador; a paridade não dispensa o gate de latência.

A repetição única (`candidate-observation-repeat.json`, SHA-256 `95664b52c543453be20d721a32248027d3d2042cc33e04355b9940b6463a592b`) voltou a terminar com saída `0`; o comparador voltou a dar saída `2` e `semanticParity: true`. Persistiram dez desvios, todos nos três casos Git. Os três casos de Context mantiveram-se dentro dos limiares. Valores de latência em µs:

| Caso | Condição | Mediana base → repetição do candidato | P95 base → repetição do candidato |
| --- | --- | ---: | ---: |
| Git positivo | repetição | 2308132,5 → 2658167 (+15,2%) | 2783072 → 3471106 (+24,7%) |
| Git negativo | frio | 460973,5 → 678318,5 (+47,1%) | 577159 → 6640785 (+1050,6%) |
| Git negativo | repetição | 462795,5 → 633009 (+36,8%) | 626984 → 4331292 (+590,8%) |
| Revogação Git | frio | 450841,5 → 758902 (+68,3%) | 507346 → 11337689 (+2134,7%) |
| Revogação Git | repetição | 426356 → 780706,5 (+83,1%) | 502051 → 14577696 (+2803,6%) |

Recibos locais: `candidate-observation-repeat.exit`, `observation-comparison-repeat.exit` e `observation-comparison-repeat.txt`. A condição de paragem aplica-se independentemente de ainda não estar estabelecida a causa. Não se alterou o denominador, não se executou um terceiro lote e o corte D não foi iniciado. Uma medição adicional, com base e candidato alternados sob um protocolo revisto, é uma proposta para decisão do operador, não evidência já obtida.

## Comparação intercalada após nova autorização

Em `main@2e13fd0`, os hashes dos recibos anteriores e de 532 entradas comuns foram confirmados. O braço base reconstituiu o wrapper histórico com os bytes CRLF do manifesto corrigido (`2371204b893cd64abfdf89c3dc2a51d30a0fe456d14ca9ec21049591b374b468`) e não continha `stage-observation.js`. O braço candidato usou o wrapper `28a6a36923aef186ee305ebfcf9f029e9bc65a62fa238245420f71915bb61679` e o módulo `b31b3689aa3b0b26251d953e57b78ffb137e72fc9162668d9bd57da6d13e0bef`. Ambos usaram a mesma `.git` só de leitura, o parser corrigido, o lockfile, a fixture e as funções medidas originais. A atestação de conteúdos coincidiu antes e depois do lote.

Os seis casos foram executados com 30 pares por variante, sem exclusão de amostras e sem instrumentação por comando no gate. As condições frio/repetição alternaram; cada variante iniciou 15 vezes cada condição, sem duas medições em simultâneo. Processo novo por amostra fria; um processo persistente por caso/variante com um aquecimento. A cache do SO continuou não controlada. O comparador original confirmou `semanticParity: true`, `exceedsLimits: []`, saída `0`; os oráculos, a proveniência e os contadores coincidiram também com a referência histórica. O maior aumento de mediana foi **5,02%** e o maior aumento de p95 **14,13%**, ambos em Context sem ICM em repetição, abaixo dos limites de **10%** e **20%**. Valores em µs:

| Caso | Frio mediana base → candidato | Frio p95 base → candidato | Repetição mediana base → candidato | Repetição p95 base → candidato |
| --- | ---: | ---: | ---: | ---: |
| Git positivo | 2468760,5 → 2457562 | 3068643 → 2998865 | 2438389 → 2450527,5 | 2928376 → 2944221 |
| Git negativo | 593602,5 → 587831 | 709298 → 691539 | 573339,5 → 549946,5 | 689679 → 690592 |
| Revogação Git | 500265,5 → 507627 | 633360 → 628776 | 533686 → 483505,5 | 627428 → 625340 |
| Context com ICM | 72711,5 → 72063,5 | 87187 → 79125 | 29766,5 → 30789,5 | 35178 → 39501 |
| Context sem ICM | 65103 → 64955 | 71003 → 78548 | 28758,5 → 30201,5 | 37021 → 42253 |
| Alteração de fonte | 59252 → 59264,5 | 64437 → 66707 | 17452,5 → 17952,5 | 19903 → 21609 |

Recibos: `interleaved-gate-base.json` (`4a7b0bac83f74d8d09d8061e64d088fcc7ce8eb12365ebceec944c8912232333`), `interleaved-gate-candidate.json` (`ce1189deb5cf808d9c5d9a0a49ba3af6d3fd28ff8bd5c805ff4b254c7129bf25`), `interleaved-gate.jsonl` (`84907e643170ca87369199e21ad170011ba543d9baebf2cc74ef180e809a8748`), `interleaved-comparison.txt` e `interleaved-source-attestation-before.json`/`-after.json`. Tempo de parede do lote: 10:44,74.

**Diagnóstico, não usado para aceitação:** depois do gate, `interleaved-git-diagnostic-{base,candidate}.json` registou duração individual de **1856 comandos Git nas amostras**, além dos aquecimentos, em oito pares por variante nos três casos Git. Oráculos e contadores iguais; saída `0`, 2:01,78 de parede. Este lote não identifica a causa dos desvios dos lotes anteriores; estes não se reproduziram no ensaio contrabalançado. Não se infere um ganho de desempenho.
