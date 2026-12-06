// orkestro-classic-vpn.exe — the Windows VPN for Orkestro for Windows, straight from Windows' own
// functions (milliseconds; PowerShell took seconds and made connecting slow).
//
//   orkestro-classic-vpn.exe list
//     The VPN connections (both the user's and the all-users ones) as JSON lines:
//     {"name":"…","state":"connected|connecting|disconnected"}
//   orkestro-classic-vpn.exe dial "<VPN name>"
//     Connects without a window. Windows keeps the sign-in of a VPN made in Settings so that only
//     its own dialog (rasphone) uses it; `rasdial "<name>"` gets error 691. This does what that
//     dialog does: asks Windows for the entry's saved dial parameters (the password comes back as
//     a handle, never as text) and dials with them.
//     Output "ok", "error <code>" (a RAS error code) or "no-password" (no sign-in saved: Orkestro
//     opens the Windows dialog). Exit code 0 connected, 1 failed, 2 no saved sign-in.
//   orkestro-classic-vpn.exe route <IP address>
//     The name of the network interface the route to that address goes through (a VPN's
//     interface has the VPN's name), or nothing.
// Exit code 3: wrong arguments. Text is UTF-8.

#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <netioapi.h>
#include <ras.h>
#include <raserror.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

/** Print a wide string as UTF-8 (JSON-escaped when json is set). */
static void put(const wchar_t* w, int json) {
  char buf[1024];
  int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, buf, sizeof(buf), NULL, NULL);
  if (n <= 0) return;
  for (const char* p = buf; *p; p++) {
    unsigned char c = (unsigned char)*p;
    if (json && (c == '"' || c == '\\')) printf("\\%c", c);
    else if (json && c < 0x20) printf("\\u%04x", c);
    else putchar(c);
  }
}

static const char* state_of(const wchar_t* name, RASCONNW* conns, DWORD nconn) {
  for (DWORD i = 0; i < nconn; i++) {
    if (_wcsicmp(conns[i].szEntryName, name) != 0) continue;
    RASCONNSTATUSW st;
    ZeroMemory(&st, sizeof(st));
    st.dwSize = sizeof(st);
    if (RasGetConnectStatusW(conns[i].hrasconn, &st) != ERROR_SUCCESS) return "connecting";
    if (st.rasconnstate == RASCS_Connected) return "connected";
    if (st.rasconnstate == RASCS_Disconnected) return "disconnected";
    return "connecting";
  }
  return "disconnected";
}

/** The VPN entries of every phonebook (Windows looks in the user's and the all-users ones). */
static int list(void) {
  DWORD size = sizeof(RASENTRYNAMEW), count = 0;
  RASENTRYNAMEW* entries = (RASENTRYNAMEW*)calloc(1, size);
  entries[0].dwSize = sizeof(RASENTRYNAMEW);
  DWORD r = RasEnumEntriesW(NULL, NULL, entries, &size, &count);
  if (r == ERROR_BUFFER_TOO_SMALL) {
    free(entries);
    entries = (RASENTRYNAMEW*)calloc(1, size);
    entries[0].dwSize = sizeof(RASENTRYNAMEW);
    r = RasEnumEntriesW(NULL, NULL, entries, &size, &count);
  }
  if (r != ERROR_SUCCESS) {
    free(entries);
    return 0; // no phonebook yet: no VPN
  }

  DWORD csize = sizeof(RASCONNW), nconn = 0;
  RASCONNW* conns = (RASCONNW*)calloc(1, csize);
  conns[0].dwSize = sizeof(RASCONNW);
  r = RasEnumConnectionsW(conns, &csize, &nconn);
  if (r == ERROR_BUFFER_TOO_SMALL) {
    free(conns);
    conns = (RASCONNW*)calloc(1, csize);
    conns[0].dwSize = sizeof(RASCONNW);
    r = RasEnumConnectionsW(conns, &csize, &nconn);
  }
  if (r != ERROR_SUCCESS) nconn = 0;

  for (DWORD i = 0; i < count; i++) {
    // VPN entries only (not dial-up or broadband).
    DWORD esize = 0;
    RasGetEntryPropertiesW(entries[i].szPhonebookPath, entries[i].szEntryName, NULL, &esize, NULL, NULL);
    if (esize < sizeof(RASENTRYW)) esize = sizeof(RASENTRYW);
    RASENTRYW* e = (RASENTRYW*)calloc(1, esize);
    e->dwSize = sizeof(RASENTRYW);
    DWORD got = RasGetEntryPropertiesW(entries[i].szPhonebookPath, entries[i].szEntryName, e, &esize, NULL, NULL);
    int vpn = got != ERROR_SUCCESS || e->dwType == RASET_Vpn;
    free(e);
    if (!vpn) continue;
    printf("{\"name\":\"");
    put(entries[i].szEntryName, 1);
    printf("\",\"state\":\"%s\"}\n", state_of(entries[i].szEntryName, conns, nconn));
  }
  free(conns);
  free(entries);
  fflush(stdout);
  return 0;
}

/** The interface the route to an address goes through. */
static int route(const wchar_t* addr) {
  SOCKADDR_INET dest;
  ZeroMemory(&dest, sizeof(dest));
  if (InetPtonW(AF_INET, addr, &dest.Ipv4.sin_addr) == 1) dest.si_family = AF_INET;
  else if (InetPtonW(AF_INET6, addr, &dest.Ipv6.sin6_addr) == 1) dest.si_family = AF_INET6;
  else return 3;
  DWORD index = 0;
  if (GetBestInterfaceEx((struct sockaddr*)&dest, &index) != NO_ERROR) return 1;
  NET_LUID luid;
  if (ConvertInterfaceIndexToLuid(index, &luid) != NO_ERROR) return 1;
  wchar_t alias[IF_MAX_STRING_SIZE + 1];
  if (ConvertInterfaceLuidToAlias(&luid, alias, IF_MAX_STRING_SIZE + 1) != NO_ERROR) return 1;
  put(alias, 0);
  printf("\n");
  fflush(stdout);
  return 0;
}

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
  if (argc == 2 && wcscmp(argv[1], L"list") == 0) return list();
  if (argc == 3 && wcscmp(argv[1], L"route") == 0) return route(argv[2]);
  if (argc != 3 || wcscmp(argv[1], L"dial") != 0 || !argv[2][0]) {
    printf("usage: orkestro-classic-vpn.exe list | dial <name> | route <address>\n");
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
