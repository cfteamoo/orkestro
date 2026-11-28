# Orkestro

Менеджер подключений (RDP, SSH) для macOS на Apple Silicon.

## Разработка

```sh
npm install
npm run dev        # запуск с горячей перезагрузкой
npm test           # тесты (Vitest)
npm run typecheck  # проверка типов
```

## Сборка и релиз

Релиз собирается в GitHub Actions на macOS, когда в `main` приходит новая версия в `package.json`
(`1.1.0` → релиз `v1.1`). Метку и релиз создаёт сам workflow; если релиз с этой версией уже есть,
сборка на macOS не запускается.

Готовый `.dmg` появляется в GitHub Releases, текст релиза берётся из `RELEASE_NOTES.md`. Версии: 1.0, 1.1, 1.2 … (после 1.9 — 1.10).

## Устройство

- `src/main` — системная часть (окно, меню, хранилище, обновления).
- `src/preload` — узкий мост между системной частью и интерфейсом.
- `src/renderer` — интерфейс (React, Zustand, Tailwind v4).
- `src/shared` — общие типы и чистая логика (дерево, наследование настроек).

Файл подключений: `~/Documents/Orkestro/Connections.orkestro` (JSON). Пароли зашифрованы AES-256-GCM; ключ — в `~/Library/Application Support/Orkestro/vault.key` или, при включённом мастер-пароле, выводится из пароля (Argon2id).
