#!/bin/bash
# Publica a camada de dados + CLI em /srv/agentes/shared (sem credenciais) para todos os agentes.
set -e
D=/srv/agentes/shared/dados-produtos
mkdir -p $D /srv/agentes/shared/orquestracao/painel-copia
cd "$(dirname "$0")/.."
cp dados.mjs mcp.mjs GUIA.md $D/
cp bin/dados-produtos /srv/agentes/shared/bin/dados-produtos
chmod 755 /srv/agentes/shared/bin/dados-produtos; chmod -R a+rX,g+rwX $D 2>/dev/null || true
