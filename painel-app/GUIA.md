# Dados dos produtos DC Solutions: guia de uso (MCP e CLI)

Só leitura. Só contagens e somas (sem dado de cliente). Nenhuma ferramenta altera campanha nem gasta dinheiro.
Regra: o contexto de um produto não vai para o Lead de outro; a visão geral é do Cortez/DC Solutions.

## Ferramentas
| Ferramenta | O que devolve |
|---|---|
| visao_geral | KPIs do período contra o anterior, cards por produto, série diária |
| resumo_produto(produto) | KPIs, funil, recorrência, GA4, GSC, UTM, status e lojas de um produto |
| vendas(agrupar=dia/produto/utm) | receita confirmada, novos pagantes, pedidos, reembolsos, Pix pendentes, cadastros |
| funil, recorrencia | etapas do funil; assinaturas, MRR, cancelamentos, estornos, a receber |
| midia_campanhas | Meta e Google Ads por campanha e por produto (gasto, CTR, CPA, ROAS, CAC) |
| midia_anuncios | criativos com métricas e miniatura (URL do painel e arquivo local na DCSOL) |
| ga4, gsc | sessões por origem/dia; cliques, impressões, posição |
| saude_dados | frescor de cada fonte |
| comparar_periodos | KPIs de dois períodos com diferença e % |
| status_produtos, list_tabelas, consulta_sql | status; tabelas liberadas; SELECT livre (limite 1000) |
Argumentos comuns: produto (fytform, iqnorth, partiugringa, h2h, runemoire, todos), de, ate (AAAA-MM-DD; padrão: mês atual até hoje), limite.

## CLI (agentes no Computador da DCSOL, sem token)
    /srv/agentes/shared/bin/dados-produtos ferramentas
    /srv/agentes/shared/bin/dados-produtos vendas --agrupar produto --de 2026-11-01
    /srv/agentes/shared/bin/dados-produtos resumo_produto --produto fytform
    /srv/agentes/shared/bin/dados-produtos sql "select produto, sum(receita_brl) from v_vendas_dia group by 1"
A cópia lida se renova a cada 5 minutos.

## MCP (qualquer lugar)
URL: https://painel.dcsolutions.app/mcp (Streamable HTTP, POST JSON-RPC). Cabeçalho `Authorization: Bearer <token>`.
O token fica no Cofre (MCP_DADOS_TOKEN); nunca no chat. Como conector do workspace, o agentes.chat guarda o token.
