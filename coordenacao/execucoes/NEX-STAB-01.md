# NEX-STAB-01 — Contrato de execução autónoma M5

**Estado:** proposta preparada em M2, sem autorização de execução. **Operador:** utilizador responsável pelo Nexus. **Aprovação efetiva:** pendente.

O [modelo M5](../templates/execucao-m5.md) separa a [ficha técnica](../tarefas/NEX-STAB-01.md), fonte das responsabilidades, ficheiros, critérios e reversão, deste contrato, fonte das permissões propostas, dos limites e da paragem. Nem o M2 atual nem as aprovações históricas de 04/05 concedem escrita de produção ou execução para esta tarefa.

## Objetivo, âmbito e retoma

- Apenas o checkout Hermes Nexus, `main`, base técnica `0be785ed80cbf45725536969c9e0682cfb591614`, e réplicas descartáveis desse repositório. Entregar os cortes A–E, corrigindo os achados do M6 sem repetir a auditoria geral. Preservar o NO-GO para publicação até decisão separada do operador; não iniciar sucessores.
- No arranque autorizado, confirmar raiz, branch, `HEAD`, índice, alterações do operador, versão das ferramentas e disponibilidade das dependências offline. Se `HEAD` avançar só pelos microcommits documentais previstos, confirmar a equivalência das entradas técnicas a `0be785e` e fixar a revisão efetiva. Validar os bytes das entradas, não só o SHA; não copiar CRLF físicos para a validação LF nem normalizar o original. Divergência técnica ou sobreposição com trabalho do operador bloqueia o corte afetado até reconciliação.
- Reutilizar o diagnóstico M6 e recibos identificados na ficha, com o seu âmbito e a sua validade. À falta de recibo bruto, preservar o resumo, declarar a lacuna e distinguir controlo necessário de repetição dispensável. Não criar outro formato de evidência.

## Autorizações e limites

| Ação | Concessão proposta e limite |
| --- | --- |
| Leitura, escrita e correções | Após aprovação, exceção expressa à autoria de produção pelo operador para a coordenação e delegados escreverem **apenas** os ficheiros candidatos e regressões dos cortes A–E identificados na ficha. Fixar por corte caminhos e donos antes de editar. Autorizar também o registo das etapas/recibos e do estado da tarefa nos modelos ICM existentes. Corrigir só a causa demonstrada e os achados SPEC/QUALIDADE dentro desse âmbito; não antecipar melhorias do roadmap. |
| Execução e isolamento | Aprovar os ensaios dirigidos e a validação final abaixo, no Nexus ou na sua réplica exclusivamente offline; a suite final corre só na réplica LF. Novo scratch privado, histórico já local, dependências pré-verificadas montadas em leitura, rede externa e credenciais inacessíveis, exclusões existentes mantidas. Só a réplica/fixtures temporárias podem receber operações Git necessárias à sua constituição; checkout/índice/refs originais continuam só de leitura para Git. Nenhuma instalação, serviço real, benchmark ou chamada a modelos pelo produto. |
| Delegação | Propor no máximo três subagentes simultâneos, só quando houver trabalho separável, com opção literal do `model_map`, âmbito e resultado explícitos. `icm-terra-medium` para fixtures/testes delimitados ou documentação, `icm-sol-high` para implementação/depuração e `icm-astra-high` para revisão independente SPEC e depois QUALIDADE. Um dono por ficheiro; autores não se autoaprovam. O coordenador verifica os resultados reais e mantém os mesmos limites para delegados. |
| Entrega e efeitos externos | Proibidos Git mutável no original, staging/commits/push pelo agente, rede externa, CI remoto, edição do workflow, alterações a dependências, configuração, credenciais, perfis, plugins, serviços ou outros projetos. Sem expansão de capacidades, alterações públicas não decididas, pacotes, caches ou infraestrutura de recibos nova. Apresentar microcommits ao operador, sem os executar. |

## Implementação, testes e revisão

1. Por corte: confirmar o oráculo do contrato, observar o RED no comportamento pretendido, aplicar a menor correção e obter GREEN na mesma seleção e nos controlos. Não enfraquecer asserções, excluir testes, mudar limites, introduzir facades ou dividir ficheiros mecanicamente. Aplicar 4 parâmetros, 126 caracteres por linha de código, 50 linhas de código por função e 300 por ficheiro de código alterado/novo; se houver conflito de limites no legado, apresentar o excerto, contagem e menor opção ou exceção antes de a aceitar. As exceções da NEX-ARCH-05 não transitam.
2. **Seleções propostas, não executadas em M2:**
   ```text
   node --test tests/icm-task-resumption.test.js tests/icm-task-resumption-local.test.js
   node --test tests/architecture-boundaries.test.js tests/architecture-boundaries-policy.test.js
   node --test tests/stage-declaration-isolation.test.js tests/workflow-stage-observation.test.js tests/task-context.test.js tests/project-impact.test.js
   node scripts/check-architecture-boundaries.mjs
   npm run check
   npm test -- --test-reporter=tap
   ```
   A–C usam primeiro a seleção de retoma, D–E a de fronteiras (incluindo `tests/architecture-boundary-load-coverage.test.js` se criado no corte D); usar a seleção de paridade no candidato integrado e antes da suite quando um corte afetar esses percursos. Executar na réplica final o bloco histórico já versionado da CI Lite antes dos testes que usam esses objetos, sem editar ou acionar a CI. Preservar a descoberta `tests/*.test.js`, a seleção e os opt-ins/exclusões existentes. Guardar a saída real de cada passo, não só do último comando da shell. O gate Node comparável é o M6 em LF (zero falhas), não a execução anterior com CRLF. Reutilizar o Python M6 para entradas inalteradas; se deixarem de ser equivalentes, justificar a nova validação aplicável sem instalar ou importar o ambiente Hermes inteiro.
