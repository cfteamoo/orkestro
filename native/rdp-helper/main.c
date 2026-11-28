/*
 * orkestro-rdp — вспомогательный процесс RDP для Orkestro (на FreeRDP 3).
 *
 * Обмен с Orkestro через stdin/stdout кадрами: [u32 тип][u32 длина][данные], little-endian.
 *
 * Orkestro → helper (stdin):
 *   100 CONFIG  записи [u16 длина ключа][ключ][u32 длина значения][значение]; первым сообщением.
 *               Секреты передаются здесь, а не аргументами процесса (их видно в списке процессов).
 *   101 MOUSE   [u16 flags][u16 x][u16 y]           — флаги PTR_FLAGS_* RDP
 *   102 KEY     [u32 down][u32 rdp_scancode]         — код | 0x100 для расширенных клавиш
 *   104 QUIT
 *
 * helper → Orkestro (stdout):
 *   1 STATUS   UTF-8 строка: connecting | connected | closed | error:<текст>
 *   2 RESIZE   [u32 width][u32 height]               — размер удалённого рабочего стола
 *   3 FRAME    [u32 x][u32 y][u32 w][u32 h][w*h*4 байт RGBA] — обновлённая область
 *   5 INFO     UTF-8 "ключ=значение" — сведения для Connection info
 */

#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include <freerdp/freerdp.h>
#include <freerdp/client.h>
#include <freerdp/client/channels.h>
#include <freerdp/channels/channels.h>
#include <freerdp/event.h>
#include <freerdp/gdi/gdi.h>
#include <freerdp/settings.h>
#include <winpr/synch.h>
#include <winpr/file.h>

enum {
	OUT_STATUS = 1,
	OUT_RESIZE = 2,
	OUT_FRAME = 3,
	OUT_INFO = 5,
	IN_CONFIG = 100,
	IN_MOUSE = 101,
	IN_KEY = 102,
	IN_QUIT = 104
};

typedef struct
{
	rdpClientContext common;
} OrkContext;

/* ---------- вывод ---------- */

static int write_all(const void* buf, size_t len)
{
	const uint8_t* p = (const uint8_t*)buf;
	while (len > 0)
	{
		ssize_t n = write(STDOUT_FILENO, p, len);
		if (n < 0)
		{
			if (errno == EINTR)
				continue;
			return -1;
		}
		p += n;
		len -= (size_t)n;
	}
	return 0;
}

static void put_u32(uint8_t* p, uint32_t v)
{
	p[0] = (uint8_t)v;
	p[1] = (uint8_t)(v >> 8);
	p[2] = (uint8_t)(v >> 16);
	p[3] = (uint8_t)(v >> 24);
}

