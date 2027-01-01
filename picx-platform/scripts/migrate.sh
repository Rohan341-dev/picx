#!/usr/bin/env bash
set -euo pipefail

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../apps/backend" && pwd)"

cd "$BACKEND_DIR"
exec .venv/bin/python manage.py migrate "$@"
