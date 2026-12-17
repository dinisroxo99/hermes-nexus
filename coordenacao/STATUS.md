# Retoma — desenvolvimento do Nexus

## Ponto de retoma

**NEX-DOCS-01 encerrada e aceite pelo operador.** Base `main@8489105`.
Aceites os blocos A (utilização e integração), B (contratos e arquitetura),
C (estado e navegação) e D (coordenação). A revisão documental abrangeu 20
ficheiros, as referências internas e a correspondência das 24 rotas HTTP com a
[referência do serviço](../docs/SERVICE_REFERENCE.md). Ver [índice documental](../docs/README.md).
Publicação Git autorizada. A aceitação não inclui testes da aplicação,
verificação de instalações ou entrada em produção.

**NEX-STAB-02 encerrada e aceite em `main@92ce1bc`:** [encerramento no âmbito funcional M2](tarefas/NEX-STAB-02.md#encerramento-no-âmbito-funcional-m2). Os commits `4a4e5c0` e `92ce1bc` correspondem ao delta validado. Reutilizados os 94 testes dirigidos, `npm run check` e a revisão independente favorável. **GO técnico para publicação Git no âmbito aceite**, sem autorização de push, CI remota, instalação ou rollout.

**Sucessores não iniciados:** [NEX-STAB-03 a 05](../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06) mantêm-se como propostas antes da expansão funcional da NEX-ARCH-06. No modelo local e pessoal com fornecedores internos de confiança, priorizar correção, simplicidade, manutenção e casos reais. A [passagem da 06](tarefas/NEX-ARCH-05.md#passagem-de-trabalho-para-a-nex-arch-06) mantém-se como referência histórica; o inventário 06a continua sem autorização, e a recolha em projetos reais exige âmbito próprio.

**Bloqueio de entrega, em paralelo:** o [plano ativo](../.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md) mantém a [prova num segundo projeto e restantes critérios de entrega](../docs/development/hermes-development.md#release-criteria). O checkpoint de 16 de dezembro de 2026 em d3-array não substitui essa prova nem uma decisão de lançamento.

**Ao retomar:** confirmar checkout e revisão, seguir a ficha e verificar se existe evidência posterior. Separar observações do código, instalação e testes executados. Esta página é um índice manual; não é telemetria nem aprovação para continuar.

## Decisões anteriores

As decisões abaixo aplicam-se às revisões indicadas. As recusas intermédias
não substituem o encerramento posterior da mesma tarefa.

**Arquitetura:** [NEX-ARCH-01](tarefas/NEX-ARCH-01.md) · diagnóstico M1 e proposta M2 consolidados em M4 a partir de `ea5fb2d`. A aprovação da orientação não autorizou por si só a implementação dos cortes seguintes.

**Contrato concluído:** [NEX-ARCH-02](tarefas/NEX-ARCH-02.md#passagem-de-trabalho) · 02 — Plano. Parecer independente favorável definitivo e aprovação formal do contrato lógico pelo operador. Não é aprovação de implementação.

**Concluída e aceite:** [NEX-ARCH-03](tarefas/NEX-ARCH-03.md#passagem-de-trabalho) · referência `b299cc82` reproduzida exclusivamente a partir de Git e aceite pelo operador. Os dois microcommits de preparação e evidência estão confirmados; não há bloqueio de Git nessa entrega.

**Concluída e aceite:** [NEX-ARCH-04](tarefas/NEX-ARCH-04.md#aceitação-do-operador) · 04 — Validação, revisão `e134e2d`. Mantêm-se registadas as 82 falhas da suite reproduzidas na base. Sem publicação ou rollout por esta decisão.

**Concluída e aceite:** [NEX-ARCH-05](tarefas/NEX-ARCH-05.md#aceitação-do-operador) · cortes A–D, `main@f5f94db`. Baseline intercalada, validação local e revisão independente aceites. As **8 falhas preexistentes** mantêm-se no registo da execução CRLF; os mesmos casos passaram na réplica LF do M6. O operador comunicou que a CI Lite remota #234 passou em `0be785e`; não é validação da estabilização nem autorização de publicação.

**M5 original aceite:** [NEX-STAB-01](tarefas/NEX-STAB-01.md#aceitação-do-operador) · cortes A–E, `386447b`. Os seis microcommits do operador e os dez blobs técnicos do gate LF foram confirmados. O [M6 em `70128a9`](tarefas/NEX-STAB-01.md#passagem-de-trabalho) manteve o **NO-GO** técnico por C e D, sem reabrir A, B ou E. A CI Lite #235 em `70128a9` foi comunicada pelo operador; não valida a adenda.

**Primeira adenda M5 aceite:** [correções C e D](tarefas/NEX-STAB-01.md#adenda-corretiva-m5-sobre-70128a9), gate LF verde e SPEC → QUALIDADE independentes aprovadas. O operador executou `56db714`, `42638cb` e `2fb1616`. A M6 de `2fb1616` reconciliou os seis blobs, fechou D e manteve o **NO-GO** por C; A, B e E permanecem fechados.

**NEX-STAB-01 encerrada sobre `2fb1616`:** [aceitação no âmbito local/Git](tarefas/NEX-STAB-01.md#encerramento-no-âmbito-localgit). A, B, D e E preservados; C aceite no percurso atual. A limitação dos recibos em memória fica como dívida técnica não corrigida. Candidatas não integradas, incluindo a reformulação estrutural, ficam arquivadas. **M6 documental: GO técnico para publicação Git no âmbito aceite**, com reutilização dos recibos; não houve push, CI remota, rollout ou aprovação de produção.
