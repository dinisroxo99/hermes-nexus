# NEX-ARCH-05 — Contrato de execução autónoma M5

## Adenda do operador — corte D

O operador aprovou o contrato em `24b9cca` e, após os ensaios offline em `7777bb3`, rejeitou o versionamento do pack e a sua infraestrutura de distribuição. A decisão posterior autoriza **exclusivamente para a CI Lite** `fetch-depth: 0` no checkout existente, a chamada do verificador depois de `npm ci` e um preflight Git nativo antes do `npm test` original. A opção privilegia simplicidade e manutenção, não uma redução de transferência. Quando se reproduz um SHA anterior ao verificador, mantém-se a reprodução desse SHA e da seleção original sem tentar carregar um verificador inexistente.

A restrição de profundidade dos pontos abaixo corresponde ao contrato original; esta adenda prevalece só nesse ponto. Mantêm-se `persist-credentials: false`, triggers, permissões, runner, instalação, testes, exclusões, reprodução manual por SHA, Git do Nexus só de leitura e a proibição de publicar, acionar CI remoto, tocar em serviços ou iniciar sucessores. Não se autorizam novos mecanismos de autenticação, dependências ou packs versionados. A decisão não constitui aceitação técnica ou humana do resultado.

**Texto original de `24b9cca`:** os estados de proposta e as aprovações pendentes abaixo são históricos. A aprovação posterior e esta adenda delimitam a execução; não são aceitação da entrega.

## Objetivo, âmbito e retoma

Executar os cortes A–D da [ficha técnica](../tarefas/NEX-ARCH-05.md), que contém a sequência de implementação, os ficheiros candidatos, a matriz de aceitação e a reversão. Âmbito: somente o checkout Hermes Nexus, a verificação arquitetural, a migração mínima e a baseline determinística descritas. Aplicar o [modelo M5](../templates/execucao-m5.md) sem reabrir a arquitetura ou repetir a validação aceite da NEX-ARCH-04 como tarefa própria.

