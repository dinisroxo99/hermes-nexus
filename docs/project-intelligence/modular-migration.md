# Migração modular e tarefas propostas — NEX-ARCH-02

Plano canónico da evolução incremental. A orientação foi aceite em M4; os cortes, verificações, inventário real e medições continuam por autorizar. Não substitui os [critérios da entrega existente](../development/hermes-development.md#release-criteria) nem renumera fases ou passos históricos. A [retoma por ID e níveis ICM](icm-task-resumption.md) têm contrato próprio.

## Destino e primeiro corte

Conservar o serviço Node.js, os analisadores e os adaptadores existentes; extrair por responsabilidade e consumidor. A árvore é um destino, não um pedido de scaffolding. O primeiro corte é `src/icm/task-resumption.js` com leitura autorizada e dirigida a um só repositório; nenhum outro módulo tem de ser movido para o entregar. `src/lib/` é transição, não destino de lógica nova; as exceções de compatibilidade têm de ser explícitas.

```text
src/
  server.js, routes/, public/         # composição, HTTP e UI existentes
  projects/                          # identidade, revisão e leitura delimitada
  icm/                               # documentos, etapas, referências e retoma
    task-resumption.js               # primeiro ficheiro proposto
  analysis/                          # contrato de evidência e seleção por snapshot
  analyzers/{common,dotnet,typescript,external}/
  intelligence/{context,impact,scope,conflicts,operations,questions,briefs}/
  evidence/                          # histórico e validações com consumidores reais
  adapters/                          # preparação protegida e síntese opcional
  lib/                               # transição e caminhos com vinculações literais
integrations/, scripts/, tests/       # preservar caminhos públicos e descoberta
```

## Mapa de migração

Origens relativas a `src/lib/`, salvo indicação. Destinos propostos; consumidores principais observados no desenho M2, a reconfirmar por corte. A mudança de pasta não autoriza mudar comportamento.

| Origem | Destino e responsabilidade | Dependências a tratar | Consumidores; risco |
| --- | --- | --- | --- |
| `projects.js`, `project-{config,registry,roots,revision,discovery,scan-policy,context-files,structure}.js`, `registry-readiness.js`, `context-path-secret-policy.js`, `create-name-key.js` e `unicode-data/` | `src/projects/`: resolução, raízes, revisão, chaves de caminho e fontes delimitadas | Git, filesystem e registo; classificação de linguagens fornecida pela composição, não exigida para identificar um checkout | Rotas de projetos, Context, Impact, analisadores; **alto** para identidade, worktrees e exclusões. |
| `icm-{documents,index}.js`, `workspace-{index,scope}.js`, `workflow-stage-{contract,inputs,references,dependencies}.js` | `src/icm/`: documentos, âmbito documental e regras de etapa. A retoma é independente do índice genérico | Separar validação de nomes hoje importada da política do Context Pack, mantendo motivos de recusa | Context Pack, overview, benchmarks de etapa; **médio/alto** para truncagem, comparação e seleção. |
| `agent-manifest.js`, `direct-coupling-producer.js`, `reserved-from-track-b-witness.js` | **Preservar os caminhos no corte inicial.** Rever manifesto, produtor e consumidor como um vínculo antes da sua migração | A prova Track B fixa caminhos e bytes; um reexport não é equivalente. Confirmar também as referências em `docs/project-icm.md` | Emissor, Scope e fixtures; **alto** para a validade dos testemunhos. |
| `analyzer-service.js`, `analysis-cache.js`, `graph-intelligence.js`; contrato e seletor em `src/analyzers/common/` | `src/analysis/`: contrato, seleção e análise de snapshot. A cache mantém o percurso atual até prova de paridade | Fontes/identidade e contratos; produtores concretos são ligados no arranque. A retoma não usa a cache | Explore, Context, Impact e cache HTTP; **alto** para ordem, fallback e cobertura. |
| `indexer.js`, `symbol-index.js`, `track-a-symbol-resolution.js`, `symbol-target-completeness-witness.js`, `test-behavior-examples.js` | `src/analyzers/dotnet/` para SCIP e índice; `src/analyzers/typescript/` para resolução, testemunhos e exemplos semânticos TS/JS | Preservar versões e identidade dos produtores. Scope e briefs recebem a capacidade, não o compilador | Index/cache, Scope, briefs, testes Track A; **alto** para identidade e completude. |
| `task-context*.js`, `project-impact*.js`, `impact-{policy,traversal,origin-form}.js`, `test-path.js` | `src/intelligence/{context,impact}/`; regra de caminhos de teste partilhada com dono explícito | ICM opcional em Context; análise e fontes em ambos. Partilhar apenas regras equivalentes, não relevância com evidência de impacto | Rotas, Scope, perguntas, benchmarks; **alto** para proveniência, seleção e revalidação. |
| `effective-task-scope*.js`, `project-scope-symbol-evidence.js`, `compare-observed-tasks.js`, `task-conflict-*.js`, `shared-path-advisory.js` | `src/intelligence/{scope,conflicts}/`: âmbito e comparação, sem dependência de rotas | Context, Impact e contratos de evidência de símbolos; retirar tradução HTTP da composição sem mudar envelopes | ETS, conflitos e worker protegido; **alto** para recusas e ETS v1/v2. |
| `project-{create,operation}-observation.js`, `operation-tree-evidence.js`, `directory-transfer-evidence.js`, `create-destination-absence-witness*.js` | `src/intelligence/operations/`: observação de operações e prova de ausência no domínio observado | Snapshot, política de caminhos, Impact e Scope; manter observação separada da intenção | Rota, scripts, briefs e testes; **alto** para limites aninhados e cobertura. |
| `project-question.js`, `project-symbol-location.js`, `project-{file,validated}-history.js`, `project-overview.js`, `task-brief*.js`, `behavior-brief.js`, `change-contract-brief.js`, `static-import-brief.js` | `src/intelligence/{questions,briefs}/` para composição e `src/evidence/` para histórico e validação partilhada | Separar do Scope apenas a validação de dados realmente partilhada; síntese e capacidades específicas fornecidas pelos adaptadores | Perguntas, overview, briefs, CLI e benchmarks; **médio/alto** para prova histórica e contratos opcionais. |
| `guarded-task-context.js`, `task-diff-audit.js`, `local-project-synthesis.js`; `src/routes/`, `integrations/`, entradas CLI | `src/adapters/` para JS de integração; manter HTTP, Python e entradas públicas nos mesmos caminhos | Âmbito, conflitos, auditoria Git, invocação opcional de modelo e configuração existente | Worker, scripts, plugin e UI; **alto** para opt-in, seleção de ferramentas e limites de autoridade. |

Por corte: caracterizar consumidores e recusas, mover sem mudança semântica, depois alterar composição se necessário. Preservar API/CLI, envelopes e códigos, ETS v1/v2, identidade/revisão/worktree/snapshot, seleção de perfis e limites de execução. Manter um caminho de reversão no mesmo serviço sem migrar dados, inclusive quando houver reexports temporários. Não retirar caminhos com consumidores por verificar, provas vinculadas ou fixtures sem um plano próprio; não mover suites sem demonstrar a mesma descoberta de `tests/*.test.js` e as mesmas exclusões do CI.

## Baselines antes de otimizar

A NEX-ARCH-05 estabelece o protocolo e a referência determinística inicial antes de modificações com impacto em desempenho. Para funcionalidades novas, como retoma, medir a primeira variante correta **sem** a otimização, antes de a ativar. A medição com IA precisa de autorização própria e é condição para alegações ou promoção de ganhos com IA, não para fazer uma extração estrutural equivalente. Nenhuma baseline foi executada neste M4.

| Pista | Referência e controlo | Desfechos e métricas |
| --- | --- | --- |
| **Determinística, sem IA** | Fixar checkout, versões de fornecedor/política, máquina/runtime, fixtures, âmbito e orçamentos. Comparar referência sem otimização, candidato com otimização desligada e ligada: a frio, em repetição e após mudar fonte ou acesso. Guardar seleções e medições emparelhadas. | Verificar primeiro paridade de resultados, recusas, proveniência e cobertura. Medir leituras, bytes, análises, cache e latência (mediana e percentil alto, com amostra indicada). Incluir preparação e revalidações, não apenas a função interna. |
| **Com IA, ponta a ponta** | Emparelhar Hermes sem Nexus, integração atual e candidato. Isolar o efeito da otimização com a variante desligada; fixar tarefa, revisão, modelo/versão, esforço, permissões e critérios independentes de aceitação. Separar consumo real de estimativas. | Reportar aceites, recusas, falhas e regressões; depois chamadas, tokens, custo observado e tempo por tarefa aceite, incluindo preparação, delegação quando autorizada, repetições, testes e revisão. Com zero aceitações, o rácio é indefinido. |

Fixar amostras, limites de regressão e qualidade mínima antes dos ensaios. Não ativar por defeito uma otimização sem referência comparável e preservação de cobertura e segurança. Os resultados históricos de [benchmarks](15_ACCEPTANCE_AND_BENCHMARKS.md) não são automaticamente a baseline deste corte.

## Tarefas e dependências

O estado das tarefas NEX-ARCH-03 a 05 está em [Coordenação](../../coordenacao/STATUS.md); as aceitações da 04/05 mantêm-se. O [roadmap de estabilização](09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06) tem prioridade sobre a expansão funcional da NEX-ARCH-06; não inicia sucessores nem revoga a sequência técnica abaixo. P0: pré-requisito do primeiro corte ou de um contrato posterior; P1: extração e paridade; P2: adoção e extensão após as garantias anteriores. Cada tarefa segue Diagnóstico → Plano → Implementação → Validação quando aplicável, com autorizações separadas e autoria de produção do utilizador salvo concessão expressa.

| ID | Prioridade e entrega | Depende de | Critério de aceitação e fronteira |
| --- | --- | --- | --- |
| NEX-ARCH-03 | P0 · Base documental reproduzível | NEX-ARCH-02 | Fixar uma referência versionada aprovada para a NEX-ARCH-01; retoma a frio localiza ficha, etapa e fontes sem sessão nem artefactos locais. Controlar a revisão sem catálogo. Não implica publicação. |
| NEX-ARCH-04 | P0 · Motor local de retoma | NEX-ARCH-02, NEX-ARCH-03 | Exercer o contrato e as recusas no Nexus. Mesma base produz a mesma projeção; sem efeitos, modelos, scan global ou dependência do Context Pack. Projetos sem ICM mantêm as operações independentes. |
| NEX-ARCH-05 | P1 · Fronteiras e baseline | NEX-ARCH-04 | Inventariar as exceções de transição, introduzir a [verificação arquitetural](03_TARGET_ARCHITECTURE.md#automated-boundary-checks) e migrar primeiro os contratos de etapa/observação usados. Preservar saídas, erros, consumidores e descoberta. Registar referência de desempenho antes de otimizar o percurso afetado. |
| NEX-ARCH-06 | P0 inventário; P1 contrato e fornecedor | NEX-ARCH-05 para fechar contrato/migrar; nenhum predecessor técnico para preparar o inventário | **06a:** antes de fechar o contrato, inventariar nos projetos especificamente autorizados, com revisão, linguagens, frameworks, manifestos/fontes, capacidades requeridas e cobertura comprovada/incerta, sem credenciais. Autorização separada antes de observar projetos reais. **06b:** rever o contrato com esse inventário; não extrapolar a projetos não observados. **06c:** migrar um fornecedor existente e ligar um segundo por composição sem mudar o seletor genérico. Preservar fallback, versões e cobertura parcial. |
| NEX-ARCH-07 | P1 · Observação partilhada no pedido | NEX-ARCH-05 | Comparar com a baseline determinística. Partilhar a observação inicial entre Context e Impact; manter revalidações e recusas em caso de alteração a meio. Acordar a fronteira com a 06 antes de tocar nos mesmos consumidores; não depende de fornecedores novos. |
| NEX-ARCH-08 | P2 · Reutilização e invalidação seletiva | NEX-ARCH-07; NEX-ARCH-09 para reutilização multi-repositório | Derivados invalidados por alterações de fonte, acesso, política ou fornecedor; equivalência com reutilização desligada. Orçamentos por tarefa e papel, proveniência e incompletude explícitas. Comparar com as baselines aplicáveis antes de ativar. |
| NEX-ARCH-09 | P2 · Workspace multi-repositório | NEX-ARCH-04, NEX-ARCH-05 | Política de acesso aprovada; cada membro mantém autorização, identidade, revisão e worktree próprias. Um membro recusado ou indisponível não concede acesso lateral nem permite certificar cobertura completa. |
| NEX-ARCH-10 | P2 · Adaptador Hermes por projeto | NEX-ARCH-04; NEX-ARCH-09 só para uso multi-repositório | Aprovar a vinculação a um projeto mesmo no piloto simples. Piloto opt-in com papéis temporários, sem novo perfil especialista fixo; provar recusas, paridade e reversão sem mudar a predefinição instalada. |
| NEX-ARCH-11 | P2 · Adoção e reversão | NEX-ARCH-06, NEX-ARCH-10 | Adoção, diagnóstico e reversão reproduzíveis sem edição manual em série dos perfis nem alargamento das permissões por defeito. Instalação e execução exigem autorização. |
| NEX-ARCH-12 | P2 · Referência Faturas | NEX-ARCH-11; NEX-ARCH-09 se o caso for multi-repositório | Acesso separado e cobertura necessária confirmados; aplicar o inventário da 06 e demonstrar um caso autorizado, com limitações explícitas. Não substituir automaticamente a prova de entrega existente. |

**Sequência de implementação:** contrato 02 aceite → referência 03 versionada e aceite → 04 autorizada → 05. A definição do inventário 06a pode ser antecipada, e a sua recolha só avança com autorização; o seu resultado precede a decisão 06b. Depois da 05, 06 e 07 usam contratos acordados e não têm de esperar pela integração Hermes. Não fazer otimizações, composição de repositórios ou mudanças de predefinição no corte de retoma.