3. Guardar comando, revisão/hashes, ambiente/isolução, seleção, contagens, asserções relevantes e exclusões, com os registos das [etapas 03/04](../../docs/workflows/icm/CONTEXT.md) e um resumo versionável sem dados privados. Registar `não executado`, `inconclusivo` ou `bloqueado` quando apropriado; nunca confundir zero diagnósticos com cobertura integral, teste local com CI remota ou retoma informativa com execução autorizada.
4. Revisão independente sobre o diff e recibos: **SPEC** primeiro (matriz, compatibilidade, acesso, base, limites, cobertura, invariantes), **QUALIDADE** depois (responsabilidades, alterações mínimas, regras estruturais, regressões e reversão). Rever de novo os deltas corrigidos, sem repetir o que continua válido. Máximo de **três ciclos por problema** (causa → correção → verificação → reapreciação); não enfraquecer as condições para obter aprovação. A ausência de revisor independente não pode ser substituída por autorrevisão.

## Eficiência, aceitação e paragem

Reutilizar os recibos válidos do M6 e deixar as diferenças intencionais circunscritas aos cinco achados. Não repetir a auditoria dos 24 commits nem a baseline de desempenho da NEX-ARCH-05. Registar a última evidência, bloqueio e ação por corte, distinguindo o que existe no código, o que foi instalado e o que foi executado.

Parar no corte afetado se a base ou a autorização divergir, se for necessária uma decisão de arquitetura/contrato, se não houver ambiente seguro ou prova obrigatória, se houver risco não previsto ou se se esgotarem os ciclos. Entregar e parar quando todos os critérios da ficha estiverem demonstrados, SPEC e QUALIDADE independentes concluídas e o diff no âmbito. A aceitação da estabilização, a remoção do NO-GO, o CI remoto, a publicação, a prova operacional noutro projeto e o início de sucessores são decisões distintas.

## Decisões e aprovação pendentes

1. **Concessão M5:** o operador deve aprovar expressamente esta versão/revisão, os cortes, os limites e as permissões propostas. Até lá, apenas a preparação documental em M2.
2. **A — Prova de artefacto:** usar o papel e os vínculos já reconhecidos pelo contrato/perfil. A leitura M2 confirma que o verificador de referências genérico só demonstra caminho/âncora e conteúdo, não o papel do artefacto. Antes da alteração, identificar qual observação existente demonstra esse papel. Se não existir, apresentar a diferença entre manter `indeterminate` no perfil atual e admitir uma forma explícita de prova, com impacto nos casos legítimos. Não converter nome, extensão, âncora ou texto arbitrário em prova, nem acrescentar metadados, marcar todos os documentos como técnicos ou exigir recibos indiscriminadamente.
3. **B — Coexistência de dois motivos fatais:** aplicar primeiro `access_changed` e `base_changed` como recusas opacas. Para a mesma recolha válida, a proposta é manter a precedência documentada: `limit_exceeded` impede observar a fonte, logo precede `reference_denied` quando este é uma recusa pontual de referência; conservar ambos nos diagnósticos admissíveis. Confirmar esta leitura com o operador se o caso concorrente não for inequívoco no contrato existente. Nos casos individuais e com diagnósticos ordinários, o envelope exigido já está definido pela ficha.
4. **C — Representação de proveniência:** preferir a projeção existente, apenas com origens autorizadas e verificadas, se ela distinguir todas as evidências relevantes sem perder a origem Git/local. Se isso exigir alargar `base`, a espécie/vocabulário da evidência, a recolha do adaptador, o formato dos recibos ou a autoridade de leitura, submeter ao operador a lacuna, alternativas, dados expostos e impacto nos consumidores antes de implementar. Não promover evidência não vinculável a prova completa.
5. **D/E — Limites da fronteira:** formas dinâmicas fora do reconhecimento estático não são certificadas. Se o grafo corrigido revelar uma aresta efetivamente proibida ou exigir alterar raiz, dispensa de cadeia, responsabilidade ou política fora do corte, apresentar a cadeia, causa e opção mínima; não aceitar cobertura parcial nem alargar silenciosamente a autorização.
