# ICM opcional e retoma por ID — NEX-ARCH-02

Contrato lógico **aprovado pelo operador em M4** após parecer independente favorável definitivo. A ficha `coordenacao/tarefas/NEX-ARCH-02.md` é o registo canónico da decisão. O contrato não descreve uma interface instalada, um formato de armazenamento ou uma autorização de execução. O primeiro caso é a retoma a frio no Nexus, num só repositório, sem Hermes, modelos, Context Pack ou análise global de código.

## Níveis de suporte ICM

ICM é uma capacidade adicional. A classificação aplica-se ao âmbito autorizado e à revisão observada; apresenta o nível mais alto demonstrado e, separadamente, capacidades verificadas, em falta ou desconhecidas, com fonte. Se não foi possível observar as fontes necessárias, **desconhecido não é «sem ICM»**. Os níveis descrevem a integração ICM, não a capacidade geral de análise nem permissões.

| Nível | Sinal mínimo verificável | O que não implica |
| --- | --- | --- |
| 0 — Projeto sem ICM | Observação suficiente sem documentação de projeto relevante ou estrutura ICM reconhecida. | Desativar identificação, descoberta, análise ou outras funcionalidades independentes. |
| 1 — Projeto com documentação básica | README, mapa ou regras de projeto reconhecidos, sem contrato de etapa validado. | Inferir etapas, dependências ou aprovações a partir de prosa. |
| 2 — Projeto com contratos ICM | Pelo menos um contrato reconhecido e válido, com etapa e entradas explícitas. | Catálogo de tarefas, retoma ou existência das entradas declaradas. |
| 3 — Workspace ICM completo | Catálogo inequívoco, fichas, contratos e convenções de referências/evidência ligados e verificáveis no workspace. | Todas as tarefas prontas, todos os recibos presentes ou autorização de execução. |
| 4 — Workspace ICM multi-repositório | Estrutura do nível 3 e composição explícita de vários membros registados, com identidade, revisão, worktree e verificação de acesso por membro. | Permissões herdadas ou cobertura de membros indisponíveis. Se faltar uma observação necessária, marcar incompletude e não certificar o nível 4. |

A ausência de ICM não impede registo, revisão, exploração, análise ou Impact onde as respetivas condições se cumpram. Context e outras composições podem usar as evidências disponíveis; só uma operação que precise de dados ICM, como a retoma por ID, recusa por falta da sua fonte. Um nível observado nunca dispensa a verificação dos requisitos da operação.

## Entrada e resultado

**Entrada:** `taskId` literal e contexto autorizado para ler um único repositório. O contexto é estabelecido pela fronteira de acesso; não é uma raiz fornecida pela ficha, um nome de perfil, um ID de execução ou uma permissão autoatribuída. Para o Nexus, o catálogo é `coordenacao/tarefas/<ID>.md`: o nome deve corresponder exatamente ao ID declarado. `STATUS.md` e índices derivados apenas encaminham e não substituem a ficha. Aceitar, nesta proposta, IDs de até 64 caracteres ASCII com padrão `^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$`, sem conversão de maiúsculas, remoção de espaços ou interpretação como caminho. O ID local de uma execução, quando existir, é uma referência distinta e explícita.

| Campo lógico | Conteúdo e fonte |
| --- | --- |
| `resolution`, `reason`, `source` | `resolved`, `not_found`, `unavailable`, `ambiguous` ou `refused`; motivo principal (ou `null`); ficha canónica quando inequívoca. Uma origem refere um caminho relativo, eventual âncora e vínculo ao conteúdo observado. |
| `base` | Identidade do repositório, worktree, revisão e identidade do conjunto de conteúdos consultado; distinguir fontes versionadas de locais e identificar a versão da política. Igualdade de `HEAD` não é igualdade de conteúdos. |
| `declared` | Etapa e estado da ficha, sem os substituir pelo que foi observado. |
| `inputs`, `dependencies` | Nome ou ID, obrigação, referência admitida e estado: `verified`, `missing`, `invalid`, `stale` ou `unknown`. A ausência opcional é assinalada mas não bloqueia. |
| `evidence` | Última evidência verificável e respetivo tipo (`documentary` ou `technical`), vínculo e lacunas. Sem prova, devolver `null` para a evidência; não reconstruir recibos. |
| `approval` | Decisão documentada, âmbito e fonte, ou `null`. Confirmar que a declaração existe não equivale a certificar a autoridade do seu autor nem a autorizar execução. |
| `readiness`, `next` | `ready_for_review`, `blocked` ou `indeterminate`, com ação informativa ou `null`. Não existe `ready_to_execute`; estado de runtime não é inferido. |

