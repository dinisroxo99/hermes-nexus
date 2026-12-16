# NEX-ARCH-03 — Base documental reproduzível para a retoma a frio

- **Estado e etapa:** aberta, P0, [01 — Diagnóstico](../../docs/workflows/icm/01-diagnostico/CONTEXT.md) por iniciar. A abertura da ficha não autoriza a sua execução.
- **Responsável e área:** coordenação do projeto; referência documental ICM do Nexus.
- **Dependência satisfeita:** [parecer independente definitivo e aprovação da NEX-ARCH-02](NEX-ARCH-02.md#passagem-de-trabalho). A referência a preparar ainda não está fixada; `ea5fb2d` é a revisão observada sem catálogo ICM versionado, não a referência positiva.

## Pedido e limites

Preparar, quando autorizado, uma referência documental versionada e identificável para o caso `NEX-ARCH-01`, conforme o [contrato aprovado](../../docs/project-intelligence/icm-task-resumption.md#exemplos-de-aceitação). O objetivo é permitir a retoma a frio noutro checkout sem histórico de conversa nem artefactos locais. Não implementar o motor, escolher transporte ou armazenamento, executar testes, criar recibos retroativos, alterar runtime ou publicar no âmbito da abertura desta ficha.

## Critérios de aceitação

| Critério | Verificação futura pela coordenação |
| --- | --- |
| Referência positiva reproduzível | Identificar uma revisão ou referência versionada aprovada. Num checkout dessa base, localizar por ID a ficha, o contrato de Plano e as fontes explícitas de pedido, diagnóstico e decisão, com os metadados lógicos exigidos pelo contrato. |
| Controlo sem catálogo | Demonstrar documentalmente a diferença entre a base de referência e `ea5fb2d`: nesta última falta a fonte canónica em Git; não confundir fonte indisponível com ID inexistente. |
| Independência da execução | O percurso documental funciona sem sessão, modelo, Context Pack ou `.icm-runs/`. A decisão tem âmbito de orientação arquitetural e não equivale a recibo técnico ou autorização de implementação. |

## Passagem de trabalho

Última evidência: contrato de retoma aprovado em M4 na ficha anterior. Nenhum diagnóstico, checkout de prova ou validação foi executado para esta tarefa. **Próxima ação, quando autorizada:** iniciar o Diagnóstico para delimitar a referência positiva e o controlo negativo. A NEX-ARCH-04 depende da referência reproduzível aceite e de autorização explícita de implementação.
