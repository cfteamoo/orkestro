# Orkestro Classic project rules

The app is **Orkestro Classic** (it was Orkestro until 1.35 / Windows 0.15): the name, its folders
(`Orkestro Classic` in Documents, Application Support / %APPDATA%, Logs, temp), the ids
(`com.cfteamoo.orkestro-classic`), the helpers (`orkestro-classic-rdp-helper`, `orkestro-classic-vpn.exe`)
and the installers. Not renamed: the file formats `.orkestro` / `.orkestro-share`, shared with the
native apps (Orkestro X, and Orkestro for Windows on WinUI in cfteamoo/orkestro-w), the repository and
the release tags (`v1.N`, `win-v0.N`), so installed copies still find updates.

- Talk to the owner in **Russian**. Everything on GitHub — commit messages, release notes,
  README, docs, code comments and test names — is in **English**.
- The app UI has two languages: **English (default)** and Russian (Settings → General → Language).
  Every UI string lives in `src/shared/i18n/en.ts` and `ru.ts`; a new string goes into both.
  No UI text hard-coded in components or in the main process.
- Orkestro Classic for Windows gets bug fixes only (owner, 6 Dec 2026) until the WinUI app replaces it;
  the owner may still ask for more.
- Without the owner's explicit "делай" — no code, commits, pushes or builds. New items go to the queue.
  A list of planned work is not a go-ahead: wait for "делай" after showing it.
- Never enter passwords or credentials.
- Small change: run only the affected tests. Large change: the whole suite (`npm test`, `npm run typecheck`) before a build.
- Two apps from one code base: **Orkestro Classic** (macOS) and **Orkestro Classic for Windows**. Shared code works
  on both; what differs is branched by platform (`IS_MAC` in main, `IS_WIN` / `mod()` in the
  renderer, `shared/i18n/windows.ts` for wording). macOS behavior must not change for Windows work.
- macOS versions: 1.0, 1.1, 1.2 … (after 1.9 comes 1.10). Each .dmg build bumps the version by 0.1
  (`package.json`: `1.N.0` → release `v1.N`). A macOS release is a push to `main` with a new
  version in `package.json` (`release.yml`, GitHub's macos-15; dropped queued jobs are restarted by
  `retry-release.yml`). Bump only for finished work.
- Windows versions: 0.1, 0.2 … in `windows/VERSION` → pre-release `win-v0.N` "Orkestro Classic for Windows
  0.N" (`release-windows.yml`, windows-latest, x64 installer for the current user, unsigned). Notes in
  `windows/RELEASE_NOTES.md`.
- Tags can't be pushed from the session, and the session can't create or edit releases: the
  workflows do. Tests run on Linux and Windows on every push.
- Update `RELEASE_NOTES.md` (macOS) / `windows/RELEASE_NOTES.md` before a release.
- The first line of every macOS release description says where the native app is: "The current
  version of the native app is available at https://github.com/cfteamoo/orkestro-x/releases".
  `release.yml` adds it; don't repeat it in `RELEASE_NOTES.md`. Not in Windows releases (Orkestro X
  is a macOS app). Old releases are not edited.
- New settings default to how things look "out of the box".
- Our own code only: nothing copied from Conduit, only experience.
- The repository is public: tests, examples, comments and docs use made-up data only — no real
  company, server, VPN or folder names, addresses, user names or IDs from the owner's machines
  (even when a bug report shows them). Keep the shape that matters (spaces, cut names, Cyrillic),
  change the words.
