// Calls an action of `main` over the host route POST /api/widgets/main/call, as the page of main does.
// It logs in with the host URL that the app prints ("dsh web: ...?token="), from the log file of this run.
// Usage: node hostroute.mjs <log file> <action> '<json args>'
import { readFileSync } from 'node:fs'
const [log, action, args = '{}'] = process.argv.slice(2)
const urls = [...readFileSync(log, 'utf8').matchAll(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/g)].map((m) => m[1])
const url = urls.at(-1)
if (url === undefined) { console.log('no host url in the log'); process.exit(2) }
const login = await fetch(url, { redirect: 'manual' })
const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
const base = new URL(url).origin
const t = Date.now()
const answer = await fetch(`${base}/api/widgets/main/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action, args: JSON.parse(args) }) })
console.log(JSON.stringify({ status: answer.status, ms: Date.now() - t, body: await answer.json().catch(() => null) }))
