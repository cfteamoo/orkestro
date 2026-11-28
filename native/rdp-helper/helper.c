// Orkestro RDP helper — вспомогательный процесс (вариант B).
//
// Подключается к RDP-серверу через FreeRDP 3.x с программным GDI (картинка в BGRA32),
// шлёт изменившиеся плитки картинки в stdout, принимает ввод из stdin.
// Orkestro (main) запускает этот процесс на сессию, рисует кадры на canvas во вкладке,
// ввод шлёт обратно. Так мы полностью владеем картинкой, масштабом, колесом и т.д.
//
// Протокол (двоичный, длины и координаты — big-endian):
//   helper → stdout:  [u8 type][u32 len][payload]
//     1 SIZE : u16 width, u16 height
//     2 TILE : u16 x, u16 y, u16 w, u16 h, затем w*h*4 байт BGRA
//     9 LOG  : utf8-текст
//   stdin → helper:   [u8 type][u32 len][payload]
//     1 MOUSE  : u16 flags(PTR_FLAGS), u16 x, u16 y
//     2 KEY    : u16 flags(KBD_FLAGS), u16 scancode
//     4 UNICODE: u16 flags, u16 code
//     5 WHEEL  : s16 delta (знак — направление; модуль — величина)
//
// Пароль берётся из переменной окружения ORK_RDP_PW (не через argv, чтобы не светить в ps).

#include <dlfcn.h>
#include <errno.h>
#include <libgen.h>
#include <limits.h>
#include <fcntl.h>
#include <poll.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include <freerdp/freerdp.h>
#include <freerdp/client.h>
#include <freerdp/gdi/gdi.h>
#include <freerdp/input.h>
#include <winpr/synch.h>

// Клиентский API FreeRDP 3 требует, чтобы контекст начинался с rdpClientContext
// (внутри него первым полем идёт rdpContext). Иначе FreeRDP пишет за пределы структуры.
typedef struct {
  rdpClientContext common;
} orkContext;

// ---- вывод в stdout (двоичный, с префиксом длины) ----

static void put_be16(uint8_t* p, uint16_t v) {
  p[0] = (uint8_t)(v >> 8);
  p[1] = (uint8_t)v;
}

// Протокол идёт в отдельный дескриптор (копия исходного stdout). Сам stdout перенаправлен
// в stderr, чтобы любой вывод библиотек (printf, журнал FreeRDP) не портил двоичный поток.
static int g_proto_fd = STDOUT_FILENO;

static int write_all(const void* buf, size_t len) {
  const uint8_t* p = (const uint8_t*)buf;
  while (len > 0) {
    ssize_t n = write(g_proto_fd, p, len);
    if (n <= 0) {
      if (errno == EINTR) continue;
      return -1;
    }
    p += n;
    len -= (size_t)n;
  }
  return 0;
}

static void send_msg(uint8_t type, const void* payload, uint32_t len) {
  uint8_t hdr[5];
  hdr[0] = type;
  hdr[1] = (uint8_t)(len >> 24);
  hdr[2] = (uint8_t)(len >> 16);
  hdr[3] = (uint8_t)(len >> 8);
  hdr[4] = (uint8_t)len;
  if (write_all(hdr, 5) != 0) return;
  if (len) write_all(payload, len);
}

static void send_log(const char* s) { send_msg(9, s, (uint32_t)strlen(s)); }

static void send_size(uint16_t w, uint16_t h) {
  uint8_t p[4];
  put_be16(p, w);
  put_be16(p + 2, h);
  send_msg(1, p, 4);
}