### Proveniência das origens utilizadas — NEX-STAB-01, corte C

Extensão aditiva aprovada para o envelope de retoma. `base.contents` continua a inventariar a recolha documental direta como `{ path, oid }`; não passa a incluir recibos da cadeia técnica só porque foram utilizados. `base.provenance` identifica as origens verificadas utilizadas e liga-as à identidade de repositório, worktree, revisão e política da mesma `base`.

- Cada origem tem `kind` (`git` ou `local`) e `path` relativo e autorizado. Uma origem Git tem `oid` de blob; uma origem local tem `digest` SHA-256 dos bytes observados. Uma referência ancorada usa `anchor` separado quando verificado. A ordem dos resultados é ordinal por caminho e âncora; utilizadores da mesma origem são agrupados sem duplicados.
- `usedBy` vincula a origem a `taskId` e ao papel (`task`, `contract`, `input`, `approval`, `receipt`, `receipt_contract`, `receipt_input`). Inclui `stage`, `input`, `executionId` e `receiptId` conforme aplicável. A prova técnica abrange a cadeia selecionada, os contratos e as entradas efetivamente vinculados; não abrange recibos históricos, concorrentes descartados ou fontes de outro âmbito.
- A origem de um recibo e os seus vínculos exigem observação independente, vinculada à mesma base autorizada e à tarefa, execução, recibo, etapa e elo anterior. A autocitação do recibo e a concordância com o vínculo em memória não bastam. Uma origem obrigatória em conflito ou não verificável não sustenta a condição; aplica-se `indeterminate` sem divulgar a prova inadmissível. Uma lacuna estritamente opcional não bloqueia a raiz. As recusas opacas não devolvem `base` nem proveniência.

Na interface em memória, `observations.receiptProvenance` contém `base` (repositório, worktree, revisão e política) e `runs` (um `Map` por `taskId:executionId`, cujo valor é outro `Map` por ID de recibo). A observação verificada do recibo traz `status`, `stage`, `previous`, `source`, `contract` e `inputs` (um `Map` por nome). Cada origem observada usa `{ kind, path, oid, anchor? }`; o `oid` da origem local transporta o SHA-256, projetado como `digest` em `base.provenance`. A observação tem de vir da fronteira autorizada, não do próprio recibo.

Esta extensão não cria um formato persistido, não concede acesso e não introduz um leitor de recibos. O adaptador Git continua a observar apenas os documentos autorizados da revisão fixada e a revalidar a recolha. As entradas de `base.provenance` não devolvem bytes, caminhos absolutos nem dados de fora da concessão. As identidades preexistentes `base.repository` e `base.worktree` mantêm a sua representação, que pode incluir caminhos absolutos no adaptador Git.

## Identificação estruturada da tarefa

Uma ficha tem uma única declaração canónica, com esquema reconhecido na política de leitura. O mínimo lógico é: **ID literal**, **etapa declarada** (ID e referência inequívoca ao contrato), **estado declarado** (valor do vocabulário do esquema), **entradas** (nome → referência admissível quando declarada pela ficha) e **dependências** (ID, obrigatoriedade e condição explícita referida pelo contrato, por exemplo, uma etapa com evidência verificada). Declarar explicitamente uma lista vazia quando não há dependências. A execução anterior é uma referência distinta, facultativa salvo exigência do contrato; se indicada, tem de identificar inequivocamente os recibos aplicáveis. Aprovações, quando declaradas, identificam decisão, âmbito e fonte, sem conceder acesso.

