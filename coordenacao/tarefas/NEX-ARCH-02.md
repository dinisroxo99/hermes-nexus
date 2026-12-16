# NEX-ARCH-02 — Contrato de retoma determinística por ID

- **Estado e etapa:** [02 — Plano](../../docs/workflows/icm/02-plano/CONTEXT.md) concluído e aprovado em M4 para o contrato lógico de retoma por ID. Sem implementação aprovada.
- **Responsável e área:** coordenação do projeto; ICM e evidência no próprio Nexus. A revisão do contrato deve ser independente da sua autoria.
- **Entradas:** [diagnóstico M1](NEX-ARCH-01.md#diagnóstico-m1), [proposta M2](NEX-ARCH-01.md#proposta-m2), [direção aprovada](../../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#approved-direction--nex-arch-01) e checkout a confirmar na retoma.

## Saídas canónicas e limites

- [Contrato lógico, níveis ICM e exemplos](../../docs/project-intelligence/icm-task-resumption.md), com `NEX-ARCH-01` como caso a frio num só repositório.
- [Regras arquiteturais verificáveis](../../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#automated-boundary-checks) e [migração, baselines e tarefas propostas](../../docs/project-intelligence/modular-migration.md). São saídas de Plano, não registos de execução.

Este M4 é só documental: não escolhe armazenamento ou transporte, não abre execução, nem autoriza código, inventário real, testes, medições, delegação, alterações a serviços/perfis/plugins ou publicação. A [entrega existente](../../docs/development/hermes-development.md#release-criteria) mantém os seus critérios em paralelo.

## Critérios de revisão independente

| Critério | Verificação documental e responsável |
| --- | --- |
| Retoma inequívoca | Confirmar as fontes de pedido e diagnóstico no caso a frio, a resolução direta por chave com cobertura verificável e a identificação estruturada da ficha sem inferência a partir de prosa. |
| Recusas observáveis | Confirmar ID ausente ou ambíguo, cobertura insuficiente, dependências opcionais e obrigatórias, ciclos, ausência de execução, recibo obsoleto e alterações de base ou de acesso. Verificar precedência e não divulgação em caso de perda de acesso. |
| Precedência e ausência de efeitos | O revisor distingue estado declarado, evidência, aprovação e runtime. Confirma que não há execução implícita e que a falta de ICM não bloqueia operações independentes. |
| Compatibilidade e aceitação | A coordenação identifica os contratos existentes a preservar; o revisor verifica os critérios de paridade e o corte mínimo. O operador aceita o contrato depois do parecer e autoriza a execução separadamente. |

## Passagem de trabalho

**Parecer independente definitivo:** favorável. O operador comunicou em M4 que a revisão independente confirmou o cumprimento de todas as condições documentais do parecer anterior. É evidência de revisão documental, não um recibo técnico.

**Decisão do operador:** aprovação formal do [contrato lógico de retoma por ID](../../docs/project-intelligence/icm-task-resumption.md). Não escolhe mecanismos, não aprova a implementação e não prova publicação. A base observada foi `main` em `ea5fb2d`, com fontes ICM locais em relação a essa revisão.

**Passagem:** [NEX-ARCH-03](NEX-ARCH-03.md) aberta, Diagnóstico por iniciar. Aguardar autorização para a executar. A NEX-ARCH-04 exige ainda a referência reproduzível aceite e autorização explícita de implementação.
