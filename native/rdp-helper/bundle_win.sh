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
cp "$EXE" "$DIST/ork-rdp-helper.exe"

PREFIX="$(cygpath -w /ucrt64/bin | tr '\\' '/')"
copy_deps() {
  ntldd -R "$1" | tr '\\' '/' | grep -i -F "$PREFIX" | sed -E 's/.*=> (.*) \(0x.*/\1/' | sort -u | while read -r dll; do
    cp -n "$(cygpath -u "$dll")" "$DIST/" || true
  done
}
copy_deps "$DIST/ork-rdp-helper.exe"
cp /ucrt64/lib/ossl-modules/legacy.dll "$DIST/libs/ossl-modules/"
copy_deps "$DIST/libs/ossl-modules/legacy.dll"

echo "bundled $(ls "$DIST" | wc -l) files, $(du -sh "$DIST" | cut -f1)"

# Checks, with MSYS2 out of the PATH: only the bundled DLLs and Windows' own.
cd "$DIST"
export PATH="/c/Windows/System32:/c/Windows"
set +e
./ork-rdp-helper.exe >/dev/null 2>&1
code=$?
set -e
if [ "$code" != 2 ]; then
  echo "the helper did not start (exit code $code)" >&2
  exit 1
fi
./ork-rdp-helper.exe --selftest
echo "helper ok"
