# <ID> — Contrato de execução autónoma M5

**Estado:** proposta, sem autorização de execução. **Operador:** <quem aprova>. **Aprovação efetiva:** <referência, versão e limites; vazio até decisão explícita>.

Guardar a instância em `coordenacao/execucoes/<ID>.md`. A ficha em `coordenacao/tarefas/<ID>.md` é a fonte dos cortes, ficheiros, verificações, critérios técnicos e reversão. O contrato de execução é a fonte de quem pode agir, onde, com que meios e quando deve parar. Ligar à ficha em vez de copiar a matriz. O modo M5 não concede permissões.

## Objetivo, âmbito e retoma

- Projeto, checkout, branch e revisão de referência: <identidade, base e regra para confirmar mudanças de revisão>.
- Ficha e dependências aceites: <ligações, revisões e evidência>. Resultado a entregar: <observável>. Fora do âmbito: <exclusões e sucessores>.
- Antes de agir, confirmar identidade, estado do índice e da árvore de trabalho, revisão, versões e dependências já disponíveis. Separar fontes, instalação e evidência executada. Se o estado divergir, explicar a diferença e parar apenas nos cortes afetados; nunca corrigir Git ou ambiente por inferência.

## Autorizações e limites

| Ação | Concessão proposta e limite |
| --- | --- |
| Leituras, escrita e correções | <raiz, ficheiros e cortes; explicitar se o operador autoriza uma exceção para autoria de código de produção> |
| Ensaios e medições | <comandos/seleções, executor, ambiente, dependências, efeitos autorizados e exclusões> |
| Delegação | <rotas anunciadas no `model_map`, simultaneidade, âmbito de leitura/escrita, orçamento se definido> |
| Entrega e efeitos externos | <especificar o que fica vedado>; Git mutável, publicação, serviços, instalação, configuração, credenciais e outros projetos só com autorização separada |

Campos por preencher, ações não enumeradas e contratos em proposta não autorizam execução. Uma referência «aprovada» sem a decisão do operador e o seu âmbito não é uma concessão. A aceitação final é sempre do operador.

## Implementação, testes e revisão

1. O coordenador fixa entradas e um responsável por ficheiro, integra o diff e guarda evidência verificável. Avançar entre cortes já autorizados só após demonstrar o critério do corte precedente. Testar a recusa e o percurso positivo antes de promover cada corte; não enfraquecer asserções nem exclusões.
2. Usar Terra para testes delimitados/documentação, Sol para produção e depuração quando delegar trouxer valor, Astra para revisão independente de especificação (SPEC) e depois qualidade (QUALIDADE). Indicar a opção literal, âmbito, dono, resultado e permissões em cada delegação. Nenhum autor avalia sozinho a própria entrega; o coordenador confirma artefactos e resultados. Se a revisão independente obrigatória estiver indisponível, não a substituir por autorrevisão.
3. Antes da suite, verificar serviços, rede, credenciais, dependências e efeitos persistentes. Registar comando, saídas, revisão, ambiente, seleção e exclusões. Reproduzir falhas de base num controlo comparável; não confundir paridade de falhas com suite verde. Encaminhar achados para a menor correção autorizada, repetir a seleção afetada e rever apenas o delta.
4. Por omissão, no máximo três ciclos de correção por problema; a instância pode fixar um limite inferior. Um ciclo é diagnóstico da causa, correção, verificação e reapreciação do delta. Não contornar o limite renomeando o mesmo problema.

## Eficiência, aceitação e paragem

Preferir verificações locais determinísticas, leituras dirigidas e reutilização de recibos com entradas inalteradas. Delegar só trabalho útil e separável, sem duplicar pesquisas. Reportar métricas apenas quando observadas, com ambiente e limites; não prometer poupanças. Guardar a etapa, última evidência, bloqueio e ação autorizada para retoma a frio.

Entregar quando a matriz da ficha estiver demonstrada, SPEC e QUALIDADE independentes estiverem fechadas e o diff estiver reconciliado com o âmbito. Apresentar resultado por corte, ficheiros, ensaios e exclusões, agentes, riscos e próximos passos. Se pedido, propor microcommits sem executá-los. Parar ao atingir entrega para aceitação humana, conflito de fonte/checkout, alteração de arquitetura, risco não previsto, falta de autorização, prova obrigatória inviável ou limite de correções. Não iniciar sucessores.
