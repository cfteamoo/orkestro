// orkestro-vpn.exe — connects a Windows VPN for Orkestro for Windows, without a window.
//
// Windows keeps the sign-in of a VPN made in Settings so that only its own dialog (rasphone)
// uses it; `rasdial "<name>"` gets error 691. This does what that dialog does: asks Windows for
// the entry's saved dial parameters (the password comes back as a handle, never as text) and
// dials with them.
//
// Usage:   orkestro-vpn.exe dial "<VPN name>"
// Output:  "ok", or "error <code>" (a RAS error code), or "no-password" when no sign-in is saved
//          (Orkestro then opens the Windows dialog).
// Exit code: 0 connected, 1 failed, 2 no saved sign-in, 3 wrong arguments.

#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <ras.h>
#include <raserror.h>
#include <stdio.h>
#include <wchar.h>

/** The phonebooks to look in: Windows' default, then the user's and the all-users files. */
static int phonebooks(wchar_t books[3][MAX_PATH], const wchar_t* out[3]) {
  int n = 0;
  out[n++] = NULL;
  wchar_t base[MAX_PATH];
  if (GetEnvironmentVariableW(L"APPDATA", base, MAX_PATH)) {
    _snwprintf(books[n], MAX_PATH, L"%ls\\Microsoft\\Network\\Connections\\Pbk\\rasphone.pbk", base);
    books[n][MAX_PATH - 1] = 0;
    out[n] = books[n];
    n++;
  }
  if (GetEnvironmentVariableW(L"ProgramData", base, MAX_PATH)) {
    _snwprintf(books[n], MAX_PATH, L"%ls\\Microsoft\\Network\\Connections\\Pbk\\rasphone.pbk", base);
    books[n][MAX_PATH - 1] = 0;
    out[n] = books[n];
    n++;
  }
  return n;
}

int wmain(int argc, wchar_t** argv) {
  if (argc != 3 || wcscmp(argv[1], L"dial") != 0 || !argv[2][0]) {
    printf("usage: orkestro-vpn.exe dial <name>\n");
    return 3;
  }
  wchar_t paths[3][MAX_PATH];
  const wchar_t* books[3];
  int count = phonebooks(paths, books);

  RASDIALPARAMSW params;
  BOOL saved = FALSE;
  const wchar_t* book = NULL;
  DWORD r = ERROR_CANNOT_FIND_PHONEBOOK_ENTRY;
  for (int i = 0; i < count; i++) {
    ZeroMemory(&params, sizeof(params));
    params.dwSize = sizeof(params);
    wcsncpy(params.szEntryName, argv[2], RAS_MaxEntryName);
    saved = FALSE;
    r = RasGetEntryDialParamsW(books[i], &params, &saved);
    if (r == ERROR_SUCCESS) {
      book = books[i];
      break;
    }
  }
  if (r != ERROR_SUCCESS) {
    printf("error %lu\n", (unsigned long)r);
    fflush(stdout);
    return 1;
  }
  if (!saved || !params.szUserName[0]) {
    printf("no-password\n");
    fflush(stdout);
    return 2;
  }

  HRASCONN conn = NULL;
  r = RasDialW(NULL, book, &params, 0, NULL, &conn); // synchronous: returns when up or failed
  SecureZeroMemory(&params, sizeof(params));
  if (r != ERROR_SUCCESS) {
    if (conn) RasHangUpW(conn);
    printf("error %lu\n", (unsigned long)r);
    fflush(stdout);
    return 1;
  }
  printf("ok\n");
  fflush(stdout);
  return 0;
}
