import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseEnv } from 'node:util'
import yaml from 'js-yaml'
import { resolveMacOSSigningEnvironment } from '../apps/desktop/scripts/desktop-release-environment.mjs'
import { resolveDesktopAutoUpdateConfig } from '../apps/desktop-publisher/src/desktop-auto-update-environment.mjs'
import { signingEnvText } from './write-macos-signing-env.mjs'

const workflowPath = process.env.DESKTOP_RELEASE_WORKFLOW ?? new URL('../.github/workflows/desktop-release.yml', import.meta.url)
const workflowText = readFileSync(workflowPath, 'utf8')
const workflow = yaml.load(workflowText)

const inputs = {
  RUNNER_TEMP: '/runner/temp',
  SIGNING_IDENTITY: 'Fixture (TEAM123456)',
  TEAM_ID: 'TEAM123456',
  CERTIFICATE_PASSWORD: 'pass\'word"with quotes',
  API_KEY_ID: 'KEYID12345',
  API_ISSUER: '00000000-1111-2222-3333-444444444444',
}

const settingOf = {
  RUNNER_TEMP: 'RUNNER_TEMP',
  SIGNING_IDENTITY: 'DSH_DESKTOP_MACOS_SIGNING_IDENTITY',
  TEAM_ID: 'DSH_DESKTOP_MACOS_TEAM_ID',
  API_KEY_ID: 'APPLE_API_KEY_ID',
  API_ISSUER: 'APPLE_API_ISSUER',
}

test('signing env text parses back to the same settings and defaults to berberine auto-update', () => {
  const parsed = parseEnv(signingEnvText(inputs))
  assert.deepEqual(parsed, {
    DSH_DESKTOP_APP_ID: 'com.rohanmalik.berberine',
    DSH_DESKTOP_AUTO_UPDATE_ENV: 'berberine',
    DSH_DESKTOP_MACOS_SIGNING_IDENTITY: inputs.SIGNING_IDENTITY,
    DSH_DESKTOP_MACOS_TEAM_ID: inputs.TEAM_ID,
    CSC_LINK: '/runner/temp/developer-id.p12',
    CSC_KEY_PASSWORD: inputs.CERTIFICATE_PASSWORD,
    APPLE_API_KEY: '/runner/temp/AuthKey_KEYID12345.p8',
    APPLE_API_KEY_ID: inputs.API_KEY_ID,
    APPLE_API_ISSUER: inputs.API_ISSUER,
  })
  assert.equal(resolveDesktopAutoUpdateConfig(parsed, 'darwin', 'arm64').publicUrl, 'https://dl.berberine.app/updates/')
})

test('signing env supports explicit standalone AUTO_UPDATE_ENV=none and custom BERBERINE_DOWNLOAD_ORIGIN', () => {
  assert.equal(parseEnv(signingEnvText({ ...inputs, AUTO_UPDATE_ENV: 'none' })).DSH_DESKTOP_AUTO_UPDATE_ENV, 'none')
  const custom = parseEnv(signingEnvText({ ...inputs, BERBERINE_DOWNLOAD_ORIGIN: 'https://staging.berberine.app' }))
  assert.equal(resolveDesktopAutoUpdateConfig(custom, 'darwin', 'arm64').publicUrl, 'https://staging.berberine.app/updates/')
  assert.throws(() => signingEnvText({ ...inputs, BERBERINE_DOWNLOAD_ORIGIN: 'http://insecure.example.com' }), /HTTPS origin/)
})

test('an identity with the Developer ID Application prefix gives the same text', () => {
  assert.equal(signingEnvText({ ...inputs, SIGNING_IDENTITY: `Developer ID Application: ${inputs.SIGNING_IDENTITY}` }), signingEnvText(inputs))
})

test('signing env text passes the signing check of the packaging code', () => {
  assert.deepEqual(resolveMacOSSigningEnvironment(parseEnv(signingEnvText(inputs))), { signingIdentity: inputs.SIGNING_IDENTITY, teamId: inputs.TEAM_ID })
})

