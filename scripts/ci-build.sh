#!/usr/bin/env bash
set -euo pipefail

npm run lint
npm run typecheck
npm test
npm run build
npm run build:checksums
