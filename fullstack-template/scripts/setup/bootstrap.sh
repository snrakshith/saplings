#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ ! -f .env ]]; then cp .env.local.example .env; echo 'Created .env from host-local example; rotate secrets before deployment'; fi
npm install --no-audit
npm run build -w @sapling/contracts
printf '\nReady. Run npm run infra:up and npm run dev.\n'
