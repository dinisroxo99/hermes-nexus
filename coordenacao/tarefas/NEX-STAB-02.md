# NEX-STAB-02 — prioridade dos caminhos explícitos

## Encerramento no âmbito funcional M2

O operador aceitou formalmente a NEX-STAB-02 em `main@92ce1bc`. A aceitação cobre a prioridade dos caminhos explícitos elegíveis na recolha, na seleção e no corte por bytes, sem aumentar limites nem alterar exclusões ou contratos públicos. A recolha partilhada por Context, Impact e Task Brief usa ordem canónica; a entrega do Context Pack segue a primeira ocorrência normalizada no pedido. A informação relacionada ocupa o espaço restante. As omissões são sinalizadas com o motivo demonstrado, sem inferir ausência a partir de uma observação incompleta. O percurso sem caminhos explícitos e a recolha comum dos consumidores internos que comparam pedidos distintos mantêm-se.

| Corte | Commit | Alteração |
| --- | --- | --- |
| 1 | `4a4e5c02ec58e7a398d4ec94f71c23378c327afd` | Seleção, corte por bytes e diagnósticos de entrega. |
| 2 | `92ce1bc9d535ce7fb2043d094bfa4bb61a5c57a2` | Prioridade na recolha e identidade da observação partilhada. |

## Evidência reutilizada

- **Correspondência Git:** cadeia `1503cd2` → `4a4e5c0` → `92ce1bc`, com os dois assuntos e conjuntos de caminhos confirmados (9 e 8, 13 distintos). Os patches de entrega, conferidos pelos SHA-256 registados, foram aplicados aos blobs da base fora do checkout. Os blobs e modos resultantes correspondem aos de cada commit. Os 13 caminhos finais correspondem à réplica WSL exercitada, comparando CRLF como LF sem alterar ficheiros.
- **Validação funcional M5 em WSL:** RED/GREEN dirigido, 94 testes aprovados, zero falhas, zero ignorados e `npm run check` com saída 0. No caso de 16 consumidores e limite de 16 ficheiros, o pack devolve o alvo e 15 consumidores, com truncagem e incompletude. A seleção cobre ainda a pressão dos limites de recolha e bytes, a deduplicação, os diagnósticos de omissão, os pedidos sem caminhos e a correspondência Context/Impact/Task Brief.
- **Revisão independente:** `deleg_6e278081` identificou prioridade apenas local na travessia. A correção, que adia subdiretórios não relacionados até concluir a descoberta dos ramos pedidos, teve RED/GREEN próprio. O parecer de seguimento `deleg_dcb965b0` foi favorável, sem achados remanescentes no âmbito revisto. Não se repetiram testes nem revisão no encerramento documental.

## Parecer para publicação Git

**GO técnico**, limitado aos dois commits funcionais verificados e ao microcommit exclusivamente documental deste fecho. A aceitação e o parecer não constituem autorização de push, execução de CI remota, instalação, rollout ou aprovação de produção. A prova num segundo projeto e restantes critérios de lançamento são independentes deste fecho. A NEX-STAB-01 permanece encerrada; não foram iniciados sucessores.
