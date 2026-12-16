// Offline Ask-First kit matching benchmark (Spike 2/3).
// Runs locally with zero paid LLM calls and zero regex parsing of widget code.
// Exposes a pluggable Matcher interface so Spike 3's Core ML embedding model can score the exact same benchmark.
//
// Usage: node data/kit-matching-spike/ask-first/run-ask-first.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'

const DIR = import.meta.dirname
const catalog = JSON.parse(readFileSync(join(DIR, 'kit-catalog.json'), 'utf8'))
const bench = readFileSync(join(DIR, 'ask-first-bench.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it', 'of',
  'on', 'or', 'that', 'the', 'to', 'with', 'when', 'each', 'one', 'two', 'three', 'current', 'new',
  'showing', 'shown', 'shows', 'displays', 'displaying', 'used', 'using', 'allows', 'lets',
])

/** Tokenize plain English text into normalized lowercase terms without regex. */
export function tokenize(text) {
  const out = []
  let buf = ''
  const flush = () => {
    if (buf.length >= 2) {
      let stem = buf
      if (stem.length > 4 && stem.endsWith('ies')) stem = stem.slice(0, -3) + 'y'
      else if (stem.length > 4 && stem.endsWith('ing')) stem = stem.slice(0, -3)
      else if (stem.length > 3 && stem.endsWith('es') && !stem.endsWith('ses')) stem = stem.slice(0, -2)
      else if (stem.length > 3 && stem.endsWith('s') && !stem.endsWith('ss')) stem = stem.slice(0, -1)
      if (!STOPWORDS.has(buf) && !STOPWORDS.has(stem)) out.push(stem)
    }
    buf = ''
  }
  const lower = String(text).toLowerCase()
  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower.charCodeAt(i)
    const isAlphaNum = (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57)
    if (isAlphaNum) buf += lower[i]
    else flush()
  }
  flush()
  return out
}

/** Split camelCase / PascalCase component names into words without regex. */
function splitName(name) {
  let out = ''
  for (let i = 0; i < name.length; i += 1) {
    const ch = name[i]
    const code = name.charCodeAt(i)
    const isUpper = code >= 65 && code <= 90
    if (isUpper && i > 0) out += ' '
    out += ch
  }
  return out
}

/**
 * Zero-dependency BM25 lexical matcher over kit-catalog.json.
 * Matches the pluggable Matcher interface `{ name, score(query) -> Array<{ id, score }> }`.
 */
export function createBm25Matcher(catalogData, { k1 = 1.4, b = 0.7 } = {}) {
  const docs = catalogData.parts.map((part) => {
    const fields = [
      { tokens: tokenize(splitName(part.name)), weight: 2.5 },
      { tokens: tokenize(part.keywords.join(' ')), weight: 2.0 },
      { tokens: tokenize(part.summary), weight: 1.5 },
      { tokens: tokenize(part.whenToUse), weight: 1.2 },
    ]
    const tf = new Map()
    let len = 0
    for (const { tokens, weight } of fields) {
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) ?? 0) + weight)
        len += weight
      }
    }
    return { id: part.id, category: part.category, tf, len }
  })

  const N = docs.length
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / N
  const df = new Map()
  for (const doc of docs) {
    for (const tok of doc.tf.keys()) df.set(tok, (df.get(tok) ?? 0) + 1)
  }

  return {
    name: 'bm25-lexical',
    score(query) {
      const qTokens = [
        ...tokenize(splitName(query.name)),
        ...tokenize(query.description),
      ]
      const uniqueQ = [...new Set(qTokens)]
      const ranked = []
      for (const doc of docs) {
        let s = 0
        for (const tok of uniqueQ) {
          const f = doc.tf.get(tok) ?? 0
          if (f === 0) continue
          const docFreq = df.get(tok) ?? 0
          const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5))
          s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (doc.len / avgLen))))
        }
        // Mild category alignment bonus when the agent declares kind
        if (s > 0 && query.kind !== undefined && query.kind === doc.category) s *= 1.15
        if (s > 0) ranked.push({ id: doc.id, score: Number(s.toFixed(4)) })
      }
      ranked.sort((a, b2) => b2.score - a.score || a.id.localeCompare(b2.id))
      return ranked
    },
  }
}