// Плитка картинки: заголовок + пиксели BGRA, построчно из framebuffer.
static void send_tile(rdpGdi* gdi, int x, int y, int w, int h) {
  if (w <= 0 || h <= 0) return;
  if (x < 0) { w += x; x = 0; }
  if (y < 0) { h += y; y = 0; }
  if (x + w > gdi->width) w = gdi->width - x;
  if (y + h > gdi->height) h = gdi->height - y;
  if (w <= 0 || h <= 0) return;

  uint32_t bytes = (uint32_t)w * (uint32_t)h * 4u;
  uint32_t len = 8 + bytes;
  uint8_t* buf = (uint8_t*)malloc(len);
  if (!buf) return;
  put_be16(buf, (uint16_t)x);
  put_be16(buf + 2, (uint16_t)y);
  put_be16(buf + 4, (uint16_t)w);
  put_be16(buf + 6, (uint16_t)h);
  uint8_t* dst = buf + 8;
  const UINT32 stride = gdi->stride;
  for (int row = 0; row < h; row++) {
    const uint8_t* src = gdi->primary_buffer + (size_t)(y + row) * stride + (size_t)x * 4;
    memcpy(dst, src, (size_t)w * 4);
    dst += (size_t)w * 4;
  }
  send_msg(2, buf, len);
  free(buf);
}

// ---- коллбэки FreeRDP ----

static BOOL ork_begin_paint(rdpContext* context) {
  rdpGdi* gdi = context->gdi;
  gdi->primary->hdc->hwnd->invalid->null = TRUE;
  gdi->primary->hdc->hwnd->ninvalid = 0;
  return TRUE;
}

static BOOL ork_end_paint(rdpContext* context) {
  rdpGdi* gdi = context->gdi;
  HGDI_WND hwnd = gdi->primary->hdc->hwnd;
  int n = hwnd->ninvalid;
  if (n <= 0) return TRUE;
  for (int i = 0; i < n; i++) {
    HGDI_RGN r = &hwnd->cinvalid[i];
    send_tile(gdi, r->x, r->y, r->w, r->h);
  }
  hwnd->invalid->null = TRUE;
  hwnd->ninvalid = 0;
  return TRUE;
}

static BOOL ork_desktop_resize(rdpContext* context) {
  rdpGdi* gdi = context->gdi;
  UINT32 w = freerdp_settings_get_uint32(context->settings, FreeRDP_DesktopWidth);
  UINT32 h = freerdp_settings_get_uint32(context->settings, FreeRDP_DesktopHeight);
  gdi_resize(gdi, w, h);
  send_size((uint16_t)w, (uint16_t)h);
  send_tile(gdi, 0, 0, (int)w, (int)h);
  return TRUE;
}

static BOOL ork_post_connect(freerdp* instance) {
  if (!gdi_init(instance, PIXEL_FORMAT_BGRA32)) return FALSE;
  rdpContext* context = instance->context;
  rdpGdi* gdi = context->gdi;

  rdpUpdate* update = context->update;
  update->BeginPaint = ork_begin_paint;
  update->EndPaint = ork_end_paint;
  update->DesktopResize = ork_desktop_resize;

  send_size((uint16_t)gdi->width, (uint16_t)gdi->height);
  send_tile(gdi, 0, 0, gdi->width, gdi->height);
  send_log("connected");
  return TRUE;
}

static BOOL ork_pre_connect(freerdp* instance) {
  rdpSettings* s = instance->context->settings;
  freerdp_settings_set_bool(s, FreeRDP_SoftwareGdi, TRUE);
  freerdp_settings_set_uint32(s, FreeRDP_ColorDepth, 32);
  // Шаг 1: без GFX-конвейера (H.264/RemoteFX) — простой путь через GDI. Режимы графики — позже.
  freerdp_settings_set_bool(s, FreeRDP_SupportGraphicsPipeline, FALSE);
  freerdp_settings_set_bool(s, FreeRDP_RemoteFxCodec, FALSE);
  return TRUE;
}

// Для шага 1 принимаем сертификат сервера. Проверку сертификата добавим позже.
static DWORD ork_verify_cert(freerdp* instance, const char* host, UINT16 port, const char* common_name,
                             const char* subject, const char* issuer, const char* fingerprint, DWORD flags) {
  (void)instance; (void)host; (void)port; (void)common_name;
  (void)subject; (void)issuer; (void)fingerprint; (void)flags;
  return 1; // принять на эту сессию
}

static DWORD ork_verify_changed_cert(freerdp* instance, const char* host, UINT16 port, const char* common_name,
                                     const char* subject, const char* issuer, const char* new_fp,
                                     const char* old_subject, const char* old_issuer, const char* old_fp, DWORD flags) {
  (void)instance; (void)host; (void)port; (void)common_name; (void)subject; (void)issuer;
  (void)new_fp; (void)old_subject; (void)old_issuer; (void)old_fp; (void)flags;
  return 1;
}

