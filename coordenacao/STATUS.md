# Retoma — desenvolvimento do Nexus

**Arquitetura:** [NEX-ARCH-01](tarefas/NEX-ARCH-01.md) · diagnóstico M1 e proposta M2 consolidados em M4 a partir de `ea5fb2d`. A orientação está aprovada; os mecanismos e a implementação não estão.

**Contrato concluído:** [NEX-ARCH-02](tarefas/NEX-ARCH-02.md#passagem-de-trabalho) · 02 — Plano. Parecer independente favorável definitivo e aprovação formal do contrato lógico pelo operador. Não é aprovação de implementação.

**Concluída e aceite:** [NEX-ARCH-03](tarefas/NEX-ARCH-03.md#passagem-de-trabalho) · referência `b299cc82` reproduzida exclusivamente a partir de Git e aceite pelo operador. Os dois microcommits de preparação e evidência estão confirmados; não há bloqueio de Git nessa entrega.

**Concluída e aceite:** [NEX-ARCH-04](tarefas/NEX-ARCH-04.md#aceitação-do-operador) · 04 — Validação, revisão `e134e2d`. Mantêm-se registadas as 82 falhas da suite reproduzidas na base. Sem publicação ou rollout por esta decisão.

**Concluída e aceite:** [NEX-ARCH-05](tarefas/NEX-ARCH-05.md#aceitação-do-operador) · cortes A–D, `main@f5f94db`. Baseline intercalada, validação local e revisão independente aceites. As **8 falhas preexistentes** mantêm-se no registo da execução CRLF; os mesmos casos passaram na réplica LF do M6. **Validação remota da CI Lite pendente**; sem publicação ou rollout.

**Próxima ação:** [NEX-STAB-01](tarefas/NEX-STAB-01.md#passagem-de-trabalho) · 02 — Plano (M2), base `0be785e`. O operador aceitou o NO-GO do M6 para publicação; as aceitações da 04/05 mantêm-se. Aguardar aprovação explícita do [contrato M5](execucoes/NEX-STAB-01.md#decisões-e-aprovação-pendentes); nenhum corte está em implementação.

**Sucessores não iniciados:** [NEX-STAB-02 a 05](../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06) são propostas para antes da expansão funcional da NEX-ARCH-06. A [passagem da 06](tarefas/NEX-ARCH-05.md#passagem-de-trabalho-para-a-nex-arch-06) mantém-se como referência histórica; o inventário 06a continua sem autorização, e a recolha em projetos reais exige âmbito próprio.

**Bloqueio de entrega, em paralelo:** o [plano ativo](../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md) mantém a [prova num segundo projeto e restantes critérios de entrega](../docs/development/hermes-development.md#release-criteria). O checkpoint de 16 de dezembro de 2026 em d3-array não substitui essa prova nem uma decisão de lançamento.

**Ao retomar:** confirmar checkout e revisão, seguir a ficha e verificar se existe evidência posterior. Separar observações do código, instalação e testes executados. Esta página é um índice manual; não é telemetria nem aprovação para continuar.