/** Evaluate any pluggable Matcher against ask-first-bench.jsonl. */
export function evaluateMatcher(matcher, benchmark, catalogData, threshold = 0) {
  const partById = new Map(catalogData.parts.map((p) => [p.id, p]))
  let inKitTotal = 0
  let top1Hits = 0
  let top3Hits = 0
  let nonKitTotal = 0
  let nonKitFP = 0
  let nonKitCorrectReject = 0
  const byCategory = {}
  const misses = []
  const falsePositives = []
  const t0 = performance.now()
  let queries = 0

  for (const w of benchmark) {
    for (const comp of w.components) {
      queries += 1
      const ranked = matcher.score(comp)
      const accepted = ranked.filter((r) => r.score >= threshold)
      const top3 = accepted.slice(0, 3)
      const top1 = top3[0] ?? null
      const isInKit = comp.expected !== 'none' && !comp.expected.startsWith('missing:')

      if (isInKit) {
        inKitTotal += 1
        const cat = partById.get(comp.expected)?.category ?? 'other'
        byCategory[cat] ??= { total: 0, top1: 0, top3: 0 }
        byCategory[cat].total += 1
        if (top1?.id === comp.expected) {
          top1Hits += 1
          byCategory[cat].top1 += 1
        }
        if (top3.some((r) => r.id === comp.expected)) {
          top3Hits += 1
          byCategory[cat].top3 += 1
        } else {
          misses.push({
            widget: w.widget,
            component: comp.name,
            description: comp.description,
            expected: comp.expected,
            got: top3,
          })
        }
      } else {
        nonKitTotal += 1
        if (top1 !== null) {
          nonKitFP += 1
          falsePositives.push({
            widget: w.widget,
            component: comp.name,
            expected: comp.expected,
            got: top1,
          })
        } else {
          nonKitCorrectReject += 1
        }
      }
    }
  }
  const elapsedMs = performance.now() - t0
  return {
    matcher: matcher.name,
    threshold,
    queries,
    elapsedMs: Number(elapsedMs.toFixed(3)),
    msPerQuery: Number((elapsedMs / queries).toFixed(4)),
    inKitTotal,
    top1Hits,
    top1Acc: Number(((top1Hits / inKitTotal) * 100).toFixed(1)),
    top3Hits,
    top3Recall: Number(((top3Hits / inKitTotal) * 100).toFixed(1)),
    nonKitTotal,
    nonKitFP,
    nonKitCorrectReject,
    nonKitFpRate: Number(((nonKitFP / nonKitTotal) * 100).toFixed(1)),
    byCategory,
    misses,
    falsePositives,
  }
}

/** Build an Ask-First kit_match response payload for one widget request. */
export function runKitMatch(matcher, catalogData, components, threshold = 2.5) {
  const partById = new Map(catalogData.parts.map((p) => [p.id, p]))
  const matches = []
  const uniqueParts = new Map()
  for (const comp of components) {
    const ranked = matcher.score(comp).filter((r) => r.score >= threshold).slice(0, 3)
    if (ranked.length === 0) {
      matches.push({ name: comp.name, status: 'no-match', candidates: [] })
      continue
    }
    matches.push({
      name: comp.name,
      status: 'matched',
      candidates: ranked.map((r) => ({ id: r.id, score: r.score })),
    })
    for (const r of ranked.slice(0, 1)) {
      if (!uniqueParts.has(r.id)) uniqueParts.set(r.id, partById.get(r.id))
    }
  }
  const parts = [...uniqueParts.values()].map((p) => ({
    id: p.id,
    importPath: p.importPath,
    ...(p.uiImportPath ? { uiImportPath: p.uiImportPath } : {}),
    hasHostHalf: p.hasHostHalf,
    ...(p.hostFiles ? { hostFiles: p.hostFiles } : {}),
    ...(p.pageFiles ? { pageFiles: p.pageFiles } : {}),
    summary: p.summary,
    propsSummary: p.propsSummary,
    snippet: p.snippet,
  }))
  return { catalogVersion: catalogData.version, matches, parts }
}

const wordCount = (s) => s.trim().split(' ').filter(Boolean).length

const PARAPHRASE_STRESS = [
  { name: 'MarkupLayer', description: 'Freehand marker layer over source lines', kind: 'composite', expected: 'Canvas' },
  { name: 'PriorityChooser', description: 'Pick one priority from five fixed choices', kind: 'control', expected: 'Select' },
  { name: 'BrightnessScrub', description: 'Draggable horizontal bar to scrub brightness 0 to 100', kind: 'control', expected: 'Slider' },
  { name: 'StateTag', description: 'Small rounded colored label next to an item', kind: 'display', expected: 'Badge' },
  { name: 'ConfirmBox', description: 'Pop-up window asking are you sure with dark backdrop', kind: 'overlay', expected: 'Dialog' },
  { name: 'DarkModeFlip', description: 'Tiny on off flip control for dark mode', kind: 'control', expected: 'Switch' },
  { name: 'BigCount', description: 'Big bold headline metric count with tiny caption', kind: 'display', expected: 'Stat' },
  { name: 'ThinBreak', description: 'Horizontal thin separating stroke between blocks', kind: 'layout', expected: 'Separator' },
  { name: 'CityLookup', description: 'Type a few letters to narrow a fifty-item list', kind: 'control', expected: 'Combobox' },
  { name: 'CrashStrip', description: 'Highlighted strip telling the user something broke', kind: 'display', expected: 'Alert' },
  { name: 'ZeroState', description: 'Centered message when zero records exist yet', kind: 'display', expected: 'Empty' },
  { name: 'InvoiceMatrix', description: 'Multi-column grid of records with headers for invoices', kind: 'display', expected: 'Table' },
]

