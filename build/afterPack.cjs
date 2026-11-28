// Ad-hoc подпись перед упаковкой в .dmg.
// На Apple Silicon любой исполняемый файл должен быть подписан (хотя бы ad-hoc «-»),
// иначе не запустится. Подписываем RDP-helper, затем всё приложение целиком.
// Apple Developer ID нет, поэтому Gatekeeper при первом запуске всё равно спросит «Всё равно открыть».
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

  // Сначала вложенный helper (если есть), потом приложение целиком.
  const helper = path.join(app, 'Contents', 'Resources', 'ork-rdp-helper')
  if (fs.existsSync(helper)) sign(helper)

  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
}
