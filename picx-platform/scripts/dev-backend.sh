#!/usr/bin/env bash
set -euo pipefail

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../apps/backend" && pwd)"

if [[ ! -x "$BACKEND_DIR/.venv/bin/python" ]]; then
  echo "Backend virtualenv missing. Create it first:" >&2
  echo "  python3.12 -m venv $BACKEND_DIR/.venv" >&2
  echo "  $BACKEND_DIR/.venv/bin/pip install -r $BACKEND_DIR/requirements.txt" >&2
  exit 1
fi

cd "$BACKEND_DIR"
exec .venv/bin/python manage.py runserver "${PICX_BACKEND_HOST:-127.0.0.1}:${PICX_BACKEND_PORT:-8000}"
