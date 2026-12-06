#!/usr/bin/env bash
# Build the RDP helper, linked against FreeRDP 3.x via pkg-config.
# On macOS FreeRDP comes from Homebrew (brew install freerdp); PKG_CONFIG_PATH points at its .pc files.
# On Windows (Orkestro for Windows) it comes from MSYS2 UCRT64 and the helper is built with MinGW gcc
# (see bundle_win.sh).
set -euo pipefail
cd "$(dirname "$0")"

OUT="${1:-build/orkestro-classic-rdp-helper}"
mkdir -p "$(dirname "$OUT")"

PKGS="freerdp-client3 freerdp3 winpr3"
CFLAGS="$(pkg-config --cflags $PKGS)"
LIBS="$(pkg-config --libs $PKGS)"

EXTRA=""
case "$(uname)" in
  Darwin)
    EXTRA="-Wl,-rpath,$(brew --prefix)/lib -Wl,-headerpad_max_install_names -mmacosx-version-min=13.0"
    ;;
  MINGW* | MSYS*)
    # libcrypto is called directly on Windows (no dlsym there); ws2_32 for WSAStartup.
    LIBS="$LIBS $(pkg-config --libs libcrypto) -lws2_32"
    CFLAGS="$CFLAGS $(pkg-config --cflags libcrypto)"
    # MinGW's C library has no <threads.h>, which WinPR includes for C11 unless told so.
    # Lean windows.h everywhere (clipfiles.c too): shellapi.h clashes with FreeRDP's rail.h.
    CFLAGS="$CFLAGS -D__STDC_NO_THREADS__=1 -DWIN32_LEAN_AND_MEAN"
    ;;
esac

CC="${CC:-clang}"
$CC -O2 -Wall -Wno-deprecated-declarations $EXTRA -o "$OUT" helper.c clipfiles.c inbuf.c $CFLAGS $LIBS
echo "built $OUT"
