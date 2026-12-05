#!/usr/bin/env bash
# Build orkestro-vpn.exe (Orkestro for Windows) in an MSYS2 UCRT64 shell: one static .exe that
# needs nothing but Windows (rasapi32 is part of it). Output: dist/orkestro-vpn.exe.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
gcc -O2 -Wall -municode -static -o dist/orkestro-vpn.exe vpn.c -lrasapi32
# It starts and answers without arguments (exit code 3: usage).
set +e
/usr/bin/env PATH="/c/Windows/System32:/c/Windows" ./dist/orkestro-vpn.exe >/dev/null
code=$?
set -e
if [ "$code" != 3 ]; then
  echo "orkestro-vpn.exe did not start (exit code $code)" >&2
  exit 1
fi
echo "built dist/orkestro-vpn.exe ($(du -h dist/orkestro-vpn.exe | cut -f1))"
