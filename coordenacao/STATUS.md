# Retoma — desenvolvimento do Nexus

**Arquitetura:** [NEX-ARCH-01](tarefas/NEX-ARCH-01.md) · diagnóstico M1 e proposta M2 consolidados em M4 a partir de `ea5fb2d`. A orientação está aprovada; os mecanismos e a implementação não estão.

**Contrato concluído:** [NEX-ARCH-02](tarefas/NEX-ARCH-02.md#passagem-de-trabalho) · 02 — Plano. Parecer independente favorável definitivo e aprovação formal do contrato lógico pelo operador. Não é aprovação de implementação.

**Concluída e aceite:** [NEX-ARCH-03](tarefas/NEX-ARCH-03.md#passagem-de-trabalho) · referência `b299cc82` reproduzida exclusivamente a partir de Git e aceite pelo operador. Os dois microcommits de preparação e evidência estão confirmados; não há bloqueio de Git nessa entrega.

**Concluída e aceite:** [NEX-ARCH-04](tarefas/NEX-ARCH-04.md#aceitação-do-operador) · 04 — Validação, revisão `e134e2d`. Mantêm-se registadas as 82 falhas da suite reproduzidas na base. Sem publicação ou rollout por esta decisão.

**Concluída e aceite:** [NEX-ARCH-05](tarefas/NEX-ARCH-05.md#aceitação-do-operador) · cortes A–D, `main@f5f94db`. Baseline intercalada, validação local e revisão independente aceites. As **8 falhas preexistentes** mantêm-se no registo da execução CRLF; os mesmos casos passaram na réplica LF do M6. O operador comunicou que a CI Lite remota #234 passou em `0be785e`; não é validação da estabilização nem autorização de publicação.

**M5 original aceite:** [NEX-STAB-01](tarefas/NEX-STAB-01.md#aceitação-do-operador) · cortes A–E, `386447b`. Os seis microcommits do operador e os dez blobs técnicos do gate LF foram confirmados. O [M6 em `70128a9`](tarefas/NEX-STAB-01.md#passagem-de-trabalho) manteve o **NO-GO** técnico por C e D, sem reabrir A, B ou E. A CI Lite #235 em `70128a9` foi comunicada pelo operador; não valida a adenda.

**Adenda M5 validada localmente:** [correções C e D](tarefas/NEX-STAB-01.md#adenda-corretiva-m5-sobre-70128a9), gate LF verde e SPEC → QUALIDADE independentes aprovadas. Aceitação humana, três microcommits pelo operador e nova M6 pendentes. Mantém-se o **NO-GO**; sem autorização de publicação, rollout ou sucessores.

**Sucessores não iniciados:** [NEX-STAB-02 a 05](../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06) são propostas para antes da expansão funcional da NEX-ARCH-06. A [passagem da 06](tarefas/NEX-ARCH-05.md#passagem-de-trabalho-para-a-nex-arch-06) mantém-se como referência histórica; o inventário 06a continua sem autorização, e a recolha em projetos reais exige âmbito próprio.

**Bloqueio de entrega, em paralelo:** o [plano ativo](../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md) mantém a [prova num segundo projeto e restantes critérios de entrega](../docs/development/hermes-development.md#release-criteria). O checkpoint de 16 de dezembro de 2026 em d3-array não substitui essa prova nem uma decisão de lançamento.

**Ao retomar:** confirmar checkout e revisão, seguir a ficha e verificar se existe evidência posterior. Separar observações do código, instalação e testes executados. Esta página é um índice manual; não é telemetria nem aprovação para continuar.
