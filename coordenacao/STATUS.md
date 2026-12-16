# Retoma — desenvolvimento do Nexus

**Arquitetura:** [NEX-ARCH-01](tarefas/NEX-ARCH-01.md) · diagnóstico M1 e proposta M2 consolidados em M4 a partir de `ea5fb2d`. A orientação está aprovada; os mecanismos e a implementação não estão.

**Contrato concluído:** [NEX-ARCH-02](tarefas/NEX-ARCH-02.md#passagem-de-trabalho) · 02 — Plano. Parecer independente favorável definitivo e aprovação formal do contrato lógico pelo operador. Não é aprovação de implementação.

**Concluída e aceite:** [NEX-ARCH-03](tarefas/NEX-ARCH-03.md#passagem-de-trabalho) · referência `b299cc82` reproduzida exclusivamente a partir de Git e aceite pelo operador. Os dois microcommits de preparação e evidência estão confirmados; não há bloqueio de Git nessa entrega.

**Concluída e aceite:** [NEX-ARCH-04](tarefas/NEX-ARCH-04.md#aceitação-do-operador) · 04 — Validação, revisão `e134e2d`. Mantêm-se registadas as 82 falhas da suite reproduzidas na base. Sem publicação ou rollout por esta decisão.

**Corte D bloqueado pelo histórico:** [NEX-ARCH-05](tarefas/NEX-ARCH-05.md#checkpoint-m5) · 04 — Validação, [contrato M5](execucoes/NEX-ARCH-05.md) aprovado em `24b9cca`. A comparação intercalada passou. Validação local em `2e13fd0` mais delta B/C: 154/154 na seleção, check e verificador aprovados, suite sem falhas novas face à base corrigida. Na réplica do checkout superficial faltam os dois objetos históricos exigidos. O CI não foi alterado nem executado. A integração depende da decisão do operador sobre aprovisionamento.

**Bloqueio de entrega, em paralelo:** o [plano ativo](../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md) mantém a [prova num segundo projeto e restantes critérios de entrega](../docs/development/hermes-development.md#release-criteria). O checkpoint de 16 de dezembro de 2026 em d3-array não substitui essa prova nem uma decisão de lançamento.

**Ao retomar:** confirmar checkout e revisão, seguir a ficha e verificar se existe evidência posterior. Separar observações do código, instalação e testes executados. Esta página é um índice manual; não é telemetria nem aprovação para continuar.
