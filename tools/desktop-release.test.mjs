import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseEnv } from 'node:util'
import yaml from 'js-yaml'
import { resolveMacOSSigningEnvironment } from '../apps/desktop/scripts/desktop-release-environment.mjs'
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

test('signing env text parses back to the same settings', () => {
  assert.deepEqual(parseEnv(signingEnvText(inputs)), {
    DSH_DESKTOP_APP_ID: 'com.rohanmalik.deepwidgets',
    DSH_DESKTOP_AUTO_UPDATE_ENV: 'none',
    DSH_DESKTOP_MACOS_SIGNING_IDENTITY: inputs.SIGNING_IDENTITY,
    DSH_DESKTOP_MACOS_TEAM_ID: inputs.TEAM_ID,
    CSC_LINK: '/runner/temp/developer-id.p12',
    CSC_KEY_PASSWORD: inputs.CERTIFICATE_PASSWORD,
    APPLE_API_KEY: '/runner/temp/AuthKey_KEYID12345.p8',
    APPLE_API_KEY_ID: inputs.API_KEY_ID,
    APPLE_API_ISSUER: inputs.API_ISSUER,
  })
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

test('workflow may read repository contents and nothing more', () => {
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  for (const job of Object.values(workflow.jobs)) assert.equal(job.permissions, undefined)
})

const steps = Object.values(workflow.jobs).flatMap(job => job.steps)
const stepNamed = name => {
  const step = steps.find(candidate => candidate.name === name)
  assert.ok(step, `no step named ${name}`)
  return step
}

test('no step makes a GitHub release', () => {
  assert.doesNotMatch(workflowText, /gh release|action-gh-release|create-release/)
})

test('the app bundle cleanup and the lock release run always', () => {
  const cleanup = stepNamed('Remove the app bundles of this run')
  assert.equal(cleanup.if, 'always()')
  assert.match(cleanup.run, /lsregister" -u/)
  assert.match(cleanup.run, /-dump Bundle/)
  const release = stepNamed('Release the machine lock')
  assert.equal(release.if, 'always()')
  assert.match(release.run, /LOCK_TAKEN/)
  assert.match(stepNamed('Build the disk image').run, /until mkdir "\$LOCK_DIR"/)
})

test('the cleanup tool repairs before the tag checks and cleans up always', () => {
  const index = name => steps.indexOf(stepNamed(name))
  assert.match(stepNamed('Repair what an earlier run left').run, /^node tools\/release-run-cleanup\.mjs --preflight$/m)
  assert.ok(index('Repair what an earlier run left') < index('Check the tag against the release file'), 'the preflight runs after the tag checks')
  assert.ok(index('Repair what an earlier run left') < index('Build the disk image'), 'the preflight runs after the build')
  const after = stepNamed('Clean up the run')
  assert.equal(after.if, 'always()')
  assert.match(after.run, /^node tools\/release-run-cleanup\.mjs --after$/m)
  assert.ok(index('Clean up the run') < index('Store the disk image in R2'), 'the signing files stay during the upload')
})

test('the image goes to R2 under the release or the candidate prefix', () => {
  const upload = stepNamed('Store the disk image in R2')
  assert.match(upload.run, /prefix="releases\/\$version\/b\$build\/"/)
  assert.match(upload.run, /prefix="candidates\/\$version\/b\$build\/\$GITHUB_RUN_NUMBER\.\$GITHUB_RUN_ATTEMPT\/"/)
  assert.match(upload.run, /upload-release-r2\.mjs --prefix "\$prefix" "\$DMG" "\$RUNNER_TEMP\/receipt\.json"/)
})

test('no artifact upload holds the disk image', () => {
  for (const step of steps.filter(step => step.uses?.startsWith('actions/upload-artifact@'))) {
    assert.doesNotMatch(String(step.with?.path), /DMG|\.dmg/)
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
