# Orkestro

Connection manager (RDP, SSH) for macOS on Apple Silicon.

## Development

```sh
npm install
npm run dev        # run with hot reload
npm test           # tests (Vitest)
npm run typecheck  # type check
```

The RDP helper is native code on FreeRDP 3:

```sh
bash native/rdp-helper/build.sh   # needs FreeRDP 3 dev files (brew install freerdp on macOS)
```

## Build and release

Releases are built by GitHub Actions on macOS when `main` gets a new version in `package.json`
(`1.6.0` → release `v1.6`). The workflow creates the tag and the release; if a release with that
version already exists, the macOS build is skipped.

The `.dmg` appears in GitHub Releases; the release text comes from `RELEASE_NOTES.md`.
FreeRDP and all its libraries are bundled into the app (`native/rdp-helper/bundle.py`), so users
don't need Homebrew.

## Layout

- `src/main` — main process (window, menu, vault, updates, SSH, RDP sessions, VPN, clipboard).
- `src/preload` — narrow bridge between the main process and the UI.
- `src/renderer` — UI (React, Zustand, Tailwind v4).
- `src/shared` — shared types and pure logic (tree, inheritance, RDP options, VPN parsing, .rdm).
- `native/rdp-helper` — RDP helper process on FreeRDP 3 (one per session), its build and bundling.

Connections file: `~/Documents/Orkestro/Connections.orkestro` (JSON). Passwords are encrypted with
AES-256-GCM; the key is in `~/Library/Application Support/Orkestro/vault.key` or, with a master
password, derived from it (Argon2id).
