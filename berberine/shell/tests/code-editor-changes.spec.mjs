import { ChangeSet } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { changesTo } from '../src/ui/code-editor-changes.ts'

/** The changes of `now` to `next`, and the line and the column of a cursor after them. `|` marks the cursor. */
function write(marked, next) {
  const cursor = marked.indexOf('|')
  const now = marked.replace('|', '')
  const changes = ChangeSet.of(changesTo(now, next), now.length)
  const at = changes.mapPos(cursor, -1)
  return { text: next.slice(0, at) + '|' + next.slice(at), changes }
}
const apply = (now, next) => {
  let text = now
  for (const { from, to, insert } of changesTo(now, next).toReversed()) text = text.slice(0, from) + insert + text.slice(to)
  return text
}
const file = (count, name) => Array.from({ length: count }, (_, index) => index % 3 === 0 ? `  const ${name}${String(index)} = read(${name}, ${String(index)})` : `  line ${String(index)}`)

describe('changesTo', () => {
  it('keeps the cursor when a name changes in each third line of a long file', () => {
    for (const count of [80, 280, 3000]) {
      const now = file(count, 'state')
      now[9] = '  const hel| = 1'
      const next = file(count, 'model')
      next[9] = '  const hel = 1'
      expect(write(now.join('\n'), next.join('\n')).text.split('\n')[9]).toBe('  const hel| = 1')
    }
  })
  it('keeps the cursor when a formatter changes each indent, and adds lines', () => {
    const now = file(400, 'state')
    now[200] = '  here| it is'
    const next = ['// formatted', ...file(400, 'state').map((line) => `  ${line}`)]
    next[201] = '    here it is'
    expect(write(now.join('\n'), next.join('\n')).text.split('\n')[201]).toBe('    here| it is')
  })
  it('keeps the line of the cursor when every line is new', () => {
    const now = Array.from({ length: 300 }, (_, index) => `old text ${String(index)}`)
    now[50] = 'old| text'
    const next = Array.from({ length: 310 }, (_, index) => `${String(index * 7)} = something else`)
    expect(write(now.join('\n'), next.join('\n')).text.split('\n').findIndex((line) => line.includes('|'))).toBe(50)
  })
  it('keeps the cursor when an agent ticks each task, and adds one at the top, in the middle, or at the end', () => {
    const tasks = (mark) => Array.from({ length: 120 }, (_, index) => `- [${mark}] Task ${String(index)} with some words about it`)
    for (const place of [0, 60, 120]) {
      const now = tasks(' ')
      now[5] = '- [ ] Task 5 hel|'
      const next = tasks('x')
      next[5] = '- [x] Task 5 hel'
      next.splice(place, 0, '# A title')
      expect(write(now.join('\n'), next.join('\n')).text.split('\n')[place === 0 ? 6 : 5]).toBe('- [x] Task 5 hel|')
      const back = write(next.join('\n').replace('5 hel', '5 hel|'), now.join('\n').replace('|', ''))
      expect(back.text.split('\n')[5]).toBe('- [ ] Task 5 hel|')
    }
  })
  it('keeps the cursor at the start and at the end of a line when lines come beside it', () => {
    expect(write('one\n|two\nthree', 'one\nnew\ntwo\nthree').text).toBe('one\nnew\n|two\nthree')
    expect(write('one\ntwo|\nthree', 'one\ntwo\nnew\nthree').text).toBe('one\ntwo|\nnew\nthree')
    expect(write('one\ntwo\n|three', 'one\nthree').text).toBe('one\n|three')
  })
  it('touches no line that stays the same', () => {
    const now = file(60, 'state')
    const next = now.with(30, 'another line')
    const touched = []
    write(`|${now.join('\n')}`, next.join('\n')).changes.iterChangedRanges((from) => { touched.push(now.join('\n').slice(0, from).split('\n').length - 1) })
    expect(new Set(touched)).toEqual(new Set([30]))
  })
  it('gives the next text for each pair of texts', () => {
    let seed = 7
    const random = (below) => {
      seed = (seed * 48271) % 2147483647
      return seed % below
    }
    const words = ['', '', 'a', '  a', 'b', 'ab ba', '\t', '🐝', 'नमस्ते', 'a b a b']
    const text = () => Array.from({ length: random(9) * (random(4) === 0 ? 60 : 1) }, () => words[random(words.length)]).join('\n')
    for (let round = 0; round < 4000; round += 1) {
      const [now, next] = [text(), text()]
      expect(apply(now, next), JSON.stringify([now, next])).toBe(next)
    }
  })
})
