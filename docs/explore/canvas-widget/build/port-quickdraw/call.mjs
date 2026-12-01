// Spike MCP client. Reuses the handshake of tools/widgets-create.mjs (connect()).
// Usage: DSH_HOME=<home> node call.mjs <tool> '<json args>' [outfile]   (several calls: a JSON array of [tool,args,outfile])
import { createHmac, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = '<repo>/'
const req = createRequire(join(ROOT, 'deepwidgets/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')).href)
const home = process.env.DSH_HOME
const { port, nonce } = JSON.parse(readFileSync(join(home, 'deepwidgets', 'mcp.json'), 'utf8'))
const base = `http://127.0.0.1:${port}`
const challenge = randomBytes(16).toString('base64url')
const answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Quickboard Spike', challenge }) })
if (answer.status !== 200) { console.error('token', answer.status, await answer.text()); process.exit(2) }
const issued = await answer.json()
if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) { console.error('bad proof'); process.exit(2) }
const client = new Client({ name: 'quickboard-spike', version: '0.0.0' })
await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
const body = (r) => r.structuredContent ?? (() => { try { return JSON.parse(r.content?.[0]?.text ?? 'null') } catch { return r.content } })()
const first = process.argv[2].startsWith('@') ? readFileSync(process.argv[2].slice(1), 'utf8') : process.argv[2]
const calls = first.startsWith('[') ? JSON.parse(first) : [[first, JSON.parse(process.argv[3] ?? '{}'), process.argv[4]]]
let failed = false
for (const [name, args, out] of calls) {
  const t = Date.now()
  const r = await client.callTool({ name, arguments: args })
  const res = { tool: name, args, ms: Date.now() - t, isError: r.isError === true, body: body(r) }
  if (res.isError) failed = true
  const text = JSON.stringify(res, null, 2)
  if (out) writeFileSync(out, text)
  console.log(text.length > 4000 ? text.slice(0, 4000) + '\n...(truncated)' : text)
}
await client.close()
process.exit(failed ? 1 : 0)
