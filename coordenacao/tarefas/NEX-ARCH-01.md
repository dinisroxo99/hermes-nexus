# NEX-ARCH-01 — Reorientar o Nexus para inteligência determinística por projeto

- **Estado e etapa:** [02 — Plano](../../docs/workflows/icm/02-plano/CONTEXT.md); orientação aprovada e diagnóstico/proposta consolidados documentalmente em M4. Sem mecanismos, implementação, instalação ou execução aprovados.
- **Responsável e área:** coordenação do projeto; arquitetura transversal e ICM.
- **Base inspecionada:** `main` em `ea5fb2d`, com ICM ainda local no checkout. O registo abaixo é o resumo canónico de M1 e M2; não há execução local nem recibo técnico dessas etapas.

## Metadados de retoma

Declaração estruturada do caso de referência da NEX-ARCH-03. O perfil `nexus-icm-task/v1` identifica este recorte local em JSON, não um formato público ou obrigatório para outros projetos. `orientacao_aprovada` descreve apenas o âmbito da aprovação desta ficha. A ausência de referência a uma execução anterior não é um recibo.

```json
{
  "schema": "nexus-icm-task/v1",
  "taskId": "NEX-ARCH-01",
  "stage": {
    "id": "plano",
    "contract": "docs/workflows/icm/02-plano/CONTEXT.md"
  },
  "state": "orientacao_aprovada",
  "inputs": {
    "pedido": "coordenacao/tarefas/NEX-ARCH-01.md#pedido-original",
    "diagnostico": "coordenacao/tarefas/NEX-ARCH-01.md#diagnóstico-m1"
  },
  "dependencies": [],
  "approval": {
    "decision": "aprovada",
    "scope": "orientacao_arquitetural",
    "source": "docs/project-intelligence/03_TARGET_ARCHITECTURE.md#approved-direction--nex-arch-01"
  },
  "nextTaskId": "NEX-ARCH-02"
}
```

## Pedido original

Resumo canónico do pedido, não um `pedido.md` de execução: em M1, analisar em leitura o estado do Nexus e identificar o que preservar, reestruturar, eliminar ou acrescentar. Em M2, propor a evolução incremental para inteligência determinística por projeto, com retoma ICM e preservação dos contratos de entrega existentes. O resultado pedido é diagnóstico e proposta, não implementação, instalação ou execução.

## Diagnóstico M1

| Fronteira | Observação no código e limite |
| --- | --- |
| Cliente e exposição Hermes | O [cliente](../../scripts/nexus_hermes_task/__main__.py) admite seis nomes em `HERMES_HOME`: é uma restrição operacional, não a identidade do projeto. Preservar seleção CLI, veto de toolsets e verificação do handler; nomes de papéis não substituem essas barreiras. |
| Pedido e evidência | O [plugin](../../integrations/hermes-nexus/client.py) confere revisão e identidade. O [serviço Context](../../src/lib/task-context.js) e o [serviço Impact](../../src/lib/project-impact-service.js) resolvem a worktree registada e reobservam fontes, revisão e identidade. O cliente só pede Impact após aceitar Context; rejeita origens divergentes ou snapshots misturados. |
| Lacunas | O [serviço](../../src/lib/task-context-policy.js) aceita `workflowStage` explícito, mas o [esquema do plugin](../../integrations/hermes-nexus/schemas.py) não o expõe; não há nesse percurso retoma automática pela ficha. O [seletor de analisadores](../../src/analyzers/common/analyzer-providers.js) devolve um fornecedor utilizável e declara a cobertura residual; análise parcial não prova ausência de impacto. Um teste candidato não é um teste executado. |
| Execução protegida | O [worker de desenvolvimento](../../docs/development/hermes-guarded-worker.md) é um percurso distinto, com concessões explícitas e verificação de `WRITE`. Contexto, âmbito e lista de pares observados não conferem autorização nem provam ausência de conflitos fora da cobertura. |

