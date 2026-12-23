import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tsComments } from './ts-comments.mjs'

const texts = (source, fileName = 'file.tsx') => tsComments(source, fileName).map((comment) => comment.text)

describe('tsComments', () => {
  it('finds line, block, doc, trailing and end-of-file comments', () => {
    const source = ['// line', '/* block */', '/** doc */', 'export const a = 1 // trailing', 'export const b = { c: 2 /* inline */ }', '// last'].join('\n')
    assert.deepEqual(texts(source), ['// line', '/* block */', '/** doc */', '// trailing', '/* inline */', '// last'])
  })

  it('finds a multi-line block comment once, with its first line number', () => {
    const source = 'const a = 1\n/**\n * one\n * two\n */\nconst b = 2\n'
    assert.deepEqual(tsComments(source, 'file.ts'), [
      { line: 2, text: '/**\n * one\n * two\n */', start: 12, end: 33, removeStart: 12, removeEnd: 33, language: 'js', ownLine: true, inEmptyCatch: false },
    ])
  })

  it('finds a comment that is the only content of a JSX expression', () => {
    const source = 'export const C = () => <View>{/* jsx */}</View>\n'
    const [comment] = tsComments(source, 'file.tsx')
    assert.equal(comment.text, '/* jsx */')
    assert.equal(source.slice(comment.removeStart, comment.removeEnd), '{/* jsx */}')
  })

  it('ignores comment markers inside strings, templates, regex and JSX text', () => {
    const source = [
      "const a = 'http://example.com // no'",
      'const b = "/* no */"',
      'const c = `x ${"// no"} /* no */`',
      'const d = /\\/\\/no/g',
      'export const C = () => <Text>// no {a} /* no */</Text>',
    ].join('\n')
    assert.deepEqual(texts(source), [])
  })

  it('does not report a shebang line', () => {
    assert.deepEqual(texts('#!/usr/bin/env node\n// note\nconst a = 1\n', 'file.mjs'), ['// note'])
  })

  it('finds a JSDoc comment with tags once, and ignores comment markers inside it', () => {
    const source = '/**\n * @param a see http://example.com // not separate\n */\nexport function f(a: string) {}\n'
    assert.deepEqual(texts(source, 'file.ts'), ['/**\n * @param a see http://example.com // not separate\n */'])
  })

  it('parses .js and .mjs files that contain JSX or modules', () => {
    assert.deepEqual(texts('export const C = () => <View /> // js\n', 'file.js'), ['// js'])
    assert.deepEqual(texts('import a from "a" // esm\n', 'file.mjs'), ['// esm'])
  })

  it('reports positions that slice back to the comment text after non-ASCII text', () => {
    const source = "const rupee = '₹ 😀'\n// after\n"
    const [comment] = tsComments(source, 'file.ts')
    assert.equal(comment.line, 2)
    assert.equal(source.slice(comment.start, comment.end), '// after')
  })
})