Um leitor limitado valida tipos, vocabulário, correspondência com o ID pedido e presença dos campos obrigatórios; não resolve duplicados por precedência implícita, não expande aliases e não deduz valores da prosa. Metadados obrigatórios ausentes, incompatíveis ou malformados dão `invalid_task_metadata`, sem prontidão; não equivalem a «nenhuma dependência» ou «nenhuma execução». Alternativas por decidir: frontmatter com esquema estrito, bloco estruturado delimitado na própria ficha, ou manifesto lateral ligado de forma inequívoca à ficha. Em qualquer alternativa, há uma só declaração de autoridade, com a mesma validação e proveniência; texto livre continua a servir o leitor humano. Nenhuma alternativa fixa transporte ou armazenamento.

## Precedência e limites

1. **Acesso e identidade primeiro; consulta direta por ID.** Sem autorização verificável, devolver recusa opaca antes de ler o catálogo. Validar o ID e consultar diretamente a chave exata no catálogo autorizado; no Nexus, o destino é `coordenacao/tarefas/<ID>.md`. Não exigir enumeração global; a consulta dirigida deve demonstrar cobertura para esse ID, tanto para afirmar unicidade como ausência. Isso exige um domínio de chaves autoritativo e resolução exata, incluindo as colisões de maiúsculas/minúsculas ou equivalências de caminho relevantes para a plataforma. Dois candidatos admissíveis confirmados dão `task_ambiguous`; se o catálogo estiver disponível mas a consulta não demonstrar cobertura da chave (mesmo tendo encontrado um candidato), devolver `catalog_coverage_insufficient`. Não escolher por ordem de leitura nem procurar raízes alternativas. Um índice só pode auxiliar se vinculado à mesma base e com cobertura demonstrável para a chave; nunca substitui a ficha. ID declarado divergente é `identity_mismatch`.
2. **A ficha declara; o contrato determina requisitos.** Ler a etapa indicada e só referências previstas pelo contrato e autorizadas pela política de leitura. Recusar links externos, fugas da raiz, aliases e referências entre repositórios. Sem execução anterior indicada ou observável no âmbito admitido, usar um resumo canónico para uma entrada ausente **apenas** quando a etapa o permite: Plano admite-o para pedido e diagnóstico. Não o usar para substituir um recibo inválido, ambíguo ou obsoleto. Uma dependência obrigatória só conta quando a sua condição está demonstrada; ter uma ficha não basta. Distinguir condição comprovadamente não cumprida (`dependency_incomplete`) de condição não verificável (`dependency_unverified`). Uma dependência opcional em falta ou não verificável é diagnóstico, não bloqueio; um ciclo verificado numa cadeia obrigatória bloqueia. Um ciclo só alcançável por uma ligação opcional é assinalado, sem promover essa relação a requisito.
3. **Evidência antes de prontidão.** Vincular cada recibo técnico à tarefa, etapa, execução declarada, repositório, worktree, revisão, contrato e entradas relevantes. Um recibo desligado da base pode ser histórico, não suporte para a etapa corrente. Escolher a última evidência aplicável pela ordem das etapas e pelo encadeamento explícito verificado na mesma execução, nunca por relógio, `mtime` ou ordem de leitura. Sem ordem demonstrável entre recibos concorrentes, não selecionar um vencedor. Um documento de decisão pode ser evidência documental, nunca um recibo técnico.
4. **Revalidar acesso e base.** A autorização tem de continuar verificável em cada leitura e antes de devolver. Se as permissões efetivas do âmbito observado mudarem, forem revogadas ou já não puderem ser confirmadas, parar e devolver `access_changed` sem fontes, dados da base ou diagnósticos recolhidos; esta recusa prevalece sobre `base_changed`. Sem essa alteração, revalidar identidade, revisão, referências consultadas e conteúdo; se mudarem durante a recolha, devolver `base_changed` sem misturar duas bases. Uma lacuna obrigatória conhecida produz `blocked`; se o suporte obrigatório não é verificável ou há conflito de fontes relevantes, produz `indeterminate`. Se ambos coexistirem, prevalece `indeterminate`, mantendo só diagnósticos autorizados. Apenas quando todos os requisitos obrigatórios estiverem verificados é possível `ready_for_review`. A documentação informa o próximo passo; não o dispara.

