# Retoma — desenvolvimento do Nexus

## Ponto de retoma

**Última etapa: NEX-STAB-05, M4 documental.** Base técnica
`098e3c6efc4b009c3a1ff2ac4d1a3ccf661280d9`. A última promoção local aceite foi
`098e3c6` (NEX-STAB-04). O [roadmap de estabilização](../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06)
reúne a evidência aceite de NEX-STAB-01 a 05 e da reserva de testes. A
[decisão sobre `workflowStage`](../docs/hermes-tool-integration.md#icm-stage-context-over-http)
mantém a capacidade em HTTP, sem alteração de runtime.

- **Próximo passo arquitetural: NEX-ARCH-06a — inventário, não iniciado.**
  A [passagem da NEX-ARCH-05](tarefas/NEX-ARCH-05.md#passagem-de-trabalho-para-a-nex-arch-06)
  e a [sequência modular](../docs/project-intelligence/modular-migration.md#tarefas-e-dependências)
  fixam a ordem: delimitar projetos, revisões, fontes e cobertura autorizados;
  inventário antes de fechar o contrato (06b), contrato revisto antes da
  migração (06c). Falta autorização explícita para iniciar 06a e âmbito
  específico antes de recolher evidência em projetos reais.
- **Compromisso de entrega independente: prova num segundo projeto real, pendente.**
  Seguir os [critérios de entrega existentes](../docs/development/hermes-development.md#release-criteria)
  e o [plano ativo](../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md#existing-delivery-track).
  Falta nomear e autorizar o projeto, a revisão, a tarefa e os atos necessários
  à prova completa, da atribuição ao patch sob controlo de âmbito e à validação
  independente, incluindo os controlos negativos e a recuperação previstos.
  O checkpoint de 16 de dezembro de 2026 em d3-array e as observações Context
  → Impact da promoção não substituem a prova. Nem a prova inicia 06a, nem 06a
  a satisfaz.

**Ao retomar:** confirmar checkout e revisão; seguir os documentos versionados
acima e verificar se existe evidência posterior. Não é preciso recuperar uma
sessão ou um recibo temporário para localizar as decisões e as pendências.
Separar código, instalação e verificações executadas. Esta página não é
telemetria nem autorização para continuar.

## Decisões anteriores

As decisões abaixo aplicam-se às revisões indicadas. As recusas intermédias
não substituem o encerramento posterior da mesma tarefa.

**NEX-DOCS-01 encerrada e aceite pelo operador** em `main@8489105`: quatro blocos
documentais, 20 ficheiros e correspondência das 24 rotas com a
[referência do serviço](../docs/SERVICE_REFERENCE.md). Ver o [índice documental](../docs/README.md).
A autorização de publicação desse corte não incluiu testes, instalações ou
entrada em produção.

**Arquitetura:** [NEX-ARCH-01](tarefas/NEX-ARCH-01.md) · diagnóstico M1 e proposta M2 consolidados em M4 a partir de `ea5fb2d`. A aprovação da orientação não autorizou por si só a implementação dos cortes seguintes.

**Contrato concluído:** [NEX-ARCH-02](tarefas/NEX-ARCH-02.md#passagem-de-trabalho) · 02 — Plano. Parecer independente favorável definitivo e aprovação formal do contrato lógico pelo operador. Não é aprovação de implementação.

**Concluída e aceite:** [NEX-ARCH-03](tarefas/NEX-ARCH-03.md#passagem-de-trabalho) · referência `b299cc82` reproduzida exclusivamente a partir de Git e aceite pelo operador. Os dois microcommits de preparação e evidência estão confirmados; não há bloqueio de Git nessa entrega.

**Concluída e aceite:** [NEX-ARCH-04](tarefas/NEX-ARCH-04.md#aceitação-do-operador) · 04 — Validação, revisão `e134e2d`. Mantêm-se registadas as 82 falhas da suite reproduzidas na base. Sem publicação ou rollout por esta decisão.

**Concluída e aceite:** [NEX-ARCH-05](tarefas/NEX-ARCH-05.md#aceitação-do-operador) · cortes A–D, `main@f5f94db`. Baseline intercalada, validação local e revisão independente aceites. As **8 falhas preexistentes** mantêm-se no registo da execução CRLF; os mesmos casos passaram na réplica LF do M6. O operador comunicou que a CI Lite remota #234 passou em `0be785e`; não é validação da estabilização nem autorização de publicação.

**M5 original aceite:** [NEX-STAB-01](tarefas/NEX-STAB-01.md#aceitação-do-operador) · cortes A–E, `386447b`. Os seis microcommits do operador e os dez blobs técnicos do gate LF foram confirmados. O [M6 em `70128a9`](tarefas/NEX-STAB-01.md#passagem-de-trabalho) manteve o **NO-GO** técnico por C e D, sem reabrir A, B ou E. A CI Lite #235 em `70128a9` foi comunicada pelo operador; não valida a adenda.

**Primeira adenda M5 aceite:** [correções C e D](tarefas/NEX-STAB-01.md#adenda-corretiva-m5-sobre-70128a9), gate LF verde e SPEC → QUALIDADE independentes aprovadas. O operador executou `56db714`, `42638cb` e `2fb1616`. A M6 de `2fb1616` reconciliou os seis blobs, fechou D e manteve o **NO-GO** por C; A, B e E permanecem fechados.

**NEX-STAB-01 encerrada sobre `2fb1616`:** [aceitação no âmbito local/Git](tarefas/NEX-STAB-01.md#encerramento-no-âmbito-localgit). A, B, D e E preservados; C aceite no percurso atual. A limitação dos recibos em memória fica como dívida técnica não corrigida. Candidatas não integradas, incluindo a reformulação estrutural, ficam arquivadas. **M6 documental: GO técnico para publicação Git no âmbito aceite**, com reutilização dos recibos; não houve push, CI remota, rollout ou aprovação de produção.
