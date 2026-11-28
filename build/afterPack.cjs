// Ad-hoc подпись приложения перед упаковкой в .dmg.
// На Apple Silicon неподписанный код не запускается вовсе; ad-hoc подпись («-») это решает
// без Apple Developer ID. Gatekeeper всё равно попросит «Всё равно открыть» при первом запуске.
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
}
