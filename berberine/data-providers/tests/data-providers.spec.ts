/**
 * Behavioral denial and allow paths for the Composio data-providers spike.
 * Run: corepack pnpm exec vitest run --root berberine/data-providers
 */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createFakeComposioAdapter,
  createRecordingBrowser,
  summarizeGmailData,
} from '../src/adapter.ts'
import { isValidConnectLink } from '../src/catalog.ts'
import { consentDialogCopy, createScriptedConsentPrompt } from '../src/consent.ts'
import { assertNoSecretsInGrants, redactText } from '../src/redact.ts'
import { createDataProvidersForTest } from '../src/runtime.ts'
import { DataProviderError } from '../src/types.ts'
import type { RequesterId } from '../src/types.ts'

const widget: RequesterId = {
  kind: 'first-party-widget',
  id: 'composio-gmail-demo',
  pluginId: '@berberine/widget-composio-gmail-demo',
  sourcePackage: '@berberine/widget-composio-gmail-demo',
}

const agentWidget: RequesterId = {
  kind: 'agent-widget',
  id: 'mail-board',
  pluginId: 'berberine-agent-mail-board',
  sourcePackage: 'agent:mail-board',
}

const agent: RequesterId = {
  kind: 'agent',
  id: 'cursor-abc123',
  pluginId: 'mcp-agent',
  sourcePackage: 'mcp:cursor',
}

const ops = ['gmail.messages.list'] as const

let clock = 1_000_000
const now = (): number => clock
const advance = (ms: number): void => { clock += ms }

afterEach(() => { clock = 1_000_000 })

async function harness(extra: Parameters<typeof createDataProvidersForTest>[0] = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'dp-'))
  const grantsFile = join(dir, 'grants.json')
  const browser = createRecordingBrowser()
  const adapter = createFakeComposioAdapter({
    connections: [{ accountId: 'ca_1', toolkit: 'gmail' }],
  })
  const runtime = createDataProvidersForTest({
    grantsFile,
    now,
    minReadIntervalMs: 100,
    browser,
    adapter,
    consent: createScriptedConsentPrompt(['allow']),
    ...extra,
  })
  return { runtime, grantsFile, browser, adapter, dir }
}

describe('catalog and redaction', () => {
  it('accepts only the connect.composio.dev host', () => {
    expect(isValidConnectLink('https://connect.composio.dev/link/ln_x')).toBe(true)
    expect(isValidConnectLink('https://evil.example/link/ln_x')).toBe(false)
    expect(isValidConnectLink('http://connect.composio.dev/link/ln_x')).toBe(false)
  })

  it('redacts connect links and key-like tokens from text', () => {
    expect(redactText('open https://connect.composio.dev/link/ln_secret now')).toContain('[connect-link]')
    expect(redactText('api_key=ak_live_123')).toContain('[redacted]')
  })

  it('summarizes gmail payloads to safe fields only', () => {
    const messages = summarizeGmailData({
      messages: [{
        id: '1',
        threadId: 't',
        snippet: 'hi',
        payload: { headers: [{ name: 'Subject', value: 'S' }, { name: 'From', value: 'a@b.c' }, { name: 'Date', value: 'today' }] },
        body: 'SECRET BODY',
      }],
    })
    expect(messages).toEqual([{ id: '1', threadId: 't', subject: 'S', from: 'a@b.c', date: 'today', snippet: 'hi' }])
    expect(JSON.stringify(messages)).not.toContain('SECRET')
  })

  it('builds consent copy with caller identity', () => {
    const copy = consentDialogCopy({ requester: agent, operations: ops })
    expect(copy.detail).toContain('Caller type: agent')
    expect(copy.detail).toContain('cursor-abc123')
    expect(copy.detail).toContain('gmail.messages.list')
  })
})