**Evidência anterior, não repetida:** o [checkpoint de 16 de dezembro de 2026](../../docs/development/hermes-development.md#installed-development-checkpoint-2026-12-16) regista o serviço em `704d428`, seis perfis com Context e Impact e uma sessão Kanban do tester com uso pedido explicitamente. A [entrega em d3-array](../../docs/development/hermes-development.md#assigned-change-and-acceptance) registou 12/12 verificações independentes e 529 testes upstream aprovados, com um pendente. A preparação e as concessões dependeram do operador; houve verificações automáticas após invocação. Não foi demonstrado uso automático em todas as tarefas nem recuperação no arranque. A prova de d3-array não fecha o segundo projeto.

O piloto de acrescentar um nome à lista de perfis foi uma proposta exploratória de M1, **substituída em M2**. A lista e os perfis existentes mantêm-se para o compromisso de entrega anterior; não são a arquitetura-alvo.

## Proposta M2

Registo histórico da orientação. Para consultar o planeamento atual, seguir a [NEX-ARCH-02](NEX-ARCH-02.md), que remete para a sequência consolidada, baselines e critérios de revisão.

A [arquitetura-alvo](../../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#approved-direction--nex-arch-01) é a fonte única dos princípios aprovados, das responsabilidades dos módulos e das decisões por fechar. A proposta parte do serviço existente, preserva registo, motores, contratos e recibos e adapta primeiro a composição. Não propõe reescrita, novo orquestrador, migração de dados ou corte de perfis nesta ficha.

### Fases e dependências

Fases de produto, não etapas ICM nem tarefas já abertas. Cada corte percorre [Diagnóstico → Plano → Implementação → Validação](../../docs/workflows/icm/CONTEXT.md) com as permissões da sua ficha.

| Fase proposta | Depende de | Saída observável |
| --- | --- | --- |
| **A — Contratos e referência** | Orientação aprovada; os mecanismos continuam em aberto | Definir identidade, acesso, autoridade dos estados, referência de compatibilidade e critérios de benchmark. O primeiro corte de desenho é [NEX-ARCH-02](NEX-ARCH-02.md). |
| **B — Retoma no Nexus** | Contrato de leitura de A revisto e implementação autorizada | Retomar uma tarefa só pelo ID num repositório, sem Hermes nem modelo. Ambiguidade, fonte ausente e recibo obsoleto não aparecem como prontidão. |
| **C — Workspace multi-repositório** | B e política de acesso de A validada | Observar membros autorizados com revisões independentes; recusar acesso indevido e não certificar impacto quando falta evidência necessária. |
| **D — Extensões e contexto** | A para extensões; B para partilha de contexto; C para reutilização multi-repositório | Migrar um produtor existente e comprovar extensibilidade sem alterar o núcleo. Partilhar observações só com equivalência e recusas preservadas; inventariar projetos privados apenas com autorização. |
| **E — Integração por projeto e referência Faturas** | B e isolamento para o piloto Nexus; C e cobertura necessária para um caso multi-repositório, mais autorização para Faturas | Piloto de leitura por projeto e prova de portabilidade delimitada. Não substituir a entrega anterior nem tomar um piloto por lançamento. |

### Compatibilidade e reversão

Manter o percurso existente como referência; introduzir o novo por adesão explícita. Comparar contratos, proveniência e recusas para identidade/revisão erradas, fontes incompletas e âmbito não suportado. Só propor mudança de predefinição após paridade, revisão independente e reversão demonstrada. Preservar IDs, concessões, exclusões de plataformas e recibos; não converter estado declarado em permissão. Índices derivados devem poder ser descartados sem perder fichas nem evidência histórica.

### Avaliação proposta

- **Motor:** comparar resultados canónicos, recusas e cobertura com e sem reutilização, em revisões fixas, a frio, em repetição e após alterações de fonte, ICM ou permissões. Acrescentar um membro indisponível quando houver composição multi-repositório.
- **Ponta a ponta:** emparelhar Hermes sem Nexus, integração atual e percurso proposto com a mesma tarefa, revisão, modelo, esforço, permissões e critérios independentes de aceitação. Isolar o efeito da reutilização com uma variante desligada. Usar Nexus primeiro e só incluir o Faturas no âmbito posteriormente autorizado.
- **Métricas:** reportar aceitações, recusas, falhas e regressões; depois chamadas, tokens, custo observado e tempo por tarefa aceite, incluindo preparação, delegação, repetições, testes e revisão. Com zero aceitações, o rácio é indefinido. Fixar os limiares antes dos ensaios; não promover poupanças sem preservar evidência e correção.

## Passagem de trabalho

**Bloqueio de entrega:** continua válida a [prova do segundo projeto e restantes critérios](../../docs/development/hermes-development.md#release-criteria), em paralelo no [plano ativo](../../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md). **Bloqueios de desenho:** os mecanismos permanecem na [lista de decisões em aberto](../../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#open-decisions); não impedem propor o contrato local de leitura.

**Passagem para a próxima ficha:** [NEX-ARCH-02](NEX-ARCH-02.md) regista a etapa e a próxima ação atuais. Esta ficha não autoriza avançar para implementação.