static uint32_t get_u32(const uint8_t* p)
{
	return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

static uint16_t get_u16(const uint8_t* p)
{
	return (uint16_t)(p[0] | (p[1] << 8));
}

static int send_msg(uint32_t type, const void* data, uint32_t len)
{
	uint8_t hdr[8];
	put_u32(hdr, type);
	put_u32(hdr + 4, len);
	if (write_all(hdr, 8) < 0)
		return -1;
	if (len && write_all(data, len) < 0)
		return -1;
	return 0;
}

static void send_text(uint32_t type, const char* s)
{
	send_msg(type, s, (uint32_t)strlen(s));
}

static void send_status(const char* s)
{
	send_text(OUT_STATUS, s);
}

static void send_info(const char* key, const char* value)
{
	char buf[512];
	snprintf(buf, sizeof(buf), "%s=%s", key, value ? value : "");
	send_text(OUT_INFO, buf);
}

static void send_resize(uint32_t w, uint32_t h)
{
	uint8_t b[8];
	put_u32(b, w);
	put_u32(b + 4, h);
	send_msg(OUT_RESIZE, b, 8);
}

static uint8_t* frame_buf = NULL;
static size_t frame_cap = 0;

static void send_frame(const rdpGdi* gdi, INT32 x, INT32 y, INT32 w, INT32 h)
{
	if (x < 0) { w += x; x = 0; }
	if (y < 0) { h += y; y = 0; }
	if (x + w > (INT32)gdi->width) w = (INT32)gdi->width - x;
	if (y + h > (INT32)gdi->height) h = (INT32)gdi->height - y;
	if (w <= 0 || h <= 0)
		return;

	const size_t row = (size_t)w * 4;
	const size_t need = 16 + row * (size_t)h;
	if (need > frame_cap)
	{
		uint8_t* nb = realloc(frame_buf, need);
		if (!nb)
			return;
		frame_buf = nb;
		frame_cap = need;
	}
	put_u32(frame_buf, (uint32_t)x);
	put_u32(frame_buf + 4, (uint32_t)y);
	put_u32(frame_buf + 8, (uint32_t)w);
	put_u32(frame_buf + 12, (uint32_t)h);
	for (INT32 r = 0; r < h; r++)
	{
		const uint8_t* src = gdi->primary_buffer + (size_t)(y + r) * gdi->stride + (size_t)x * 4;
		memcpy(frame_buf + 16 + (size_t)r * row, src, row);
	}
	send_msg(OUT_FRAME, frame_buf, (uint32_t)need);
}

/* ---------- отрисовка ---------- */

static BOOL ork_begin_paint(rdpContext* context)
{
	HGDI_WND hwnd = context->gdi->primary->hdc->hwnd;
	hwnd->invalid->null = TRUE;
	hwnd->ninvalid = 0;
	return TRUE;
}

static BOOL ork_end_paint(rdpContext* context)
{
	rdpGdi* gdi = context->gdi;
	HGDI_WND hwnd = gdi->primary->hdc->hwnd;
	if (hwnd->invalid->null)
		return TRUE;

	if (hwnd->ninvalid > 0 && hwnd->cinvalid)
	{
		for (INT32 i = 0; i < hwnd->ninvalid; i++)
		{
			const HGDI_RGN r = &hwnd->cinvalid[i];
			send_frame(gdi, r->x, r->y, r->w, r->h);
		}
	}
	else
	{
		send_frame(gdi, hwnd->invalid->x, hwnd->invalid->y, hwnd->invalid->w, hwnd->invalid->h);
	}
	hwnd->invalid->null = TRUE;
	hwnd->ninvalid = 0;
	return TRUE;
}

static BOOL ork_desktop_resize(rdpContext* context)
{
	rdpSettings* s = context->settings;
	const UINT32 w = freerdp_settings_get_uint32(s, FreeRDP_DesktopWidth);
	const UINT32 h = freerdp_settings_get_uint32(s, FreeRDP_DesktopHeight);
	if (!gdi_resize(context->gdi, w, h))
		return FALSE;
	send_resize(w, h);
	send_frame(context->gdi, 0, 0, (INT32)w, (INT32)h);
	return TRUE;
}

/* ---------- подключение ---------- */

static BOOL ork_pre_connect(freerdp* instance)
{
	rdpContext* context = instance->context;
	rdpSettings* s = context->settings;
	freerdp_settings_set_uint32(s, FreeRDP_OsMajorType, OSMAJORTYPE_MACINTOSH);
	freerdp_settings_set_uint32(s, FreeRDP_OsMinorType, OSMINORTYPE_UNSPECIFIED);
	PubSub_SubscribeChannelConnected(context->pubSub, freerdp_client_OnChannelConnectedEventHandler);
	PubSub_SubscribeChannelDisconnected(context->pubSub,
	                                    freerdp_client_OnChannelDisconnectedEventHandler);
	return TRUE;
}

static BOOL ork_post_connect(freerdp* instance)
{
	rdpContext* context = instance->context;
	if (!gdi_init(instance, PIXEL_FORMAT_RGBA32))
		return FALSE;
	context->update->BeginPaint = ork_begin_paint;
	context->update->EndPaint = ork_end_paint;
	context->update->DesktopResize = ork_desktop_resize;
	send_resize(context->gdi->width, context->gdi->height);
	return TRUE;
}

static void ork_post_disconnect(freerdp* instance)
{
	if (instance && instance->context)
		gdi_free(instance);
}

/* Сертификат сервера: принять на эту сессию. Отпечаток уходит в Connection info. */
static DWORD ork_verify_certificate(freerdp* instance, const char* host, UINT16 port,
                                    const char* common_name, const char* subject,
                                    const char* issuer, const char* fingerprint, DWORD flags)
{
	(void)instance; (void)host; (void)port; (void)subject; (void)issuer; (void)flags;
	send_info("cert.cn", common_name);
	send_info("cert.fingerprint", fingerprint);
	return 2;
}

static DWORD ork_verify_changed_certificate(freerdp* instance, const char* host, UINT16 port,
                                            const char* common_name, const char* subject,
                                            const char* issuer, const char* fingerprint,
                                            const char* old_subject, const char* old_issuer,
                                            const char* old_fingerprint, DWORD flags)
{
	(void)old_subject; (void)old_issuer; (void)old_fingerprint;
	send_info("cert.changed", "1");
	return ork_verify_certificate(instance, host, port, common_name, subject, issuer, fingerprint,
	                              flags);
}

/* Логин или пароль не заданы — не спрашиваем здесь: Orkestro спрашивает до подключения. */
static BOOL ork_authenticate(freerdp* instance, char** username, char** password, char** domain,
                             rdp_auth_reason reason)
{
	(void)instance; (void)domain; (void)reason;
	return (username && *username && password && *password) ? TRUE : FALSE;
}

static BOOL ork_client_new(freerdp* instance, rdpContext* context)
{
	(void)context;
	instance->PreConnect = ork_pre_connect;
	instance->PostConnect = ork_post_connect;
	instance->PostDisconnect = ork_post_disconnect;
	instance->VerifyCertificateEx = ork_verify_certificate;
	instance->VerifyChangedCertificateEx = ork_verify_changed_certificate;
	instance->AuthenticateEx = ork_authenticate;
	return TRUE;
}

static void ork_client_free(freerdp* instance, rdpContext* context)
{
	(void)instance; (void)context;
}

static int ork_client_start(rdpContext* context)
{
	(void)context;
	return 0;
}

static int ork_client_stop(rdpContext* context)
{
	(void)context;
	return 0;
}

/* ---------- ввод ---------- */

static uint8_t* in_buf = NULL;
static size_t in_len = 0, in_cap = 0;

static int read_exact_blocking(uint8_t* p, size_t len)
{
	while (len > 0)
	{
		ssize_t n = read(STDIN_FILENO, p, len);
		if (n == 0)
			return -1;
		if (n < 0)
		{
			if (errno == EINTR)
				continue;
			return -1;
		}
		p += n;
		len -= (size_t)n;
	}
	return 0;
}

static void apply_config(rdpSettings* s, const uint8_t* p, uint32_t len)
{
	uint32_t off = 0;
	while (off + 2 <= len)
	{
		const uint16_t kl = get_u16(p + off);
		off += 2;
		if (off + kl + 4 > len)
			break;
		char key[64] = { 0 };
		memcpy(key, p + off, kl < sizeof(key) - 1 ? kl : sizeof(key) - 1);
		off += kl;
		const uint32_t vl = get_u32(p + off);
		off += 4;
		if (off + vl > len)
			break;
		char* val = calloc(1, vl + 1);
		if (!val)
			break;
		memcpy(val, p + off, vl);
		off += vl;

		if (!strcmp(key, "host"))
			freerdp_settings_set_string(s, FreeRDP_ServerHostname, val);
		else if (!strcmp(key, "port"))
			freerdp_settings_set_uint32(s, FreeRDP_ServerPort, (UINT32)strtoul(val, NULL, 10));
		else if (!strcmp(key, "username"))
			freerdp_settings_set_string(s, FreeRDP_Username, val);
		else if (!strcmp(key, "domain") && val[0])
			freerdp_settings_set_string(s, FreeRDP_Domain, val);
		else if (!strcmp(key, "password"))
			freerdp_settings_set_string(s, FreeRDP_Password, val);
		else if (!strcmp(key, "width"))
			freerdp_settings_set_uint32(s, FreeRDP_DesktopWidth, (UINT32)strtoul(val, NULL, 10));
		else if (!strcmp(key, "height"))
			freerdp_settings_set_uint32(s, FreeRDP_DesktopHeight, (UINT32)strtoul(val, NULL, 10));

		/* затираем секрет в памяти */
		memset(val, 0, vl);
		free(val);
	}
}

static void apply_defaults(rdpSettings* s)
{
	freerdp_settings_set_uint32(s, FreeRDP_ColorDepth, 32);
	freerdp_settings_set_bool(s, FreeRDP_SoftwareGdi, TRUE);
	/* Тип подключения LAN, иначе Windows игнорирует флаги производительности. */
	freerdp_set_connection_type(s, CONNECTION_TYPE_LAN);
	/* Bandwidth auto-detect оставить включённым: без него ломается Windows Server 2012. */
	freerdp_settings_set_bool(s, FreeRDP_NetworkAutoDetect, TRUE);
	freerdp_settings_set_bool(s, FreeRDP_AllowFontSmoothing, TRUE);
	/* Режим графики Auto: GFX + H.264 (если сервер и сборка FreeRDP умеют). */
	freerdp_settings_set_bool(s, FreeRDP_SupportGraphicsPipeline, TRUE);
	freerdp_settings_set_bool(s, FreeRDP_GfxH264, TRUE);
	freerdp_settings_set_bool(s, FreeRDP_GfxAVC444, TRUE);
	freerdp_settings_set_bool(s, FreeRDP_SupportDisplayControl, TRUE);
}

/* Разобрать накопленные сообщения из stdin. Возвращает FALSE, если пора выходить. */
static BOOL dispatch_input(rdpContext* context)
{
	size_t off = 0;
	while (in_len - off >= 8)
	{
		const uint32_t type = get_u32(in_buf + off);
		const uint32_t len = get_u32(in_buf + off + 4);
		if (in_len - off - 8 < len)
			break;
		const uint8_t* p = in_buf + off + 8;
		switch (type)
		{
			case IN_MOUSE:
				if (len >= 6)
					freerdp_input_send_mouse_event(context->input, get_u16(p), get_u16(p + 2),
					                               get_u16(p + 4));
				break;
			case IN_KEY:
				if (len >= 8)
					freerdp_input_send_keyboard_event_ex(context->input, get_u32(p) != 0, FALSE,
					                                     get_u32(p + 4));
				break;
			case IN_QUIT:
				return FALSE;
			default:
				break;
		}
		off += 8 + len;
	}
	if (off > 0)
	{
		memmove(in_buf, in_buf + off, in_len - off);
		in_len -= off;
	}
	return TRUE;
}

static BOOL read_stdin(rdpContext* context)
{
	for (;;)
	{
		if (in_cap - in_len < 4096)
		{
			size_t nc = in_cap ? in_cap * 2 : 65536;
			uint8_t* nb = realloc(in_buf, nc);
			if (!nb)
				return FALSE;
			in_buf = nb;
			in_cap = nc;
		}
		ssize_t n = read(STDIN_FILENO, in_buf + in_len, in_cap - in_len);
		if (n > 0)
		{
			in_len += (size_t)n;
			continue;
		}
		if (n == 0)
			return FALSE; /* Orkestro закрыл канал — выходим */
		if (errno == EAGAIN || errno == EWOULDBLOCK)
			break;
		if (errno == EINTR)
			continue;
		return FALSE;
	}
	return dispatch_input(context);
}

int main(void)
{
	signal(SIGPIPE, SIG_IGN);

	/* Первое сообщение — CONFIG. */
	uint8_t hdr[8];
	if (read_exact_blocking(hdr, 8) < 0)
		return 2;
	const uint32_t type = get_u32(hdr), len = get_u32(hdr + 4);
	if (type != IN_CONFIG || len > 1u << 20)
		return 2;
	uint8_t* cfg = malloc(len ? len : 1);
	if (!cfg || read_exact_blocking(cfg, len) < 0)
		return 2;

	RDP_CLIENT_ENTRY_POINTS ep = { 0 };
	ep.Version = RDP_CLIENT_INTERFACE_VERSION;
	ep.Size = sizeof(RDP_CLIENT_ENTRY_POINTS_V1);
	ep.ContextSize = sizeof(OrkContext);
	ep.ClientNew = ork_client_new;
	ep.ClientFree = ork_client_free;
	ep.ClientStart = ork_client_start;
	ep.ClientStop = ork_client_stop;

	rdpContext* context = freerdp_client_context_new(&ep);
	if (!context)
	{
		send_status("error:не удалось создать контекст FreeRDP");
		return 1;
	}
	rdpSettings* s = context->settings;
	apply_defaults(s);
	apply_config(s, cfg, len);
	memset(cfg, 0, len);
	free(cfg);

	send_status("connecting");
	freerdp* instance = context->instance;
	if (!freerdp_connect(instance))
	{
		const UINT32 err = freerdp_get_last_error(context);
		char msg[600];
		snprintf(msg, sizeof(msg), "error:%s", freerdp_get_last_error_string(err));
		send_status(msg);
		freerdp_client_context_free(context);
		return 1;
	}

	send_info("size", "");
	send_status("connected");

	fcntl(STDIN_FILENO, F_SETFL, fcntl(STDIN_FILENO, F_GETFL) | O_NONBLOCK);
	HANDLE stdin_event =
	    CreateFileDescriptorEvent(NULL, FALSE, FALSE, STDIN_FILENO, WINPR_FD_READ);

	while (!freerdp_shall_disconnect_context(context))
	{
		HANDLE handles[MAXIMUM_WAIT_OBJECTS] = { 0 };
		DWORD n = freerdp_get_event_handles(context, handles, ARRAYSIZE(handles) - 1);
		if (n == 0)
			break;
		handles[n++] = stdin_event;
		const DWORD st = WaitForMultipleObjects(n, handles, FALSE, 100);
		if (st == WAIT_FAILED)
			break;
		if (!freerdp_check_event_handles(context))
			break;
		if (WaitForSingleObject(stdin_event, 0) == WAI