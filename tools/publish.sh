#!/bin/sh
# Encrypt books.json and push the update to GitHub.
set -e
cd "$(dirname "$0")/.."
python3 tools/lock.py
git add -A
git commit -m "${1:-Update books}" || { echo "Nothing changed."; exit 0; }
git push