// ---- разбор ввода из stdin ----

static uint16_t rd_be16(const uint8_t* p) { return (uint16_t)((p[0] << 8) | p[1]); }

typedef struct {
  uint8_t buf[65536];
  size_t have;
} InBuf;

// Обработать все полные сообщения, накопленные в in. Возвращает FALSE, если сигнал на выход.
static BOOL process_input(rdpContext* context, InBuf* in) {
  size_t off = 0;
  while (in->have - off >= 5) {
    const uint8_t* m = in->buf + off;
    uint8_t type = m[0];
    uint32_t len = ((uint32_t)m[1] << 24) | ((uint32_t)m[2] << 16) | ((uint32_t)m[3] << 8) | m[4];
    if (in->have - off - 5 < len) break; // ждём остаток
    const uint8_t* p = m + 5;
    rdpInput* input = context->input;
    switch (type) {
      case 1: // MOUSE
        if (len >= 6) freerdp_input_send_mouse_event(input, rd_be16(p), rd_be16(p + 2), rd_be16(p + 4));
        break;
      case 2: // KEY
        if (len >= 4) freerdp_input_send_keyboard_event(input, rd_be16(p), rd_be16(p + 2));
        break;
      case 4: // UNICODE
        if (len >= 4) freerdp_input_send_unicode_keyboard_event(input, rd_be16(p), rd_be16(p + 2));
        break;
      case 5: { // WHEEL
        if (len >= 2) {
          int16_t delta = (int16_t)rd_be16(p);
          UINT16 flags = PTR_FLAGS_WHEEL;
          if (delta < 0) { flags |= PTR_FLAGS_WHEEL_NEGATIVE; }
          UINT16 mag = (UINT16)(delta < 0 ? -delta : delta);
          if (mag > 0xFF) mag = 0xFF;
          freerdp_input_send_mouse_event(input, flags | mag, 0, 0);
        }
        break;
      }
      default:
        break;
    }
    off += 5 + len;
  }
  if (off > 0) {
    memmove(in->buf, in->buf + off, in->have - off);
    in->have -= off;
  }
  return TRUE;
}

// ---- OpenSSL: модуль legacy (MD4 для NTLM/NLA) ----
// В OpenSSL 3+ MD4 живёт в отдельном модуле legacy. Модуль лежит рядом с helper в libs/ossl-modules;
// указываем OpenSSL этот путь и подгружаем провайдер (с сохранением провайдера по умолчанию).
// Функции берём через dlsym из уже загруженной libcrypto — без отдельной линковки и заголовков.
static void setup_openssl(const char* argv0) {
  char exe[PATH_MAX];
  if (realpath(argv0, exe)) {
    char mod[PATH_MAX];
    snprintf(mod, sizeof(mod), "%s/libs/ossl-modules", dirname(exe));
    if (access(mod, R_OK) == 0) setenv("OPENSSL_MODULES", mod, 1);
  }
  typedef void* (*try_load_fn)(void*, const char*, int);
  try_load_fn try_load = (try_load_fn)dlsym(RTLD_DEFAULT, "OSSL_PROVIDER_try_load");
  if (try_load && !try_load(NULL, "legacy", 1))
    fprintf(stderr, "orkestro: OpenSSL legacy provider not loaded (MD4/NTLM may fail)\n");
}

// Самопроверка для сборки: helper со своими библиотеками должен уметь MD4.
static int selftest(const char* argv0) {
  setup_openssl(argv0);
  typedef void* (*fetch_fn)(void*, const char*, const char*);
  fetch_fn fetch = (fetch_fn)dlsym(RTLD_DEFAULT, "EVP_MD_fetch");
  if (!fetch) {
    send_log("selftest: EVP_MD_fetch not found");
    return 3;
  }
  if (!fetch(NULL, "MD4", NULL)) {
    send_log("selftest: MD4 unavailable");
    return 3;
  }
  send_log("selftest ok md4");
  return 0;
}

