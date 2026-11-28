// Ad-hoc подпись перед упаковкой в .dmg.
// На Apple Silicon любой исполняемый код должен быть подписан (хотя бы ad-hoc «-»).
// Подписываем библиотеки FreeRDP и RDP-helper, затем всё приложение целиком.
// Apple Developer ID нет, поэтому Gatekeeper при первом запуске спросит «Всё равно открыть».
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

  const rdpDir = path.join(app, 'Contents', 'Resources', 'rdp')
  const libsDir = path.join(rdpDir, 'libs')
  if (fs.existsSync(libsDir)) {
    for (const f of fs.readdirSync(libsDir)) sign(path.join(libsDir, f))
  }
  const helper = path.join(rdpDir, 'ork-rdp-helper')
  if (fs.existsSync(helper)) sign(helper)

  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
}