for (const [input, setting] of Object.entries(settingOf)) {
  test(`a missing ${input} names ${setting} and no value`, () => {
    const { [input]: _, ...partial } = inputs
    assert.throws(() => signingEnvText(partial), error => {
      assert.match(error.message, new RegExp(`\\b${setting}\\b`))
      for (const value of Object.values(partial)) assert.ok(!error.message.includes(value), 'error message leaks a value')
      return true
    })
  })
}

test('workflow starts only from a manual run', () => {
  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch'])
  assert.doesNotMatch(workflowText, /pull_request|merge_group|branches:|tags:/)
})

test('workflow runs on the self-hosted runner of the Mac', () => {
  for (const job of Object.values(workflow.jobs)) assert.deepEqual(job['runs-on'], ['self-hosted', 'macOS', 'ARM64'])
})

test('workflow requests only contents: write (for tag-only lightweight GitHub Release notes)', () => {
  assert.deepEqual(workflow.permissions, { contents: 'write' })
  for (const job of Object.values(workflow.jobs)) assert.equal(job.permissions, undefined)
})

const steps = Object.values(workflow.jobs).flatMap(job => job.steps)
const stepNamed = name => {
  const step = steps.find(candidate => candidate.name === name)
  assert.ok(step, `no step named ${name}`)
  return step
}

test('tag check validates berberine/release.json and berberine/changelog.json before building', () => {
  const tagCheck = stepNamed('Check the tag against the release file')
  assert.equal(tagCheck.if, "github.ref_type == 'tag'")
  assert.match(tagCheck.run, /berberine\/release\.json/)
  assert.match(tagCheck.run, /berberine\/changelog\.json/)
})

test('the build takes the lock and names its owner, and only the cleanup tool removes it', () => {
  const build = stepNamed('Build the disk image').run
  assert.match(build, /until mkdir "\$LOCK_DIR"/)
  assert.match(build, /printf 'run_id=%s\\nrun_attempt=%s\\npid=%s\\nlock_inode=%s\\nlock_birth=%s\\n' "\$GITHUB_RUN_ID" "\$GITHUB_RUN_ATTEMPT" "\$PPID" \\\n\s+"\$\(stat -f %i "\$LOCK_DIR"\)" "\$\(stat -f %B "\$LOCK_DIR"\)" > "\$LOCK_DIR\.owner"/)
  assert.ok(build.indexOf('mkdir') < build.indexOf('.owner'), 'the build writes the owner file after it takes the lock')
  assert.doesNotMatch(workflowText, /rmdir|LOCK_TAKEN/)
})

test('the build keeps its downloads outside the work folder that the checkout empties', () => {
  assert.equal(stepNamed('Build the disk image').env?.DSH_DESKTOP_PACKAGE_CACHE_DIR, '${{ runner.tool_cache }}/berberine-package-cache')
})

test('the cleanup tool repairs before the tag checks and cleans up always', () => {
  const index = name => steps.indexOf(stepNamed(name))
  assert.match(stepNamed('Repair what an earlier run left').run, /^node tools\/release-run-cleanup\.mjs --preflight --work-folder "\$GITHUB_WORKSPACE" --temp-folder "\$RUNNER_TEMP"$/m)
  assert.ok(index('Repair what an earlier run left') < index('Check the tag against the release file'), 'the preflight runs before the tag check')
  assert.ok(index('Repair what an earlier run left') < index('Build the disk image'), 'the preflight runs before the build')
  const after = stepNamed('Clean up the run')
  assert.equal(after.if, 'always()')
  assert.match(after.run, /^node tools\/release-run-cleanup\.mjs --after --work-folder "\$GITHUB_WORKSPACE" --temp-folder "\$RUNNER_TEMP"$/m)
  assert.ok(index('Clean up the run') < index('Store the disk image in R2'), 'the cleanup runs before the upload')
})

test('a checked image goes to R2 also when the cleanup fails, and never after a cancel', () => {
  assert.equal(stepNamed('Check the disk image against its commit').id, 'check')
  assert.equal(stepNamed('Store the disk image in R2').id, 'upload')
  assert.equal(stepNamed('Store the disk image in R2').if, "${{ !cancelled() && steps.check.outcome == 'success' && env.HAS_R2 == 'true' }}")
  assert.equal(stepNamed('Keep the disk image on the Mac').if, "${{ !cancelled() && steps.check.outcome == 'success' && env.HAS_R2 != 'true' }}")
})

