/** Write `apps/desktop/.env.macos` for a signed standalone build from the environment of the release workflow. */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { resolveMacOSSigningEnvironment } from '../apps/desktop/scripts/desktop-release-environment.mjs'
import { desktopAutoUpdateDisabled, resolveDesktopAutoUpdateConfig } from '../apps/desktop-publisher/src/desktop-auto-update-environment.mjs'

/** Format the settings as dotenv text that `parseEnv` reads back unchanged. */
export function signingEnvText(env) {
  // Without this check, CSC_LINK and APPLE_API_KEY would name a file under `undefined/`.
  if (!env.RUNNER_TEMP) throw new Error('signing env: RUNNER_TEMP is missing')
  const autoUpdateEnv = env.AUTO_UPDATE_ENV || 'berberine'
  const settings = {
    DSH_DESKTOP_APP_ID: 'com.rohanmalik.berberine',
    DSH_DESKTOP_AUTO_UPDATE_ENV: autoUpdateEnv,
    ...(env.BERBERINE_DOWNLOAD_ORIGIN ? { BERBERINE_DOWNLOAD_ORIGIN: env.BERBERINE_DOWNLOAD_ORIGIN } : {}),
    // The packaging code adds this prefix itself and refuses a value that has it.
    DSH_DESKTOP_MACOS_SIGNING_IDENTITY: env.SIGNING_IDENTITY?.replace(/^Developer ID Application: ?/u, ''),
    DSH_DESKTOP_MACOS_TEAM_ID: env.TEAM_ID,
    CSC_LINK: `${env.RUNNER_TEMP}/developer-id.p12`,
    CSC_KEY_PASSWORD: env.CERTIFICATE_PASSWORD ?? '',
    APPLE_API_KEY: `${env.RUNNER_TEMP}/AuthKey_${env.API_KEY_ID}.p8`,
    APPLE_API_KEY_ID: env.API_KEY_ID,
    APPLE_API_ISSUER: env.API_ISSUER,
  }
  const lines = Object.entries(settings).map(([name, value]) => {
    // The name of the setting is safe to print. The value can be a secret.
    if (typeof value !== 'string' || (name !== 'CSC_KEY_PASSWORD' && value === '')) throw new Error(`signing env: ${name} is missing`)
    const quote = ["'", '"', '`'].find(mark => !value.includes(mark))
    if (quote === undefined || /[\r\n]/u.test(value)) throw new Error(`signing env: ${name} cannot be written as a dotenv value`)
    return `${name}=${quote}${value}${quote}`
  })
  const text = `${lines.join('\n')}\n`
  const parsed = parseEnv(text)
  for (const [name, value] of Object.entries(settings)) {
    if (parsed[name] !== value) throw new Error(`signing env: ${name} does not survive dotenv parsing`)
  }
  resolveMacOSSigningEnvironment(parsed)
  if (!desktopAutoUpdateDisabled(parsed)) resolveDesktopAutoUpdateConfig(parsed, 'darwin', 'arm64')
  return text
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    writeFileSync(new URL('../apps/desktop/.env.macos', import.meta.url), signingEnvText(process.env), { mode: 0o600 })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
