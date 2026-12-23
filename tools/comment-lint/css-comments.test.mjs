import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cssComments } from './css-comments.mjs'
import { stripComments } from './strip.mjs'

const texts = (source) => cssComments(source).map((comment) => comment.text)

describe('cssComments', () => {
  it('finds block comments with their first line', () => {
    const source = '/* one */\na { color: red; /* two\nlines */ }\n'
    assert.deepEqual(cssComments(source).map(({ line, text }) => ({ line, text })), [
      { line: 1, text: '/* one */' },
      { line: 2, text: '/* two\nlines */' },
    ])
  })

  it('ignores comment markers in strings and url()', () => {
    const source = [
      'a { content: "/* no */"; }',
      "b { content: '\\' /* no */'; }",
      'c { background: url(data:image/svg+xml;base64,/*no*/); }',
      'd { background: url("/* no */"); }',
    ].join('\n')
    assert.deepEqual(texts(source), [])
  })

  it('finds a comment after a url() and an unterminated comment', () => {
    assert.deepEqual(texts('a { background: url(x.png) /* yes */; }'), ['/* yes */'])
    assert.deepEqual(texts('a {}\n/* open'), ['/* open'])
  })

  it('strips comments through the shared stripper', () => {
    const source = '/* head */\n\n.a {\n  color: red; /* note */\n  /* alone */\n  margin: 0;\n}\n'
    assert.equal(stripComments(source, cssComments(source)), '.a {\n  color: red;\n  margin: 0;\n}\n')
  })
})