if (import.meta.url === `file://${process.argv[1]}`) {
  const matcher = createBm25Matcher(catalog)

  // Sweep thresholds to show precision/recall tradeoff cleanly
  const thresholds = [0, 4, 8, 10, 12]
  const sweep = thresholds.map((t) => evaluateMatcher(matcher, bench, catalog, t))

  // Evaluate harder paraphrase split (no component-name overlap)
  const paraphraseBench = [{ widget: 'paraphrase-stress', request: 'Zero-name-overlap paraphrases', author: 'gemini-agent', components: PARAPHRASE_STRESS }]
  const paraphraseResult = evaluateMatcher(matcher, paraphraseBench, catalog, 0)

  // Check Code viewer -> Canvas explicitly
  const codeViewer = bench.find((b) => b.widget === 'code-viewer-overlay')
  const canvasQuery = codeViewer.components.find((c) => c.name === 'DrawingOverlay')
  const canvasRanked = matcher.score(canvasQuery).slice(0, 3)

  // Context cost measurement across the 10 benchmark widgets + scaled 10-15 part widget
  const widgetPayloads = bench.map((w) => {
    const res = runKitMatch(matcher, catalog, w.components, 8)
    const text = JSON.stringify(res)
    return { widget: w.widget, matchedParts: res.parts.length, chars: text.length, words: wordCount(text) }
  })
  const avgChars = Math.round(widgetPayloads.reduce((s, p) => s + p.chars, 0) / widgetPayloads.length)
  const avgWords = Math.round(widgetPayloads.reduce((s, p) => s + p.words, 0) / widgetPayloads.length)
  const avgParts = Number((widgetPayloads.reduce((s, p) => s + p.matchedParts, 0) / widgetPayloads.length).toFixed(1))

  // Extrapolate 10-part and 15-part Ask-First response payload using real catalog entries
  const payload10 = JSON.stringify({ catalogVersion: '1', parts: catalog.parts.slice(0, 10).map(({ id, importPath, hasHostHalf, summary, propsSummary, snippet }) => ({ id, importPath, hasHostHalf, summary, propsSummary, snippet })) })
  const payload15 = JSON.stringify({ catalogVersion: '1', parts: catalog.parts.slice(0, 15).map(({ id, importPath, hasHostHalf, summary, propsSummary, snippet }) => ({ id, importPath, hasHostHalf, summary, propsSummary, snippet })) })

  const output = {
    catalogSize: catalog.parts.length,
    benchmarkWidgets: bench.length,
    benchmarkComponents: bench.reduce((s, w) => s + w.components.length, 0),
    canvasCheck: {
      query: canvasQuery.description,
      top3: canvasRanked,
      hitTop1: canvasRanked[0]?.id === 'Canvas',
    },
    thresholdSweep: sweep.map(({ misses, falsePositives, ...rest }) => rest),
    detailedAtThreshold8: sweep.find((s) => s.threshold === 8),
    paraphraseStress: paraphraseResult,
    contextCost: {
      liveCreateGuideComponentSignatures24Parts: { chars: 5390, words: 824, estTokens: Math.round(5390 / 4) },
      projectedCreateGuide200Parts: { chars: Math.round((5390 / 24) * 200), words: Math.round((824 / 24) * 200), estTokens: Math.round(((5390 / 24) * 200) / 4) },
      askFirstBenchAverage: { avgMatchedParts: avgParts, chars: avgChars, words: avgWords, estTokens: Math.round(avgChars / 4) },
      askFirst10Parts: { chars: payload10.length, words: wordCount(payload10), estTokens: Math.round(payload10.length / 4) },
      askFirst15Parts: { chars: payload15.length, words: wordCount(payload15), estTokens: Math.round(payload15.length / 4) },
    },
    sampleCodeViewerResponse: runKitMatch(matcher, catalog, codeViewer.components, 8),
  }
  console.log(JSON.stringify(output, null, 2))
}