Antes de implementar: confirmar projeto, branch, `HEAD`, índice, alterações do operador, versões de Git/Node e dependências já instaladas. A [revisão aceite da NEX-ARCH-04](../tarefas/NEX-ARCH-04.md#aceitação-do-operador) é a âncora do código de partida, não necessariamente o `HEAD` depois dos microcommits documentais. Se o novo `HEAD` só acrescentar os documentos esperados, fixar e registar esse SHA para a execução; se qualquer entrada técnica mudar, parar até reconciliar a base. Confirmar também a presença dos dois objetos históricos usados pelo ensaio local, sem os substituir ou os adquirir por inferência.

## Autorizações propostas — ainda não concedidas

| Ação | Limite a aprovar |
| --- | --- |
| Leitura e implementação | Ler Git e fontes locais do checkout; autorizar, como exceção delimitada à autoria do operador, coordenação e delegados a escrever código de produção, regressões, benchmark e documentação diretamente ligados aos cortes A–D. Congelar por corte os caminhos e um dono por ficheiro antes de escrever. Novas áreas ou mudanças de arquitetura exigem decisão do operador. |
| Verificação e medições | Executar só a seleção local abaixo, sem rede externa ou credenciais, com checkout e serviços protegidos de efeitos persistentes. Usar apenas ferramentas e dependências já instaladas. Fixtures Git descartáveis são permitidas apenas na área temporária; não criar, mudar ou limpar branches/worktrees do checkout Nexus. |
| Integração de CI | Propor adicionar o comando do verificador ao workflow existente, se o operador aprovar essa edição. Não alterar triggers, exclusões, instalação, configuração do runner, fetch-depth ou permissões por inferência. Não acionar CI, usar credenciais ou executar `push`. |
| Sempre vedado neste contrato | `git add`, `commit`, `push`, `merge`, `checkout`, `reset`, mudanças de branch/worktree, instalação/atualização, alterações ao serviço/runtime/perfis/plugins, novas dependências, acesso a outros projetos, saída de dados, IA pelo produto ou benchmark com modelos. Sem otimização, rollout, novos endpoints ou sucessores. |

## Delegação, revisão e correções

O coordenador ordena os cortes, integra, verifica resultados reais e mantém os recibos ICM. Proposta de máximo de **três subagentes simultâneos**, apenas com opções anunciadas no `model_map` e se houver trabalho útil separável:

| Rota proposta | Responsabilidade |
| --- | --- |
| `icm-terra-medium` / `icm-terra-high` | Testes delimitados, fixtures ou documentação/recibos. |
| `icm-sol-medium` / `icm-sol-high` | Implementação ou depuração de um corte delimitado, sem rever de forma independente o próprio trabalho. |
| `icm-astra-high` | Revisão independente, SPEC primeiro e QUALIDADE depois. Reservar `icm-astra-xhigh` para questão crítica justificada, dentro dos limites aprovados; não decide alterações de arquitetura pelo operador. |

Um autor por ficheiro; nenhuma leitura/escrita delegada fora do mesmo âmbito da tarefa. Não delegar por rotina. Máximo de **três ciclos de correção por problema**; reproduzir, corrigir a causa, repetir a seleção afetada e pedir nova apreciação do delta quando necessário. Se o revisor independente estiver indisponível, declarar o gate pendente.

## Testes locais propostos

Antes da suite, provar isolamento, dependências disponíveis, histórico Git local e exclusões. Não executar a suite se exigir rede, credenciais, serviços externos ou efeitos persistentes não autorizados. Comandos abaixo são para a futura execução; os caminhos novos só se aplicam depois de existirem no corte aprovado.

```text
node --test tests/task-context-stage.test.js tests/task-context-inputs.test.js tests/task-context-references.test.js tests/task-context-dependencies.test.js tests/task-context-transitions.test.js
node --test tests/icm-task-resumption.test.js tests/icm-task-resumption-local.test.js
node --test tests/architecture-boundaries.test.js
node scripts/check-architecture-boundaries.mjs
node scripts/benchmarks/measure-icm-boundaries.mjs
npm run check
npm test
```

Executar também `node --test tests/task-context.test.js tests/project-impact.test.js` para os percursos independentes. Se a seleção não demonstrar o caso sem ICM documental, acrescentar uma regressão delimitada à operação escolhida, sem afrouxar a matriz. Fixar comandos finais, fixture e contadores da baseline antes do lote; repetir os mesmos casos no candidato. Comparar a suite com a base no mesmo ambiente; as 82 falhas da NEX-ARCH-04 permanecem registadas, mas não fornecem uma dispensa para falhas novas nem um resultado de CI.

## Eficiência, aceitação e condições de paragem

Preferir grafo e comparações determinísticas, ensaios dirigidos por corte e recibos válidos reutilizados. Registar latência e recursos observados, não ganhos estimados; sem chamadas a modelos pelo produto. Guardar a cada passagem etapa, revisão, última evidência, bloqueio e próxima ação. Fechar execução técnica quando a matriz da ficha, o diff no âmbito, as regressões e o parecer independente SPEC/QUALIDADE estiverem demonstrados; entregar para aceitação do operador, não em seu nome.

Parar perante base/autoridade divergente, arquitetura a decidir, falhas novas sem correção dentro do limite, verificação essencial indisponível, risco não previsto, três ciclos esgotados ou entrega pronta. Ensaios locais sem CI remoto não se convertem em CI executado. Não iniciar outro item.

## Decisões e aprovação pendentes

1. **Autorizar ou ajustar a concessão M5 acima:** escrita de produção, delegação, seleção local, fixtures e medição offline. Sem essa decisão, manter apenas este plano documental.
2. **Confirmar o desenho operacional do verificador e do CI:** recomendados o parser `typescript` já presente no manifesto, raízes/cadeias explícitas e passo local no workflow atual. O CI normal faz checkout superficial; os testes da 04 pedem SHAs históricos. Na entrada do corte D, comprovar a disponibilidade desses objetos no ambiente aplicável. Se não estiverem disponíveis, submeter separadamente a opção de aprovisionamento de histórico; não mudar a profundidade, retirar testes ou aceitar cobertura parcial por defeito.
3. **Confirmar o protocolo de medição da ficha:** amostras, controlo e limites propostos, antes da primeira medição. No preflight fixar ambiente e fixture concreta. Se não houver um ambiente comparável ou a paridade falhar, não produzir uma baseline como se fosse válida.

**Aprovação efetiva:** pendente. Ao aprovar, indicar versão/revisão ou identificação inequívoca deste documento e as ressalvas, se houver. Esta aprovação é distinta de aceitar o resultado futuro ou publicar commits.
