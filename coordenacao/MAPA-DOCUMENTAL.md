# Mapa documental — fontes por pergunta

| Pergunta | Fonte | Limite |
| --- | --- | --- |
| Qual é o projeto? | [Identidade](../PROJECT.md) e [regras](../AGENTS.md) | Um documento de contexto não concede escrita. |
| Qual é a direção arquitetural e o que falta decidir? | [Arquitetura-alvo](../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#approved-direction--nex-arch-01) e [decisões abertas](../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#open-decisions) | Orientação aprovada; mecanismos e execução por aprovar. |
| Onde estão o diagnóstico, o plano e a próxima ação? | [NEX-ARCH-01](tarefas/NEX-ARCH-01.md), [NEX-ARCH-02](tarefas/NEX-ARCH-02.md) e [estado](STATUS.md) | A sequência proposta na 02 não abre tarefas nem concede permissões. |
| Qual é o compromisso de entrega? | [Plano ativo](../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md) e [critérios](../docs/development/hermes-development.md#release-criteria) | Uma ficha de investigação não fecha a entrega. |
| O que foi observado? | [Histórico técnico](../docs/CURRENT_STATUS.md) e [instalação de desenvolvimento](../docs/development/hermes-development.md) | Verificar revisão, data e âmbito da prova. |
| Como trabalhamos? | [Fluxo de coordenação](WORKFLOW.md) e [contratos das etapas](../docs/workflows/icm/CONTEXT.md) | Metodologia humana; não é o motor do produto. |
| Como o produto lê ICM? | [Arquitetura ICM existente](../docs/project-icm.md) e [níveis e retoma propostos](../docs/project-intelligence/icm-task-resumption.md) | Descoberta de Markdown não equivale a interpretação de etapas; ICM não é obrigatório. |
| Como uma tarefa chega ao Hermes? | [Plugin](../integrations/hermes-nexus/__init__.py), [esquemas](../integrations/hermes-nexus/schemas.py), [cliente de tarefa](../scripts/nexus_hermes_task/__main__.py) | O serviço pode suportar campos que o plugin não expõe. |
| Como são selecionadas as linguagens? | [Contrato](../src/analyzers/common/analyzer-provider-contract.js), [registo](../src/analyzers/common/analyzer-registry.js), [seleção](../src/analyzers/common/analyzer-providers.js) | Deteção não prova cobertura. |
| Quanto custa o contexto? | [Contadores](../docs/development/session-usage.md), [comparação histórica](../docs/development/paired-behavior-results.md) | Não extrapolar para outros modelos; medir a preparação e o tempo total. |

As decisões de uma tarefa pertencem à sua ficha ou secção original. Manter ligações, não cópias concorrentes. Os detalhes locais de cada execução não substituem o resumo versionável.