test('immutable binaries and receipt go to R2 under releases/ or candidates/', () => {
  const upload = stepNamed('Store the disk image in R2')
  assert.match(upload.run, /prefix="releases\/\$version\/b\$build\/"/)
  assert.match(upload.run, /prefix="candidates\/\$version\/b\$build\/\$GITHUB_RUN_NUMBER\.\$GITHUB_RUN_ATTEMPT\/"/)
  assert.match(upload.run, /files=\("\$DMG"\)/)
  assert.match(upload.run, /files\+=\("\$RUNNER_TEMP\/receipt\.json"\)/)
  assert.match(upload.run, /upload-release-r2\.mjs --prefix "\$prefix" "\$\{files\[@\]\}"/)
})

test('only tag release runs promote updates/ pointers and create a lightweight GitHub Release with no binaries', () => {
  const promote = stepNamed('Promote release pointers and record audit event')
  assert.equal(promote.id, 'promote')
  assert.equal(promote.if, "${{ !cancelled() && github.ref_type == 'tag' && steps.check.outcome == 'success' && steps.upload.outcome == 'success' && env.HAS_R2 == 'true' }}")
  assert.match(promote.run, /node tools\/promote-release-r2\.mjs/)

  const ghRelease = stepNamed('Publish GitHub Release note')
  assert.equal(ghRelease.if, "${{ !cancelled() && github.ref_type == 'tag' && steps.promote.outcome == 'success' }}")
  assert.match(ghRelease.run, /gh release create/)
  assert.doesNotMatch(ghRelease.run, /\$DMG|\$ZIP|\.dmg|\.zip/)
})

test('a candidate input publishes the files of that run and builds nothing', () => {
  assert.equal(workflow.on.workflow_dispatch.inputs.candidate.default, '')
  assert.equal(stepNamed('Refuse a candidate without a tag').if, "inputs.candidate != '' && github.ref_type != 'tag'")
  assert.equal(stepNamed('Build the disk image').if, "inputs.candidate == ''")
  const fetch = stepNamed('Fetch the candidate files')
  assert.equal(fetch.if, "inputs.candidate != ''")
  assert.doesNotMatch(fetch.run, /\$\{\{/, 'the input must reach the shell only as a variable')
  assert.ok(steps.indexOf(fetch) < steps.indexOf(stepNamed('Check the disk image against its commit')))
  assert.match(stepNamed('Check the disk image against its commit').run, /--blockmap "\$BLOCKMAP"/)
  assert.match(stepNamed('Check the disk image against its commit').run, /cmp "\$RUNNER_TEMP\/receipt\.json" "\$CANDIDATE_RECEIPT"/)
})

test('no artifact upload holds the disk image or zip', () => {
  for (const step of steps.filter(step => step.uses?.startsWith('actions/upload-artifact@'))) {
    assert.doesNotMatch(String(step.with?.path), /DMG|ZIP|\.dmg|\.zip/)
  }
})

test('workflow pins each action to a full commit SHA', () => {
  const uses = Object.values(workflow.jobs).flatMap(job => job.steps.filter(step => step.uses).map(step => step.uses))
  assert.ok(uses.length > 0)
  for (const action of uses) assert.match(action, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, action)
})

test('workflow names exactly the seven signing secrets and the four R2 secrets', () => {
  const secrets = new Set([...workflowText.matchAll(/secrets\.(\w+)/g)].map(match => match[1]))
  assert.deepEqual([...secrets].sort(), [
    'APPLE_API_ISSUER', 'APPLE_API_KEY_ID', 'APPLE_API_KEY_P8_BASE64',
    'MACOS_CERTIFICATE_P12_BASE64', 'MACOS_CERTIFICATE_PASSWORD', 'MACOS_SIGNING_IDENTITY', 'MACOS_TEAM_ID',
    'R2_ACCESS_KEY_ID', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_SECRET_ACCESS_KEY',
  ])
})