Entre diagnósticos da mesma recolha válida, selecionar primeiro o motivo que impede observar a fonte, depois o conflito ou invalidez, e depois o requisito comprovadamente não satisfeito. Dentro da mesma classe, usar a ordem ordinal estável da referência e do código; conservar os restantes diagnósticos admissíveis. Esta regra não substitui a recusa opaca de acesso nem a invalidação da base.

**Limites iniciais propostos para revisão:** 64 KiB por documento e 512 KiB no total, incluindo releituras de conteúdo; 32 documentos distintos, incluindo ficha e contrato; 32 referências/dependências seguidas e profundidade máxima de 8 ligações. Limites inclusivos e vinculados à versão da política, sem orçamento para varrer globalmente o catálogo. Atingir um limite sem poder completar uma observação obrigatória dá `limit_exceeded`, nunca um resultado positivo parcial. Indicar observações opcionais não concluídas sem as tratar como requisitos. As referências admissíveis são ordenadas de forma ordinal estável, sem depender de locale; com as mesmas fontes, base, autoridade e política a projeção é a mesma. Sem escrita, configuração, rede, indexação global ou despacho.

## Exemplos de aceitação

Projeções lógicas ilustrativas, **não** esquema de transporte nem resultados executados. A base sintética `nexus-ref` pressupõe que a NEX-ARCH-03 fixe as fontes e que a ficha de referência exponha os metadados lógicos; não pressupõe que a ficha atual já tenha essa sintaxe. O checkout `ea5fb2d` não contém o catálogo em Git. No exemplo positivo, `pedido` vem de `coordenacao/tarefas/NEX-ARCH-01.md#pedido-original`, e `diagnostico` de `coordenacao/tarefas/NEX-ARCH-01.md#diagnóstico-m1`. Ambas as secções existem neste checkout; são fontes documentais admitidas pelo recurso previsto em `docs/workflows/icm/02-plano/CONTEXT.md#02--plano`, não ficheiros ou recibos de uma execução.

```text
Entrada: taskId=NEX-ARCH-01; contexto autorizado=nexus-ref/wt-a; revisão=rev-ref
Saída:
  resolution=resolved; reason=null
  source=coordenacao/tarefas/NEX-ARCH-01.md
  base=nexus-ref/wt-a@rev-ref; fontes canónicas versionadas; conteúdo observado; política de referência
  declared=plano; orientação aprovada
  inputs:
    pedido: verified; source=coordenacao/tarefas/NEX-ARCH-01.md#pedido-original
    diagnostico: verified; source=coordenacao/tarefas/NEX-ARCH-01.md#diagnóstico-m1
  dependencies=nenhuma declarada no caso
  evidence=documentary:docs/project-intelligence/03_TARGET_ARCHITECTURE.md#approved-direction--nex-arch-01
  approval=orientação arquitetural, não execução; mesma fonte documental
  readiness=ready_for_review
  next=consultar a passagem para a NEX-ARCH-02 indicada na ficha; sem promover NEX-ARCH-01 a Implementação
  lacuna=sem execução anterior referenciada ou observada no âmbito e sem recibo técnico
```

