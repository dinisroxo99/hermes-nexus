# NEX-ARCH-03 — Base documental reproduzível para a retoma a frio

- **Estado e etapa:** concluída e aceite pelo operador após [04 — Validação documental](../../docs/workflows/icm/04-validacao/CONTEXT.md), com os critérios verificados exclusivamente a partir de Git.
- **Responsável e área:** coordenação do projeto; referência documental ICM do Nexus.
- **Dependência satisfeita:** [parecer independente definitivo e aprovação da NEX-ARCH-02](NEX-ARCH-02.md#passagem-de-trabalho). Referência positiva `b299cc822d4b2a000381fd3ec67e1e429c1bf541`; controlo negativo `ea5fb2d624ac29af313d54fbff3ff0ad78f0f65e`.

## Pedido e limites

Preparar a referência para a retoma a frio de `NEX-ARCH-01`, conforme o [contrato aprovado](../../docs/project-intelligence/icm-task-resumption.md#exemplos-de-aceitação). O M5 autorizou diagnóstico, plano, alterações e validação documentais; não autorizou implementação do motor, execução de testes, alterações de runtime ou operações Git mutáveis.

## Critérios de aceitação

| Critério | Evidência e estado |
| --- | --- |
| Referência positiva reproduzível | **Verificada só com Git.** `git archive` de `b299cc82` materializou, em memória, os três documentos abaixo; os bytes coincidiram com `git show` e os três blobs coincidiram com os já verificados. A igualdade reaproveita a conferência de ID, etapa, estado, entradas, dependências, aprovação e âncoras. Não se leu a árvore de trabalho nem o índice para esta prova. |
| Controlo sem catálogo | **Verificado só com Git.** `git ls-tree -r --name-only ea5fb2d -- coordenacao/tarefas/` devolveu zero caminhos. Resposta esperada: `source_unavailable`, não `task_not_found`. |
| Independência da execução | **Verificada para os documentos observados.** A referência usa as secções de pedido e diagnóstico admitidas pelo contrato de Plano. Não lê `.icm-runs/`; não existe recibo técnico no exemplo. A decisão registada tem âmbito de orientação arquitetural, não de execução. Nenhum motor foi executado. |

## Reprodução só Git após o primeiro microcommit

Usar `git ls-tree <commit> -- <caminho>` para comparar os três blobs abaixo e `git show <commit>:<caminho>` para ler os bytes sem filtros. A verificação em `b299cc82` confirmou também zero caminhos em `git ls-tree -r --name-only <commit> -- .icm-runs/`. Uma alteração de blob invalida a reutilização desta evidência para outra base.

| Papel | Caminho relativo | Blob confirmado |
| --- | --- | --- |
| Ficha, pedido e diagnóstico | `coordenacao/tarefas/NEX-ARCH-01.md` | `31790f960695bfa34027e1e6f836655315ef2890` |
| Contrato de Plano | `docs/workflows/icm/02-plano/CONTEXT.md` | `57415e4b8fdcf5f146235bbe03b44e7c9d575952` |
| Decisão de orientação | `docs/project-intelligence/03_TARGET_ARCHITECTURE.md` | `6ede320f09d558c2bd67a57da30297be01969159` |

## Passagem de trabalho

**Parecer independente:** favorável sobre a candidata documental. Mantém-se aplicável porque a referência Git contém os mesmos três blobs. O revisor confirmou o bloco estruturado e as fontes admitidas na etapa Plano; a coordenação confirmou agora a equivalência dos blobs no commit. Nenhuma destas verificações substitui a aceitação do operador.

**Aceitação do operador:** NEX-ARCH-03 formalmente aceite na referência `b299cc822d4b2a000381fd3ec67e1e429c1bf541`. O microcommit `1030aecfc333c59a681bdd99d6becac8df61e147` registou a evidência e o plano sucessor; não é a revisão da referência positiva.

**Passagem:** a [NEX-ARCH-04](NEX-ARCH-04.md) tem a dependência documental satisfeita e o plano revisto. Aguardar autorização explícita para iniciar os cortes; esta aceitação não autoriza implementação nem testes.
