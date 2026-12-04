#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "usage: run-fnn-with-password.sh PASSWORD_FILE COMMAND [ARG ...]" >&2
  exit 2
fi

password_file=$1
shift
IFS= read -r FIBER_SECRET_KEY_PASSWORD < "$password_file" || [[ -n "$FIBER_SECRET_KEY_PASSWORD" ]]
export FIBER_SECRET_KEY_PASSWORD
exec "$@"
