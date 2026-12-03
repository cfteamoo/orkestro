# Orkestro project rules

- Talk to the owner in **Russian**. Everything on GitHub — commit messages, release notes,
  README, docs, code comments and test names — is in **English**.
- The app UI has two languages: **English (default)** and Russian (Settings → General → Language).
  Every UI string lives in `src/shared/i18n/en.ts` and `ru.ts`; a new string goes into both.
  No UI text hard-coded in components or in the main process.
- Without the owner's explicit "делай" — no code, commits, pushes or builds. New items go to the queue.
  A list of planned work is not a go-ahead: wait for "делай" after showing it.
- Never enter passwords or credentials.
- Small change: run only the affected tests. Large change: the whole suite (`npm test`, `npm run typecheck`) before a build.
- Versions: 1.0, 1.1, 1.2 … (after 1.9 comes 1.10). Each .dmg build bumps the version by 0.1
  (`package.json`: `1.N.0` → release `v1.N`).
- A release is a push to `main` with a new version in `package.json` (tags can't be pushed from the
  session; the workflow creates them). macOS build minutes are limited: bump the version only for
  finished work. Tests run on Linux on every push.
- Update `RELEASE_NOTES.md` before a release.
- The first line of every release description says where the native app is: "The current version of
  the native app is available at https://github.com/cfteamoo/orkestro-x/releases". `release.yml` adds
  it; don't repeat it in `RELEASE_NOTES.md`. Old releases are not edited.
- New settings default to how things look "out of the box".
- Our own code only: nothing copied from Conduit, only experience.
