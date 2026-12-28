#!/bin/sh
# Installs the agent on macOS or Linux, and starts it.
set -e
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -m pip install --quiet --upgrade -r requirements.txt
.venv/bin/python -m jobagent autostart
nohup .venv/bin/python -m jobagent >/dev/null 2>&1 &
echo "Done. Your dashboard opens at http://127.0.0.1:8765"