static BOOL client_new(freerdp* instance, rdpContext* context) {
  (void)context;
  instance->PreConnect = ork_pre_connect;
  instance->PostConnect = ork_post_connect;
  instance->VerifyCertificateEx = ork_verify_cert;
  instance->VerifyChangedCertificateEx = ork_verify_changed_cert;
  return TRUE;
}

static void client_free(freerdp* instance, rdpContext* context) {
  (void)instance; (void)context;
}

int main(int argc, char** argv) {
  g_proto_fd = dup(STDOUT_FILENO);
  if (g_proto_fd < 0) g_proto_fd = STDOUT_FILENO;
  else dup2(STDERR_FILENO, STDOUT_FILENO);

  if (argc == 2 && strcmp(argv[1], "--selftest") == 0) return selftest(argv[0]);
  setup_openssl(argv[0]);

  if (argc < 7) {
    send_log("usage: helper host port user domain width height");
    return 2;
  }
  const char* host = argv[1];
  int port = atoi(argv[2]);
  const char* user = argv[3];
  const char* domain = argv[4];
  int width = atoi(argv[5]);
  int height = atoi(argv[6]);
  const char* pw = getenv("ORK_RDP_PW");

  RDP_CLIENT_ENTRY_POINTS cep;
  memset(&cep, 0, sizeof(cep));
  cep.Version = RDP_CLIENT_INTERFACE_VERSION;
  cep.Size = sizeof(cep);
  cep.ContextSize = sizeof(orkContext);
  cep.ClientNew = client_new;
  cep.ClientFree = client_free;

  rdpContext* context = freerdp_client_context_new(&cep);
  if (!context) {
    send_log("context_new failed");
    return 1;
  }

  rdpSettings* s = context->settings;
  freerdp_settings_set_string(s, FreeRDP_ServerHostname, host);
  freerdp_settings_set_uint32(s, FreeRDP_ServerPort, (UINT32)port);
  freerdp_settings_set_string(s, FreeRDP_Username, user);
  if (domain && domain[0]) freerdp_settings_set_string(s, FreeRDP_Domain, domain);
  if (pw && pw[0]) freerdp_settings_set_string(s, FreeRDP_Password, pw);
  freerdp_settings_set_uint32(s, FreeRDP_DesktopWidth, (UINT32)width);
  freerdp_settings_set_uint32(s, FreeRDP_DesktopHeight, (UINT32)height);

  freerdp* instance = context->instance;
  if (!freerdp_connect(instance)) {
    UINT32 code = freerdp_get_last_error(context);
    char msg[512];
    snprintf(msg, sizeof(msg), "error: %s (%s, 0x%08x)", freerdp_get_last_error_string(code),
             freerdp_get_last_error_name(code), code);
    send_log(msg);
    freerdp_client_context_free(context);
    return 1;
  }

  // stdin — неблокирующий; опрашиваем вместе с событиями FreeRDP.
  int flags = fcntl(STDIN_FILENO, F_GETFL, 0);
  fcntl(STDIN_FILENO, F_SETFL, flags | O_NONBLOCK);
  InBuf in;
  in.have = 0;

  BOOL running = TRUE;
  while (running) {
    HANDLE handles[64];
    DWORD count = freerdp_get_event_handles(context, handles, 64);
    if (count == 0) break;
    WaitForMultipleObjects(count, handles, FALSE, 8);

    if (!freerdp_check_event_handles(context)) {
      UINT32 code = freerdp_get_last_error(context);
      if (code == FREERDP_ERROR_SUCCESS) break;
      char msg[512];
      snprintf(msg, sizeof(msg), "error: %s (%s, 0x%08x)", freerdp_get_last_error_string(code),
               freerdp_get_last_error_name(code), code);
      send_log(msg);
      break;
    }
    if (freerdp_shall_disconnect_context(context)) break;

    // чтение ввода
    ssize_t n = read(STDIN_FILENO, in.buf + in.have, sizeof(in.buf) - in.have);
    if (n > 0) {
      in.have += (size_t)n;
      process_input(context, &in);
    } else if (n == 0) {
      running = FALSE; // stdin закрыт — Orkestro закрыл сессию
    }
  }

  freerdp_disconnect(instance);
  gdi_free(instance);
  freerdp_client_context_free(context);
  send_log("closed");
  return 0;
}
