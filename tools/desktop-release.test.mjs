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

test('workflow triggers only on a release tag or a manual run', () => {
  assert.deepEqual(Object.keys(workflow.on).sort(), ['push', 'workflow_dispatch'])
  assert.deepEqual(workflow.on.push, { tags: ['deepwidgets-v*'] })
  assert.doesNotMatch(workflowText, /pull_request|merge_group|branches:/)
})

test('workflow may write repository contents and nothing more', () => {
  assert.deepEqual(workflow.permissions, { contents: 'write' })
  for (const job of Object.values(workflow.jobs)) assert.equal(job.permissions, undefined)
})

const steps = Object.values(workflow.jobs).flatMap(job => job.steps)

test('workflow attaches the image to a draft release and never replaces a release file', () => {
  const creates = steps.filter(step => /gh release create/.test(step.run ?? ''))
  assert.ok(creates.length > 0)
  for (const step of creates) {
    for (const line of step.run.split('\n').filter(line => line.includes('gh release create'))) assert.match(line, /--draft\b/)
  }
  assert.doesNotMatch(workflowText, /--clobber/)
})

test('a run on a tag ref looks for an existing release before the install', () => {
  const view = steps.findIndex(step => /gh release view/.test(step.run ?? ''))
  const install = steps.findIndex(step => /pnpm install/.test(step.run ?? ''))
  assert.ok(view >= 0 && view < install)
  assert.equal(steps[view].if, "github.ref_type == 'tag'")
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

test('workflow names exactly the seven signing secrets', () => {
  const secrets = new Set([...workflowText.matchAll(/secrets\.(\w+)/g)].map(match => match[1]))
  assert.deepEqual([...secrets].sort(), [
    'APPLE_API_ISSUER', 'APPLE_API_KEY_ID', 'APPLE_API_KEY_P8_BASE64',
    'MACOS_CERTIFICATE_P12_BASE64', 'MACOS_CERTIFICATE_PASSWORD', 'MACOS_SIGNING_IDENTITY', 'MACOS_TEAM_ID',
  ])
})
