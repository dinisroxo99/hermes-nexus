# Desenvolvimento ICM do Nexus

[Coordenação](../../../coordenacao/CONTEXT.md) · [Modos](../../../coordenacao/prompts/02-MODOS-DE-EXECUCAO.md) · [Regras](../../../AGENTS.md)

Ler a ficha ou secção canónica e o contrato da etapa solicitada. Os caminhos de trabalho abaixo são relativos a `.icm-runs/<id>/` na raiz do checkout. Usar um ID local em minúsculas com hífen, ligado à ficha. Não criar execuções para conversas ou análises sem autorização de escrita. Para uma retoma, não substituir `pedido.md` existente.

| Etapa | Entradas de trabalho | Saída quando autorizada |
| --- | --- | --- |
| [01 Diagnóstico](01-diagnostico/CONTEXT.md) | `pedido.md` | `01-diagnostico.md` |
| [02 Plano](02-plano/CONTEXT.md) | Pedido e diagnóstico revisto | `02-plano.md` |
| [03 Implementação](03-implementacao/CONTEXT.md) | Diagnóstico e plano aprovado | Alterações delimitadas e `03-implementacao.md` |
| [04 Validação](04-validacao/CONTEXT.md) | Plano, implementação e diferenças reais | `04-validacao.md` |

`pedido.md` contém ID, objetivo, limites e referência à fonte. `status.md` indica etapa, revisão, trabalho existente, última evidência, pendências e próxima ação. Não guardar segredos, dados de terceiros ou conversas. O Git não é uma fronteira de privacidade. Não incluir recibos locais em imagens ou pacotes.

O resumo necessário à retoma noutro checkout fica na ficha, sem duplicar o relatório. Perante mudanças, rever a primeira etapa afetada. Uma saída não equivale a aprovação. Os cabeçalhos das etapas identificam entradas por nome; não concedem permissões nem provam que o plugin resolve automaticamente a etapa.

As fases de produto ordenam dependências entre cortes; não acrescentam etapas ao fluxo acima. Usar a [coordenação](../../../coordenacao/STATUS.md) para localizar a ficha ativa e seguir nela as fontes canónicas. Quando não houver execução em disco, usar as entradas identificadas na ficha e declarar o que falta, sem inventar recibos locais.