describe('grant allow and denial paths', () => {
  it('refuses read when ungranted', async () => {
    const { runtime } = await harness({ consent: createScriptedConsentPrompt([]) })
    const bound = runtime.bind(widget, ops)
    await expect(bound.read('gmail.messages.list')).rejects.toMatchObject({ code: 'not-granted' })
  })

  it('denies when the operator rejects consent', async () => {
    const { runtime, grantsFile } = await harness({ consent: createScriptedConsentPrompt(['deny']) })
    const bound = runtime.bind(widget, ops)
    await expect(bound.requestGrant()).rejects.toMatchObject({ code: 'denied' })
    const raw = await readFile(grantsFile, 'utf8')
    expect(raw).toContain('not_granted')
    expect(raw).not.toContain('connect.composio.dev')
    expect(raw).not.toContain('test-key')
    assertNoSecretsInGrants(raw)
  })

  it('allows a first-party widget after consent when a connection already exists', async () => {
    const { runtime, browser } = await harness()
    const bound = runtime.bind(widget, ops)
    const status = await bound.requestGrant()
    expect(status.status).toBe('ready')
    expect(status.accountId).toBe('ca_1')
    expect(browser.opened).toHaveLength(0)
    const result = await bound.read('gmail.messages.list', { maxResults: 5 })
    expect(result.messages[0]?.subject).toBe('Hello')
  })

  it('allows agent-written widgets and agents with the same guardrails', async () => {
    const { runtime } = await harness({
      consent: createScriptedConsentPrompt(() => 'allow'),
    })
    for (const requester of [agentWidget, agent]) {
      const bound = runtime.bind(requester, ops)
      const status = await bound.requestGrant()
      expect(status.status).toBe('ready')
      const result = await bound.read('gmail.messages.list')
      expect(result.operation).toBe('gmail.messages.list')
    }
  })

  it('refuses bind with no operations', async () => {
    const { runtime } = await harness()
    expect(() => runtime.bind(widget, [] as never)).toThrow(DataProviderError)
  })

  it('stops reads after revoke', async () => {
    const { runtime, adapter } = await harness()
    const bound = runtime.bind(widget, ops)
    await bound.requestGrant()
    await bound.read('gmail.messages.list')
    const before = adapter.state.executeCalls
    await bound.revokeGrant()
    await expect(bound.read('gmail.messages.list')).rejects.toMatchObject({ code: 'revoked' })
    expect(adapter.state.executeCalls).toBe(before)
  })

  it('denies when declared operations change after a grant', async () => {
    const { runtime, grantsFile } = await harness({
      consent: createScriptedConsentPrompt(['allow', 'allow']),
    })
    const first = runtime.bind(widget, ops)
    await first.requestGrant()
    await writeFile(grantsFile, `${JSON.stringify({
      version: 1,
      grants: [{
        requesterKind: widget.kind,
        requesterId: widget.id,
        pluginId: widget.pluginId,
        sourcePackage: widget.sourcePackage,
        operations: [],
        status: 'ready',
        accountId: 'ca_1',
        createdAt: now(),
        updatedAt: now(),
      }],
    }, null, 2)}\n`)
    await runtime.store.load()
    const rebound = runtime.bind(widget, ops)
    const status = await rebound.status()
    expect(status.lastError).toBe('operations-changed')
    await expect(rebound.read('gmail.messages.list')).rejects.toMatchObject({ code: 'operations-changed' })
  })

  it('fails clearly on multiple connected Gmail accounts', async () => {
    const adapter = createFakeComposioAdapter({
      connections: [
        { accountId: 'ca_a', toolkit: 'gmail' },
        { accountId: 'ca_b', toolkit: 'gmail' },
      ],
    })
    const { runtime } = await harness({ adapter, consent: createScriptedConsentPrompt(['allow']) })
    await expect(runtime.bind(widget, ops).requestGrant()).rejects.toMatchObject({ code: 'multiple-accounts' })
  })

  it('fails on pinned account mismatch', async () => {
    const adapter = createFakeComposioAdapter({
      connections: [{ accountId: 'ca_new', toolkit: 'gmail' }],
    })
    const { runtime } = await harness({ adapter, consent: createScriptedConsentPrompt(['allow']) })
    await runtime.store.set({
      requesterKind: widget.kind,
      requesterId: widget.id,
      pluginId: widget.pluginId,
      sourcePackage: widget.sourcePackage,
      operations: ops,
      status: 'needs_connection',
      accountId: 'ca_old',
      createdAt: now(),
      updatedAt: now(),
    })
    await expect(runtime.bind(widget, ops).requestGrant()).rejects.toMatchObject({ code: 'account-mismatch' })
  })

  it('times out an abandoned connect', async () => {
    const adapter = createFakeComposioAdapter({
      connections: [],
      waitOutcome: { code: 'connect-timeout' },
    })
    const { runtime, browser } = await harness({ adapter, consent: createScriptedConsentPrompt(['allow']) })
    await expect(runtime.bind(widget, ops).requestGrant()).rejects.toMatchObject({ code: 'connect-timeout' })
    expect(browser.opened[0]).toMatch(/^https:\/\/connect\.composio\.dev\//)
  })

  it('refuses an invalid Connect Link host and never opens it', async () => {
    const adapter = createFakeComposioAdapter({
      connections: [],
      connectLink: 'https://phishing.example/oauth',
    })
    const { runtime, browser } = await harness({ adapter, consent: createScriptedConsentPrompt(['allow']) })
    await expect(runtime.bind(widget, ops).requestGrant()).rejects.toMatchObject({ code: 'invalid-connect-link' })
    expect(browser.opened).toHaveLength(0)
  })

  it('rate-limits live reads and serves cache within the interval', async () => {
    const { runtime, adapter } = await harness({
      consent: createScriptedConsentPrompt(['allow']),
      minReadIntervalMs: 100,
    })
    const bound = runtime.bind(widget, ops)
    await bound.requestGrant()
    await bound.read('gmail.messages.list')
    expect(adapter.state.executeCalls).toBe(1)
    const cached = await bound.read('gmail.messages.list')
    expect(cached.messages[0]?.id).toBe('m1')
    expect(adapter.state.executeCalls).toBe(1)
    advance(100)
    adapter.state.fetchEmails = async () => [{ id: 'm2', threadId: 't', subject: 'Next', from: 'x', date: 'd', snippet: 's' }]
    const next = await bound.read('gmail.messages.list')
    expect(next.messages[0]?.id).toBe('m2')
    expect(adapter.state.executeCalls).toBe(2)
  })

  it('runs a single concurrent connect attempt', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const adapter = createFakeComposioAdapter({
      connections: [],
      waitOutcome: { code: 'account', account: { accountId: 'ca_slow', toolkit: 'gmail' }, delayMs: 30 },
    })
    const original = adapter.authorize.bind(adapter)
    adapter.authorize = async () => {
      const start = await original()
      return {
        connectLink: start.connectLink,
        waitForConnection: async (ms) => {
          await gate
          return start.waitForConnection(ms)
        },
      }
    }
    const { runtime } = await harness({ adapter, consent: createScriptedConsentPrompt(['allow']) })
    const bound = runtime.bind(widget, ops)
    const first = bound.requestGrant()
    const second = bound.requestGrant()
    release()
    const [a, b] = await Promise.all([first, second])
    expect(a.status).toBe('ready')
    expect(b.status).toBe('ready')
    expect(adapter.state.authorizeCalls).toBe(1)
  })

  it('never writes secrets or connect links into grants.json or read results', async () => {
    const adapter = createFakeComposioAdapter({
      connections: [],
      connectLink: 'https://connect.composio.dev/link/ln_secret_value',
      waitOutcome: { code: 'account', account: { accountId: 'ca_1', toolkit: 'gmail' } },
    })
    const { runtime, grantsFile } = await harness({
      adapter,
      consent: createScriptedConsentPrompt(['allow']),
      resolveApiKey: async () => 'ak_live_should_never_appear',
    })
    const bound = runtime.bind(widget, ops)
    await bound.requestGrant()
    const result = await bound.read('gmail.messages.list')
    const raw = await readFile(grantsFile, 'utf8')
    assertNoSecretsInGrants(raw)
    expect(raw).not.toContain('ak_live')
    expect(raw).not.toContain('ln_secret')
    expect(JSON.stringify(result)).not.toContain('ak_live')
    expect(JSON.stringify(result)).not.toContain('ln_secret')
  })
})
