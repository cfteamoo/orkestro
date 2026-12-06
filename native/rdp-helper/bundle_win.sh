#!/usr/bin/env bash
# Bundle the RDP helper for Orkestro for Windows (run in an MSYS2 UCRT64 shell).
#
# Copies the built helper and every DLL it needs from MSYS2 (FreeRDP, WinPR, OpenSSL, FFmpeg,
# the gcc runtime…) into <dist>, next to the .exe where Windows finds them, plus OpenSSL's legacy
# module (MD4 for NTLM/NLA) into <dist>/libs/ossl-modules. Then checks that:
#   - the helper starts with MSYS2 out of the PATH (only the bundled DLLs and Windows' own), (prints usage and exits with code 2 without arguments);
#   - MD4 works with the bundled libraries (--selftest).
# A failed check stops the Windows build.
#
# Usage: bundle_win.sh <helper.exe> <dist folder>
set -euo pipefail
EXE="$1"
DIST="$2"
rm -rf "$DIST"
mkdir -p "$DIST/libs/ossl-modules"
cp "$EXE" "$DIST/orkestro-classic-rdp-helper.exe"

PREFIX="$(cygpath -w /ucrt64/bin | tr '\\' '/')"
copy_deps() {
  ntldd -R "$1" | tr '\\' '/' | grep -i -F "$PREFIX" | sed -E 's/.*=> (.*) \(0x.*/\1/' | sort -u | while read -r dll; do
    cp -n "$(cygpath -u "$dll")" "$DIST/" || true
  done
}
copy_deps "$DIST/orkestro-classic-rdp-helper.exe"
cp /ucrt64/lib/ossl-modules/legacy.dll "$DIST/libs/ossl-modules/"
copy_deps "$DIST/libs/ossl-modules/legacy.dll"

echo "bundled $(ls "$DIST" | wc -l) files, $(du -sh "$DIST" | cut -f1)"

# Checks, with MSYS2 out of the helper's PATH: only the bundled DLLs and Windows' own.
cd "$DIST"
CLEAN="/c/Windows/System32:/c/Windows"
set +e
/usr/bin/env PATH="$CLEAN" ./orkestro-classic-rdp-helper.exe >/dev/null 2>&1
code=$?
set -e
if [ "$code" != 2 ]; then
  echo "the helper did not start (exit code $code)" >&2
  exit 1
fi
/usr/bin/env PATH="$CLEAN" ./orkestro-classic-rdp-helper.exe --selftest
# The network works: nothing listens on 127.0.0.1:1, so FreeRDP must say the server did not answer
# — not that the name was not found (Windows sockets not switched on, Orkestro for Windows 0.2).
set +e
out="$(ORK_RDP_PW=x ORK_RDP_OPTS='cert=0' /usr/bin/timeout 60 /usr/bin/env PATH="$CLEAN" ./orkestro-classic-rdp-helper.exe 127.0.0.1 1 user '' 800 600 2>&1 | tr -d '\000')"
set -e
if printf '%s' "$out" | grep -a -q 'DNS_NAME_NOT_FOUND'; then
  printf '%s\n' "$out" | tail -20 >&2
  echo "the helper could not resolve 127.0.0.1: Windows sockets are not working" >&2
  exit 1
fi
if ! printf '%s' "$out" | grep -a -q 'CONNECT_FAILED'; then
  printf '%s\n' "$out" | tail -20 >&2
  echo "unexpected answer from the network check" >&2
  exit 1
fi
echo "helper ok (network check passed)"
