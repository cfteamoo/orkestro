#!/usr/bin/env bash
# Build orkestro-classic-vpn.exe (Orkestro for Windows) in an MSYS2 UCRT64 shell: one static .exe that
# needs nothing but Windows (rasapi32 is part of it). Output: dist/orkestro-classic-vpn.exe.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
gcc -O2 -Wall -municode -static -o dist/orkestro-classic-vpn.exe vpn.c -lrasapi32 -liphlpapi -lws2_32
# It starts and answers without arguments (exit code 3: usage).
set +e
/usr/bin/env PATH="/c/Windows/System32:/c/Windows" ./dist/orkestro-classic-vpn.exe >/dev/null
code=$?
set -e
if [ "$code" != 3 ]; then
  echo "orkestro-classic-vpn.exe did not start (exit code $code)" >&2
  exit 1
fi
# list answers (no VPN on the build machine: nothing, but no error).
/usr/bin/env PATH="/c/Windows/System32:/c/Windows" ./dist/orkestro-classic-vpn.exe list
/usr/bin/env PATH="/c/Windows/System32:/c/Windows" ./dist/orkestro-classic-vpn.exe route 127.0.0.1 || true
echo "built dist/orkestro-classic-vpn.exe ($(du -h dist/orkestro-classic-vpn.exe | cut -f1))"
