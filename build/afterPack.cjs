// Ad-hoc signing before packaging the .dmg.
// On Apple Silicon all executable code must be signed (at least ad-hoc, "-").
// Sign the FreeRDP libraries and the RDP helper, then the whole app.
// There is no Apple Developer ID, so Gatekeeper asks "Open Anyway" on first launch.
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')

function sign(target) {
  execFileSync('codesign', ['--force', '--sign', '-', '--timestamp=none', target], { stdio: 'inherit' })
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return
  const appName = context.packager.appInfo.productFilename
  const app = path.join(context.appOutDir, `${appName}.app`)

  // Chromium's interface languages: keep English and Russian, the app's two (en_GB, ru_FEMININE …
  // stay too). electronLanguages only trims the app's own (empty) .lproj folders.
  const fwRes = path.join(app, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Resources')
  if (fs.existsSync(fwRes)) {
    for (const f of fs.readdirSync(fwRes)) {
      if (f.endsWith('.lproj') && !/^(en|ru|Base)([_.]|$)/.test(f)) fs.rmSync(path.join(fwRes, f), { recursive: true, force: true })
    }
  }

  const rdpDir = path.join(app, 'Contents', 'Resources', 'rdp')
  const libsDir = path.join(rdpDir, 'libs')
  // All library files, including nested ones (libs/ossl-modules/legacy.dylib).
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f)
      if (fs.statSync(p).isDirectory()) walk(p)
      else sign(p)
    }
  }
  if (fs.existsSync(libsDir)) walk(libsDir)
  const helper = path.join(rdpDir, 'orkestro-classic-rdp-helper')
  if (fs.existsSync(helper)) sign(helper)

  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
}
