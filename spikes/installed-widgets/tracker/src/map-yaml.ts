/**
 * A small parser for the map file (`tracker.map`). An agent bundle can not import the npm package `yaml`, so this file
 * reads the block form of YAML that the map file uses: lists (`- `), maps (`key: value`), nested blocks by indent,
 * plain and quoted scalars, and comments. It refuses flow forms (`[...]`, `{...}`), anchors, tags, and multi-line
 * scalars with an error that names the line.
 * @module
 */

interface Line {
  /** The line number in the file, from 1. */
  at: number
  indent: number
  text: string
}

/**
 * The text of a line without a comment. A `#` inside a quoted value, or with no space before it, stays. As in YAML, `\"`
 * does not end a double-quoted value, and `''` does not end a single-quoted value.
 */
function stripComment(text: string): string {
  let quote: string | undefined
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? ''
    if (quote !== undefined) {
      if (quote === '"' && char === '\\') index += 1
      else if (char === quote && quote === "'" && text[index + 1] === "'") index += 1
      else if (char === quote) quote = undefined
      continue
    }
    if (char === '"' || char === "'") {
      // A quote opens only at the start of a value: `it's` is plain text.
      const before = text.slice(0, index).trimEnd()
      if (before === '' || before.endsWith(':') || before.endsWith('-')) quote = char
    } else if (char === '#' && (index === 0 || text[index - 1] === ' ')) return text.slice(0, index)
  }
  return text
}

function lines(text: string): Line[] {
  const out: Line[] = []
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (raw.includes('\t')) throw new Error(`line ${String(index + 1)}: a tab; use spaces`)
    const body = stripComment(raw).trimEnd()
    if (body.trim() === '' || body.trim() === '---') continue
    const indent = body.length - body.trimStart().length
    out.push({ at: index + 1, indent, text: body.trimStart() })
  }
  return out
}

/** One scalar: a quoted string, or a plain string. */
function scalar(text: string, at: number): string | null {
  const value = text.trim()
  if (value === '' || value === '~' || value === 'null') return null
  if (value.startsWith('"')) {
    if (!value.endsWith('"') || value.length < 2) throw new Error(`line ${String(at)}: an open "quote`)
    return JSON.parse(value) as string
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) throw new Error(`line ${String(at)}: an open 'quote`)
    return value.slice(1, -1).replaceAll("''", "'")
  }
  if (/^[[{&*!|>%@`]/.test(value)) throw new Error(`line ${String(at)}: the map file takes only plain or quoted text, not ${value.slice(0, 20)}`)
  return value
}

/** The key and the rest of a `key: value` line, or undefined for a line of another form. */
function keyOf(text: string): { key: string, rest: string } | undefined {
  const match = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s:"'#][^:]*?)\s*:(?:\s+(.*))?$/.exec(text)
  if (match === null) return undefined
  const rawKey = match[1] ?? ''
  const key = rawKey.startsWith('"') ? JSON.parse(rawKey) as string : rawKey.startsWith("'") ? rawKey.slice(1, -1).replaceAll("''", "'") : rawKey
  return { key, rest: match[2] ?? '' }
}

const isItem = (line: Line): boolean => line.text === '-' || line.text.startsWith('- ')

class Parser {
  private index = 0
  private readonly all: Line[]
  constructor(all: Line[]) {
    this.all = all
  }

  private peek(): Line | undefined {
    return this.all[this.index]
  }

  parse(): unknown {
    const first = this.peek()
    if (first === undefined) return null
    const value = this.block(first.indent)
    const left = this.peek()
    if (left !== undefined) throw new Error(`line ${String(left.at)}: the indent does not match the lines above it`)
    return value
  }

  private block(indent: number): unknown {
    const line = this.peek()
    if (line === undefined) return null
    return isItem(line) ? this.list(indent) : this.map(indent)
  }

  private list(indent: number): unknown[] {
    const out: unknown[] = []
    for (let line = this.peek(); line !== undefined && line.indent === indent && isItem(line); line = this.peek()) {
      const rest = line.text === '-' ? '' : line.text.slice(2)
      const offset = line.text.length - rest.trimStart().length
      if (rest.trim() === '') {
        this.index += 1
        const next = this.peek()
        out.push(next !== undefined && next.indent > indent ? this.block(next.indent) : null)
      } else if (keyOf(rest.trimStart()) !== undefined || rest.trimStart().startsWith('- ')) {
        // `- key: value`: a map (or a list) whose first line starts after the dash.
        this.all[this.index] = { at: line.at, indent: indent + offset, text: rest.trimStart() }
        out.push(this.block(indent + offset))
      } else {
        this.index += 1
        out.push(scalar(rest, line.at))
      }
    }
    return out
  }

  private map(indent: number): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (let line = this.peek(); line !== undefined && line.indent === indent && !isItem(line); line = this.peek()) {
      const pair = keyOf(line.text)
      if (pair === undefined) throw new Error(`line ${String(line.at)}: a line that is not "key: value" or "- item"`)
      if (Object.hasOwn(out, pair.key)) throw new Error(`line ${String(line.at)}: the key ${pair.key} repeats`)
      this.index += 1
      if (pair.rest.trim() !== '') {
        out[pair.key] = scalar(pair.rest, line.at)
        continue
      }
      const next = this.peek()
      // A list under a key can have the indent of the key.
      if (next !== undefined && (next.indent > indent || (next.indent === indent && isItem(next)))) out[pair.key] = this.block(next.indent)
      else out[pair.key] = null
    }
    return out
  }
}

/**
 * Parse the block YAML of a map file.
 * @throws {Error} with the line number, for a form that this parser does not read.
 */
export function parseBlockYaml(text: string): unknown {
  return new Parser(lines(text)).parse()
}
