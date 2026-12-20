#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
npm run verify
echo 'Release verified locally. Publish images with immutable tags via CI.'