| Entrada ou alteração sobre a referência | Resultado esperado |
| --- | --- |
| `../NEX-ARCH-01` ou `nex-arch-01` num repositório autorizado | `refused / invalid_id / blocked`; não procurar variantes. |
| Repositório não autorizado e ID inválido | `refused / access_denied / blocked`; sem fonte, base ou diagnóstico dependente do catálogo. |
| `NEX-ARCH-99`, sem candidato e com cobertura demonstrada por consulta direta | `not_found / task_not_found / blocked`; não enumerar as restantes tarefas. |
| A consulta direta devolve zero ou um candidato, mas não cobre a chave autoritativa ou as suas equivalências relevantes | `unavailable / catalog_coverage_insufficient / indeterminate`; não certificar ausência nem unicidade. |
| `NEX-ARCH-01` num clone apenas de `ea5fb2d`; ou ficha/contrato não pode ser lido | `unavailable / source_unavailable / indeterminate`; não concluir que a tarefa não existe. |
| Dois candidatos canónicos, ou a ficha tem outro ID | `ambiguous / task_ambiguous` ou `refused / identity_mismatch`; ambos `indeterminate`, sem seleção. |
| Ficha sem etapa estruturada, com estado só em prosa ou com `dependencies` duplicado | `refused / invalid_task_metadata / indeterminate`; não preencher campos por inferência. |
| Referência proibida ou declaração obrigatória inválida | `refused / reference_denied` ou `refused / invalid_contract`; ambos `indeterminate`, sem seguir a referência recusada. |
| `NEX-ARCH-01` referencia `NEX-ARCH-99` como opcional; a chave está coberta e ausente | `resolved / null / ready_for_review` se todos os requisitos obrigatórios se mantiverem verificados; reportar a dependência opcional como `missing`. |
| `NEX-ARCH-01` exige evidência de Validação de `NEX-ARCH-99`; a ficha dessa tarefa existe, mas só tem Plano documentado e a condição não está cumprida | `resolved / dependency_incomplete / blocked`; mostrar a condição em falta, não confundir com `dependency_missing`. Se não for possível observar a condição, usar `dependency_unverified / indeterminate`. |
| `NEX-ARCH-01` exige `NEX-ARCH-99` e a consulta completa prova que não existe; ou falta uma entrada obrigatória | `resolved / dependency_missing / blocked` ou `resolved / input_missing / blocked`, respetivamente. |
| `NEX-ARCH-01` exige `NEX-ARCH-99`, que exige `NEX-ARCH-01` | `resolved / dependency_cycle / blocked`; registar a cadeia verificável. Se a primeira ligação for opcional, assinalar o ciclo sem bloquear uma retoma com os obrigatórios satisfeitos. |
| Sem execução anterior admitida para `NEX-ARCH-01` | Em Plano, as duas fontes canónicas permitem `resolved / null / ready_for_review`, com evidência apenas documental. Numa etapa que exija artefacto de execução sem alternativa admitida, ausência comprovada dá `resolved / input_missing / blocked`; fonte por observar dá `indeterminate`. |
| Recibo ilegível ou dependência por verificar com entrada obrigatória também comprovadamente ausente | `resolved / evidence_unverified` ou `resolved / dependency_unverified`, com `indeterminate` e a lacuna conhecida. |
| Recibo obrigatório de uma revisão anterior ou dois recibos inconciliáveis | `resolved / evidence_stale / blocked` ou `resolved / evidence_ambiguous / indeterminate`; nenhum substitui prova atual. |
| `HEAD` muda, conteúdo da ficha muda com o mesmo `HEAD`, ou a worktree observada deixa de coincidir | `refused / base_changed / indeterminate`, mesmo que também tenha aparecido um recibo obsoleto. |
| A leitura estava autorizada, mas o acesso à ficha ou a uma referência do âmbito é revogado antes da resposta; simultaneamente muda `HEAD` | `refused / access_changed / indeterminate`; parar, não devolver fontes nem resultados parciais. O mesmo se aplica se não for possível revalidar a autorização. |
| Documento ou conjunto de referências excede o limite | `unavailable / limit_exceeded / indeterminate`; não apresentar o prefixo como completo. |

A aprovação original é do contrato lógico, não dos mecanismos. A extensão de proveniência acima define apenas a projeção e as condições da observação autorizada; não define nova sintaxe persistida para fichas ou recibos nem entrega um produtor de recibos.
