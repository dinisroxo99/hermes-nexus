# NEX-STAB-01 — Estabilizar a retoma ICM e o verificador de fronteiras

- **Estado e etapa:** [04 — Validação](../../docs/workflows/icm/04-validacao/CONTEXT.md) concluída localmente para a [adenda corretiva M5](#adenda-corretiva-m5-sobre-70128a9), limitada a C e D. Aceitação humana pendente. A aceitação original em `386447b` e o NO-GO da revalidação em `70128a9` são registos distintos.
- **Responsáveis:** coordenação do Nexus pelo plano, integração e recibos; autor por corte; revisor independente para SPEC e QUALIDADE; operador para decisões de contrato e aceitação.
- **Base técnica e dependências:** `main@0be785ed80cbf45725536969c9e0682cfb591614`. O operador aceitou o NO-GO do M6 para `ea5fb2d..0be785e`, sem reabrir as aceitações da [NEX-ARCH-04](NEX-ARCH-04.md#aceitação-do-operador) e da [NEX-ARCH-05](NEX-ARCH-05.md#aceitação-do-operador). Fontes normativas: [retoma por ID](../../docs/project-intelligence/icm-task-resumption.md#precedência-e-limites) e [regras de fronteira](../../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#automated-boundary-checks).

## Pedido e limites

Corrigir cinco achados do M6, sem expansão funcional. A retoma continua a interpretar observações autorizadas de um único repositório, sem iniciar ações. O verificador continua estático e protege as fronteiras declaradas, sem executar os módulos que analisa nem pretender modelar todo o runtime. Preservar exports, formato dos envelopes, códigos existentes, gramática ICM, orçamentos, seleção de testes e workflow da CI Lite. Alterar apenas o significado dos resultados que hoje contrariam o contrato. Não alterar formatos de evidência, âmbitos de leitura, dependências, instalação ou serviços.

A [fila de estabilização](../../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06) regista NEX-STAB-02 a 05 separadamente. Essas propostas e a NEX-ARCH-06 não são trabalho autorizado por esta ficha.

## Diagnóstico M6 e evidência de partida

O `parecer-m6-atualizado.md` e os recibos existentes da execução local `m6-lf.FBIETNOy` são as entradas, não novos resultados deste M2. O resumo nesta ficha permite retomar sem depender do scratch; se um recibo deixar de estar disponível, indicar a lacuna e não o reconstruir. Não versionar conteúdo bruto dos recibos.

**Evidência fornecida pelo operador:** CI Lite remota #234 passou em `0be785e`. Não houve verificação remota nesta execução M5. Este resultado refere-se à base e não valida a estabilização.

| Referência local | O que demonstra na base |
| --- | --- |
| `readiness-matrix.json` · SHA-256 `71e8eb416d903fbde2198ffa9f8174c3e5fffccf5dd0334c852521f80770a978` | Nove casos: em Plano, Implementação e Validação, só o resumo referenciado, sem artefacto distinto nem recibo, dava `ready_for_review`. Só o fallback canónico de Plano é autorizado. Os controlos com entrada omitida deram `blocked / input_missing`; a referência a um ficheiro integral observado deu `ready_for_review`, o que não comprova por si o seu papel de artefacto. |
| `suite.tap` · SHA-256 `df9d118aa6a475544186e4c6050cdfd58afedafd952729e151915f66fa7d0f40`; `blobs-before.json`; `previous-failure-inputs.json` | Réplica LF: 953 entradas idênticas aos blobs, `npm run check` saiu a 0 e a suite Node deu 2302 aprovados, 0 falhas e 18 ignorados de 2320. Os oito casos anteriores passaram sem mudar a seleção; nos ficheiros implicados, a representação física CRLF diferia dos blobs LF. Preservar os oito no registo histórico de 05, sem aceitá-los como tolerância na réplica LF. |
| `architecture.json`; pareceres `deleg_598ca89e` e `deleg_49a0e4a6` | CLI na base: 1628 arestas, 0 diagnósticos. B e C são achados estáticos da retoma; D e E são lacunas estáticas do verificador e da política, não prova de aresta proibida presente em produção. |
| `runtime/uv-plugin/plugin.stdout` e `packages.json` | Passo Python da CI Lite: 354 aprovados e 2 ignorados de 356 selecionados, com as duas exclusões originais. Python 3.12.3, `httpx` 0.28.1 e `httpcore` 1.0.9, mais dependências selecionadas e verificadas no M6. Recibo reutilizável para o âmbito inalterado; não prova validação remota. |

## Cortes e critérios de aceitação

### A — Distinguir resumo de artefacto obrigatório

**Causa:** `inputsFor` valida a referência documental; a verificação posterior em `visit` usa a lista de fallback para despromover entradas. A lista está vazia precisamente nas etapas sem substituição admitida. Confunde a existência da referência com a sua suficiência para a etapa (`src/icm/task-resumption.js:104–138,175–185,223–229`; `src/icm/task-declarations.js:121–130`).

**Responsabilidade e ficheiros:** o núcleo em `src/icm/task-resumption.js` distingue existência, admissibilidade e suficiência. Tocar em `src/icm/task-declarations.js` só se a distinção tiver de ser obtida a partir da declaração já reconhecida. Reusar os contratos 02 (`pedido`, `diagnostico`), 03 (`diagnostico`, `plano`) e 04 (`plano`, `implementacao`) como oráculos; não os alterar neste corte. Regressões em `tests/icm-task-resumption.test.js`; `tests/icm-task-resumption-local.test.js` é controlo do adaptador.

**RED/GREEN:** reproduzir a falsa prontidão nas duas etapas sem fallback, mantendo os três casos de Plano como controlos (resumo canónico, entrada omitida e artefacto admissível). Em Implementação e Validação, só um resumo não verifica uma entrada que exige artefacto: `blocked / input_missing` se a ausência for comprovada, `indeterminate` se o suporte não puder ser verificado. Um artefacto admissível, observado e vinculado ao papel exigido continua a permitir `ready_for_review` quando as demais condições passam. Preservar o fallback apenas para `pedido`/`diagnostico` no Plano canónico e a impossibilidade de substituir recibo inválido, ambíguo ou obsoleto; uma execução declarada mas inobservável não fica certificada pelo resumo.

**Compatibilidade e prova:** usar observações e motivos existentes; não deduzir o papel do ficheiro pelo nome, extensão, cabeçalho, texto livre ou mera presença, nem passar a exigir recibo quando o contrato só exige artefacto. O recibo do corte identifica etapa, tipo de entrada admitida, `inputs`, `resolution`, `reason`, `readiness` e tipo de evidência, incluindo a paridade do Plano histórico. Se o perfil existente não comprovar o papel, devolver `indeterminate`, conforme a [decisão do operador](../execucoes/NEX-STAB-01.md#decisões-do-operador), sem inventar um formato.

**Microcommit e reversão:** `fix(icm): require stage artifacts for resumption readiness`; código e regressões juntos. Reverter o corte e os seus testes, sem migração; reavaliar C caso consuma a distinção introduzida em A.

### B — Preservar recusas e limites no envelope

**Causa:** uma recusa no percurso da dependência obrigatória pode ser reduzida a `dependency_unverified`. A projeção deduz a resolução fatal apenas do primeiro diagnóstico ordenado, podendo ocultar `reference_denied` ou `limit_exceeded` atrás de um diagnóstico concorrente (`src/icm/task-resumption.js:72–75,141–159,198–229`).

**Responsabilidade e ficheiros:** `src/icm/task-resumption.js` propaga o facto pelo ramo obrigatório e distingue a decisão do envelope da ordenação dos diagnósticos. Regressões em `tests/icm-task-resumption.test.js`; `tests/icm-task-resumption-local.test.js` protege as recusas e revalidações do adaptador. Sem alterar a recolha nem `src/projects/icm-task-source.js`.

**RED/GREEN:** cobrir recusa e limite isolados; em dependência obrigatória, combinar recusa com outra lacuna e limite com diagnóstico que possa precedê-lo. Confirmar `refused / reference_denied / indeterminate` e `unavailable / limit_exceeded / indeterminate`, respetivamente, nunca `resolved` por concorrência ordinária. Com ambos obrigatórios, preservar os dois diagnósticos admissíveis e escolher um único motivo coerente e determinístico segundo a precedência do contrato (ver decisão B); permutar a ordem de entrada. Em ramos opcionais, assinalar a lacuna sem promover o ramo a requisito; provar que os limites inclusivos não foram alterados.

**Compatibilidade e prova:** conservar a recusa opaca `access_changed` acima de `base_changed` e ambos acima dos diagnósticos da recolha; confirmar que uma referência inadmissível não é lida e que recusas opacas não devolvem fontes ou resultados parciais. O recibo mostra o trio do envelope, diagnósticos exigidos e concorrentes, e controlo opcional; não publicar paths recusados não admissíveis. Não criar códigos ou campos.

**Microcommit e reversão:** `fix(icm): preserve mandatory resumption refusals and limits`; reversão do código e das regressões de B, com nova verificação de A/C por partilharem a projeção.

### C — Vincular a base à evidência usada

**Causa:** `selectTaskReceipt` valida vínculos e usa a cadeia de recibos para determinar etapas satisfeitas; `base.contents` só enumera documentos recolhidos diretamente. Recibos e vínculos de etapas anteriores em memória podem influenciar a decisão sem a projeção identificar todas as origens usadas (`src/icm/task-declarations.js:150–189,193–229`; `src/icm/task-resumption.js:175–177,214–231`). O adaptador Git atual não recolhe recibos locais (`src/projects/icm-task-source.js:242–253`).

**Responsabilidade e ficheiros:** `src/icm/task-declarations.js` identifica a cadeia selecionada e os vínculos consumidos; `src/icm/task-provenance.js` reconcilia e projeta as origens autorizadas; `src/icm/task-resumption.js` aplica essa prova à decisão. Regressões em `tests/icm-task-resumption.test.js`, `tests/icm-task-resumption-provenance.test.js` e `tests/icm-task-resumption-local.test.js`; o adaptador Git não muda nem ganha leituras ou fontes. Ver [contrato aditivo](../../docs/project-intelligence/icm-task-resumption.md#proveniência-das-origens-utilizadas--nex-stab-01-corte-c).

**RED/GREEN:** partir da regressão da etapa anterior na cadeia, mantendo as mesmas observações documentais. Omitir ou variar isoladamente a origem verificada do recibo, do contrato ou da entrada de que a condição depende. Demonstrar, conforme o caso, que muda a identidade de conteúdo projetada ou que a condição deixa de estar verificada; não aceitar a mesma base completa para provas diferentes. Inverter ordem de itens, cobrir duplicados coerentes, origens incompatíveis para o mesmo caminho, revisão/worktree erradas e fontes não autorizadas. Não perder a prova de uma dependência válida nem promover recibos históricos, candidatos descartados ou fontes de outro âmbito a evidência utilizada.

**Compatibilidade e prova:** preservar `base.contents` (`path`/`oid`, ordem estável e deduplicação) como inventário da recolha documental direta. A extensão aditiva aprovada distingue Git/local por origem utilizada e liga o caminho relativo e a identidade de conteúdo verificada à base e à evidência usada. A autocitação do recibo não é verificação. Em caso de conflito ou suporte desconhecido, não declarar prova completa; conservar as recusas aplicáveis, sem divulgar conteúdo, caminhos absolutos ou origens de fora da concessão. Incluir controlo offline do adaptador Git sem alterar as suas leituras, permissões ou fontes.

**RED histórico de M5:** variar apenas o OID do recibo anterior consumido deixou a condição verificada e o envelope inalterado. A seleção de retoma na réplica LF registou 35 aprovações e uma falha intencional. A lista `{path, oid}` não distingue, por entrada, um blob Git e um ficheiro local. A correspondência com `observed.bindings` em memória não comprova a origem do recibo.

**Decisão do operador:** extensão aditiva aprovada, incluindo implementação, RED/GREEN, revisão independente e atualização contratual. Não criar leitores, autorizações ou formatos persistidos. Os consumidores que precisarem de certificar cadeias passam a usar a proveniência; `base.contents` mantém o significado atual.

**Microcommit e reversão:** `fix(icm): bind resumption provenance to the evidence used`; reverter apenas código e regressões de C primeiro, sem migração de dados. Se A ou B forem efetivamente pré-requisitos no diff, reverter na ordem inversa da integração. Não usar reversão como dispensa de um critério de entrega.

### D — Cobrir carregamentos diretos e indiretos identificáveis

**Causa:** `resolveConst` é usado nalgumas famílias de carregamento, mas não de forma consistente nas restantes já reconhecidas, incluindo `getBuiltinModule`. Uma referência estática indireta pode desaparecer sem aresta nem `unverifiable` (`scripts/architecture-boundary-loads.mjs:99–134,146–158`).

**Responsabilidade e ficheiros:** o reconhecimento de carregadores e a resolução estática pertencem a `scripts/architecture-boundary-loads.mjs`; `scripts/check-architecture-boundaries.mjs` só recebe ajuste se a integração do diagnóstico existente o exigir. Regressões defensivas em `tests/architecture-boundaries.test.js`; se o limite estrutural impedir essa extensão, propõe-se `tests/architecture-boundary-load-coverage.test.js` apenas para a nova cobertura de carregamentos, sem mover casos existentes. Não alterar a política para tornar este corte verde.

**RED/GREEN:** usar fixtures sintéticas não executadas, com controlos: formas diretas e indiretas estaticamente identificáveis da mesma família devem produzir o mesmo alvo e decisão, com posição da chamada real. Se a origem do carregador é reconhecida mas o operando/contexto não é verificável, emitir `unverifiable`, com origem e cadeia, sem certificar ausência. Manter resultados para imports estáticos/dinâmicos literais, reexports, CommonJS, built-ins e bindings locais homónimos; nem confundir um nome local com o carregador real, nem ampliar o corte para um interpretador de aliases arbitrários em runtime.

**Compatibilidade e prova:** conservar TypeScript do lockfile, CLI, schema, limite de travessia, regras de resolução e travessia YAML. Juntar RED/GREEN por família afetada e inventário da CLI real: explicar qualquer delta de arestas/diagnósticos face à base, não exigir a contagem antiga como oráculo de correção. Se aparecer dependência proibida real que não é um erro do verificador, parar e apresentar a cadeia; não criar dispensa nem refatorar o produto neste corte.

**Microcommit e reversão:** `fix(architecture): check identifiable indirect loads`; reverter a mecânica e os seus testes em conjunto. A política de E deve continuar verificável com as formas que já funcionavam na base.

### E — Alinhar a política real com os papéis dos módulos

**Causa:** `selection-independent` não inclui `src/lib/symbol-target-completeness-witness.js`, que a própria política classifica como produtor. `producers-independent` não inclui `src/lib/compare-observed-tasks.js`, apesar de ser composição de Intelligence. O verificador só aplica as regras do manifesto (`docs/project-intelligence/architecture-boundary-exceptions.json:24–44`).

**Responsabilidade e ficheiros:** `docs/project-intelligence/architecture-boundary-exceptions.json` é o manifesto finito; `tests/architecture-boundaries-policy.test.js` exerce a regra carregada do ficheiro real. Reconciliar a classificação e as proibições pertinentes, começando pelos dois alvos identificados. Distinguir produtor, caso de uso/composição e contrato puro pelas responsabilidades e arestas, não só pela pasta ou nome. Um desvio real fora dos cortes propostos exige decisão; não editar os módulos classificados para passar o verificador.

**RED/GREEN:** para cada par regra/alvo, uma ligação direta e outra transitiva por reexport devem reprovar, com regra, origem, alvo e cadeia. Um contrato admitido, selecionado do manifesto real, deve continuar permitido; validar que as exceções existentes por cadeia exata não dispensam novos caminhos. Abranger as direções produtor/seletor e produtor/Intelligence sem duplicar o manifesto em testes sintéticos desligados da política real.

**Compatibilidade e prova:** sem alteração de schema, raízes/prefixos genéricos, resolução de pacotes, travessia YAML ou novas exceções para obter verde. Preservar a justificação e o âmbito das exceções exatas ainda necessárias; se a alteração exigir modificar alguma, escalar com a cadeia e o efeito. Guardar matriz das classificações, RED/GREEN das regras reais e resultado da CLI de todas as regras (sem diagnósticos inexplicados ou cobertura parcial).

**Microcommit e reversão:** `fix(architecture): align boundary policy with module roles`; reverter manifesto e testes de política juntos, sem reverter D. A alteração e as regressões usam arestas estáticas já suportadas, permitindo verificar E na base do verificador.

## Sequência, integração e validação final

- **A → B → C:** mesmo dono ou transferência explícita dos ficheiros comuns de retoma e fixtures. Cada corte leva a própria regressão e deve passar os controlos precedentes. São microcommits distintos, mas a independência de reversão do mesmo ficheiro é condicional ao diff real.
- **D e E:** dono distinto para a mecânica e para manifesto/testes de política. E usa a mecânica já suportada na base e não depende tecnicamente de D; integrar D antes de E e verificar ambas no grafo real. Reservar a integração A–E à coordenação. Não criar uma camada partilhada só para separar commits.
- **Gate final obrigatório:** réplica local descartável, limpa, com histórico Git local completo e bytes LF idênticos aos blobs da base. Aplicar só o delta aprovado, registar hashes dos ficheiros alterados/novos e verificar a restante árvore contra Git; se já houver revisão integrada autorizada, verificar os blobs dessa revisão. Confirmar os dois commits/árvores, os três documentos positivos e a ausência real do catálogo negativo com o preflight existente; um TAP positivo isolado não prova essa precondição. Montar apenas dependências offline já verificadas, em leitura, e confirmar isolamento e versões; sem `npm ci` ou instalação. Usar os comandos e limites propostos no [contrato](../execucoes/NEX-STAB-01.md#implementação-testes-e-revisão).
- **Resultado exigido:** após RED/GREEN por corte, executar na réplica o verificador, o check e a seleção Node integral existente. Exigir saída 0, zero falhas, presença das regressões novas e nenhuma alteração não autorizada à seleção ou aos ignorados. Reutilizar recibos Python e demais provas M6 quando as entradas, a seleção e o ambiente daquela prova continuarem válidos; não refazer a auditoria geral. Associar comandos, saídas, seleção, hashes, revisão, ambiente, limites e pareceres SPEC/QUALIDADE ao delta efetivamente validado. Não declarar CI remota, aprovação do operador ou autorização de publicação.

## Aceitação do operador

O operador aceitou formalmente os cortes A–E em `386447b` e executou os seis microcommits, confirmados no histórico local: `c8dbcca` (A2), `1e420d5` (B3), `65e727b` (C), `a6de85b` (D3), `da9f972` (E) e `386447b` (documentação da validação). Os dez blobs técnicos da revisão aceite coincidem em SHA-256 com o manifesto da réplica LF testada. Esta comparação não é uma nova execução da suite na revisão aceite.

**Evidência preservada:** A–E passou SPEC e QUALIDADE independentes. C, ciclo 2: RED com 78 aprovações e 5 falhas intencionais; GREEN dirigido com 83 aprovações, zero falhas e zero ignorados. Na réplica LF preparada a partir de `33f1031`, o preflight histórico e `npm run check` saíram a 0; paridade 67/67; verificador com 1630 arestas e zero diagnósticos; suite Node com 2379 aprovações, zero falhas e os mesmos 18 ignorados do M6 anterior (2397 testes). TAP integrado SHA-256 `2a74f4fe1eae06f33ddf85789df769eb4c8de9ff446d07fedb08e82c8e083a7d`. A CI Lite #234 é evidência fornecida pelo operador sobre `0be785e`, não validação da estabilização em `386447b`.

## Passagem de trabalho

**M5 original:** [contrato](../execucoes/NEX-STAB-01.md) aprovado em `33f1031`, validação integrada e aceitação formal em `386447b`. O microcommit documental `70128a9` registou o encerramento sem mudar o código aceite.

**M6 consolidado sobre `70128a9`: NO-GO.** A, B e E ficaram fechados. C introduzia uma regressão reproduzida: uma observação opcional inconclusiva invalidava uma prova obrigatória já atestada. D ainda perdia a origem de bindings TypeScript `import-equals` em chamadas subsequentes; o achado era estático. O NO-GO aplica-se ao parecer técnico, não descreve o estado do remoto.

**Evidência fornecida pelo operador:** CI Lite remota #235 passou em `70128a9`, por push da conta `dinisroxo99`. Não foi consultada nesta adenda e não valida as novas correções. A #234 continua a referir-se à base `0be785e`.

## Adenda corretiva M5 sobre `70128a9`

O operador autorizou corrigir apenas os dois bloqueadores de C e D, com RED/GREEN, validação offline LF e revisão independente SPEC antes de QUALIDADE. A, B e E não foram reabertos. Sem mudança de contrato público, dependências, CI, permissões ou exceções. Sem instalação, staging, commits, push, rollout ou sucessores.

| Corte | Evidência da adenda |
| --- | --- |
| C — Isolamento da prova obrigatória | RED na base: 41 passaram, 3 falharam (`unknown`, `unavailable`, `limit` opcionais). A SPEC detetou perda de ausência confirmada após leitura inconclusiva (RED 45/47); a QUALIDADE detetou perda de identidade verificada por metadados inconclusivos, ou falso `base_changed` na ordem inversa (RED 47/49). GREEN final de retoma: **94/94**. As regressões permutam dependências, recibos e ordem de observação. Não mudam os limites, recusas nem o contrato de `base.contents` e `base.provenance`. |
| D — Binding TypeScript `import-equals` | RED antes de alterar o verificador: 12 passaram, 1 falhou por falta de aresta na chamada subsequente. GREEN final de fronteiras: **36/36**. A regressão verifica alvos estáticos, `unverifiable`, posição, origem, cadeia e homónimos locais. |

**Gate LF final:** réplica offline de `70128a9`, 953 entradas intactas e seis ficheiros técnicos reconciliados com o checkout. Node 22.22.2, npm 10.9.7 e 48 metadados de dependências pré-existentes conferidos com o lockfile, sem instalação. Preflight histórico, verificador, `npm run check`, paridade e suite saíram a 0. Paridade **67/67**; verificador **1630 arestas e zero diagnósticos**, inventário idêntico ao gate LF aceite. Suite Node: **2391 passaram, zero falharam e 18 ignorados de 2409**, com os mesmos ignorados e as 12 regressões da adenda aprovadas. TAP SHA-256 `241fd3d233a2b34dc6f0e7d53cd2b0901943936123fc7f631da3bb7e10e6c494`; manifesto antes/depois idêntico, SHA-256 `c649011d5af3737305db648fe39e73c296321cefb4e05ec880f7887803e5c77c`. O passo Python não foi reexecutado.

**Revisão independente final:** SPEC → QUALIDADE aprovou C e D sobre os blobs do gate LF. Riscos residuais não bloqueantes: em C, os casos de metadados inconclusivos na cache exercitam `unavailable`; `unknown` e `limit` usam a mesma guarda mas não foram ensaiados com esses metadados. Em D, a guarda `isTypeOnly` foi revista estaticamente, sem ensaio novo específico. O verificador continua limitado às formas estaticamente identificáveis.

**Aceitação e integração:** o operador aceitou formalmente a primeira adenda M5 e executou `56db714` (C), `42638cb` (D) e `2fb1616` (documentação). A M6 reconciliou os seis blobs técnicos com o manifesto LF anterior. Esta aceitação não substituiu a revalidação nem autorizou publicação.

**M6 consolidado sobre `2fb1616`: NO-GO.** D ficou fechado; A, B e E permaneceram preservados. C continuou bloqueado: uma consulta opcional `verified` com `coverage: unknown` e sem origem podia invalidar a prova obrigatória atestada. A sonda offline passou **1/3** na candidata e **0/3** em `70128a9`; na candidata, só a ordem chave → documento preservou a prova. As duas variantes `type-only` de D passaram e não foram reabertas. O parecer refere-se à prontidão para publicação, não ao estado remoto nem ao rollout.

## Segunda adenda corretiva M5 sobre `2fb1616`

O operador autorizou corrigir exclusivamente C. O trabalho distingue cache por modalidade e factos observados: uma observação opcional inconclusiva não prova nem contradiz uma cadeia obrigatória atestada; ausência, ambiguidade, recusas, conflitos e limites aplicáveis conservam o tratamento contratual. A adenda não autoriza novas leituras no adaptador Git, alterações a contratos públicos, permissões, armazenamento, CI, staging, commits, publicação, rollout ou sucessores.

**Causa e casos:** uma única entrada de cache era simultaneamente utilizada para reutilizar respostas e decidir o que fora observado. Uma chave sem `coverage` podia substituir uma leitura documental nunca efetuada; uma chave `verified/unknown` podia substituir a observação anterior sem estabelecer identidade. O fornecedor Git devolve `verified/unique` com bytes e OID para uma chave positiva, `verified/absent` ou `verified/ambiguous` quando a cobertura o confirma, e `verified/unknown` quando não a demonstra. A leitura documental positiva não exige cobertura da chave. `unknown`, `unavailable` e `limit` são inconclusivos; os metadados dessas respostas não são origem. `missing`, `ambiguous` e `denied` não são lacunas inconclusivas. Os recibos, vínculos e origens independentes continuam a ser observados apenas em memória, com a mesma identidade de base.

**Ciclos:** RED inicial: 41 passaram, 36 falharam de 77; GREEN dirigido: 171/171. A SPEC encontrou um conflito ocultado por uma entrada documental de recibo opcional e a aceitação de uma atestação cuja base tinha mudado. Ciclo 2: RED 78/80, GREEN 174/174; a reapreciação encontrou um conflito com aprovação documental obrigatória sem recibo obrigatório, e a relabelagem de prova se ambas as bases mudassem juntas. Ciclo 3: RED 84/94, 10 falhas de asserção, GREEN dirigido **188/188**. Os controlos adicionais cobrem recusas sem segunda solicitação, divergência de bytes e precedência de `access_changed` perante alteração de base.

**Gate da candidata do ciclo 3:** réplica LF isolada, 957 blobs intactos e três caminhos técnicos reconciliados antes/depois. Node 22.22.2, npm 10.9.7 e 48 metadados conferidos com o lockfile, sem instalação. Preflight histórico, `npm run check`, paridade, verificador e suite Node saíram a 0. Paridade **67/67**; verificador **1630 arestas e zero diagnósticos**, só mudou a posição de um import. Suite Node: **2485 passaram, zero falharam e 18 ignorados de 2503**; as 94 regressões estão presentes e os mesmos testes continuam ignorados. TAP SHA-256 `4aa839d9ee4a2ce1aaca9ff406c0ac1ab0e1fa2d117bb255bc76fe1aca36ad3d`; manifesto SHA-256 `148e479e15059ca71d512d8b3e882dce44ea7bf5fd4be1ffa169f02b7b3503b0`. Comparação Git offline: os envelopes e as sequências de operações coincidem com `2fb1616` para a revisão positiva, a negativa e dois controlos de limites. Python e CI remota não foram reexecutados.

**SPEC final: bloqueada (ciclo 3/3).** O gate verde não cobre uma observação de catálogo `verified/unique` com uma origem de caminho divergente e sem bytes. A candidata deixa essa observação chegar à validação da ficha e devolve a origem inadmissível. Sonda diferencial offline, com caminho exclusivamente sintético: `2fb1616` devolveu `catalog_coverage_insufficient` sem o marcador; a candidata devolveu `invalid_task_metadata` e incluiu o marcador em `source`. Nenhum caminho externo foi lido; o efeito demonstrado é a exposição no resultado. A guarda da identidade do caminho tem de anteceder qualquer uso de origem, mesmo quando não há bytes.

**Segundo bloqueador da SPEC (inspeção estática):** a reconciliação aplica a ausência confirmada aos vínculos dos recibos, mas não à origem documental da própria ficha obrigatória. Se a chave da ficha foi verificada e uma observação documental opcional retorna `missing` para o mesmo caminho, a candidata pode manter a dependência como `verified`, publicar a proveniência da ficha e devolver `ready_for_review`. A ausência confirmada deve entrar também na decisão sobre origens documentais obrigatórias; não se deve confundi-la com uma observação opcional inconclusiva. Não foi feita uma nova execução para este achado após a paragem do ciclo.

**Desfecho histórico desta adenda:** limite contratual de três ciclos atingido. A candidata ficou na réplica, sem QUALIDADE, aceitação ou revalidação M6. O NO-GO manteve-se nessa etapa.

## Encerramento no âmbito local/Git

O operador encerrou a NEX-STAB-01 sobre `2fb1616e41701bc433ca860b2eff867791e96f5f`. Aceitou C no percurso local/Git hoje utilizado e preservou as aceitações de A, B, D e E. O modelo de utilização é local e pessoal, num ambiente controlado com fornecedores internos de confiança. Nas próximas etapas, priorizar correção funcional, simplicidade, manutenção e cenários reais de utilização, sem reabrir trabalho aceite por cenários artificiais.

**Dívida técnica adiada, não corrigida:** na interface em memória, uma consulta opcional inconclusiva pode invalidar uma prova obrigatória de recibo já atestada independentemente e produzir um falso `indeterminate`. O adaptador Git atual não fornece recibos nem atestações de recibos. Reavaliar esta limitação se um consumidor do percurso em memória passar a fazer parte da utilização normal; não constitui bloqueador no âmbito aceite.

**Candidata estrutural arquivada sem promoção:** partiu de `2fb1616` e ficou na réplica, separada da revisão aceite. A seleção dirigida dessa candidata teve 136/136 aprovações e houve equivalência em 12 percursos Git comparados. A última SPEC registou uma promoção indevida de origem em memória e dois achados por inspeção estática sobre referências mutáveis. Não houve QUALIDADE nem gate integrado LF dessa candidata. Os achados e recibos mantêm-se históricos; nenhum ficheiro dessa candidata faz parte do fecho.

**Reapreciação documental M6: GO técnico para publicação Git de `2fb1616` e do microcommit exclusivamente documental de encerramento.** Este parecer substitui o NO-GO histórico **apenas** no âmbito agora aceite. A comparação dos seis blobs técnicos com o manifesto do gate LF da primeira adenda voltou a confirmar igualdade; reutilizam-se o preflight histórico, `npm run check`, paridade 67/67, 1630 arestas sem diagnósticos e a suite Node com 2391 aprovações, zero falhas e 18 ignorados de 2409. Não se executaram novos testes. A CI Lite #235 continua a ser evidência comunicada pelo operador para `70128a9`, não para `2fb1616`. O parecer não é um push nem aprovação de CI remota, rollout ou produção. A prova num segundo projeto e os restantes critérios de lançamento continuam separados.

**Próximo item previsto:** [NEX-STAB-02 — prioridade dos caminhos explícitos](../../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06). Não iniciado nem autorizado por este fecho.
