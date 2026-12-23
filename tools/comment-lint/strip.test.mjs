import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cssComments } from './css-comments.mjs'
import { shapeChange } from './shape.mjs'
import { stripComments } from './strip.mjs'
import { tsComments } from './ts-comments.mjs'

const strip = (source, fileName = 'file.tsx') => stripComments(source, tsComments(source, fileName))

const stripCss = (source) => stripComments(source, cssComments(source))
const component = (children) => `const a = <p>${children}</p>\n`

describe('stripComments', () => {
  it('removes a whole-line comment and its line', () => {
    assert.equal(strip('const a = 1\n// note\nconst b = 2\n'), 'const a = 1\nconst b = 2\n')
  })

  it('removes all lines of a multi-line block comment', () => {
    assert.equal(strip('const a = 1\n  /**\n   * doc\n   */\nconst b = 2\n'), 'const a = 1\nconst b = 2\n')
  })

  it('removes a trailing comment and the spaces before it', () => {
    assert.equal(strip('const a = 1 // note\nconst b = 2\n'), 'const a = 1\nconst b = 2\n')
  })

  it('removes a comment before code on the same line and keeps the indent', () => {
    assert.equal(strip('if (a) {\n  /* note */ run()\n}\n'), 'if (a) {\n  run()\n}\n')
  })

  it('removes a comment in the middle of a line without a double space', () => {
    assert.equal(strip('run(/* a */ b)\nrun(a /* b */, c)\nconst d = a /* e */ + b\n'), 'run(b)\nrun(a, c)\nconst d = a + b\n')
  })

  it('keeps a space between two words that a comment separated', () => {
    assert.equal(strip('function f() { return/* x */value }\n', 'file.ts'), 'function f() { return value }\n')
  })

  it('removes two comments on one line', () => {
    assert.equal(strip('/* a */ /* b */\nconst c = 1\n'), 'const c = 1\n')
  })

  it('removes an empty JSX expression with its braces', () => {
    const source = 'export const C = () => (\n  <View>\n    {/* note */}\n    <Text />\n  </View>\n)\n'
    assert.equal(strip(source), 'export const C = () => (\n  <View>\n    <Text />\n  </View>\n)\n')
  })

  it('leaves {} where a comment was the only content of a block', () => {
    assert.equal(strip('try { run() } catch { /* ignore */ }\n', 'file.ts'), 'try { run() } catch {}\n')
    assert.equal(strip('try {\n  run()\n} catch {\n  // ignore\n}\n', 'file.ts'), 'try {\n  run()\n} catch {}\n')
  })

  it('leaves one blank line where a comment stood between two blank lines', () => {
    assert.equal(strip('const a = 1\n\n// note\n\nconst b = 2\n'), 'const a = 1\n\nconst b = 2\n')
  })

  it('leaves no blank line after an opening brace or before a closing brace', () => {
    assert.equal(strip('function f() {\n  // note\n\n  run()\n}\n'), 'function f() {\n  run()\n}\n')
    assert.equal(strip('function f() {\n  run()\n\n  // note\n}\n'), 'function f() {\n  run()\n}\n')
  })

  it('leaves no blank lines at the start or the end of the file', () => {
    assert.equal(strip('// header\n\nimport a from "a"\n'), 'import a from "a"\n')
    assert.equal(strip('const a = 1\n\n// end\n'), 'const a = 1\n')
    assert.equal(strip('const a = 1\n// end'), 'const a = 1\n')
  })

  it('keeps the shebang line', () => {
    assert.equal(strip('#!/usr/bin/env node\n/** doc */\nconst a = 1\n', 'file.mjs'), '#!/usr/bin/env node\nconst a = 1\n')
  })

  it('changes nothing when the file has no comments', () => {
    const source = 'const a = "// not a comment"\n\n\nconst b = `\n\n`\n'
    assert.equal(strip(source), source)
  })

  it('keeps the space between two CSS tokens, and adds none', () => {
    assert.equal(stripCss('.a/* c */ .b {}\n'), '.a .b {}\n')
    assert.equal(stripCss('.a /* c */.b {}\n'), '.a .b {}\n')
    assert.equal(stripCss('.a /* c */ .b {}\n'), '.a .b {}\n')
    assert.equal(stripCss('.a/* c */.b {}\n'), '.a.b {}\n')
  })

  it('keeps the line break of a comment that ends a statement', () => {
    const source = 'const f = () => { return /*\n*/ 1 }\n'
    assert.equal(strip(source, 'a.ts'), 'const f = () => { return\n1 }\n')
    assert.equal(shapeChange('a.ts', source, strip(source, 'a.ts')), undefined)
  })

  it('joins no operators', () => {
    assert.equal(strip('const c = a +/* x */+b\n', 'a.ts'), 'const c = a + +b\n')
    assert.equal(strip('const c = 1/* x */.toFixed()\n', 'a.ts'), 'const c = 1 .toFixed()\n')
  })

  it('keeps the JSX text on both sides of an empty expression', () => {
    for (const [before, after] of [
      ['foo{/* c */}\nbar', 'foobar'],
      ['foo\n  {/* c */}\n  bar', 'foobar'],
      ['foo\n  {/* c */}bar', 'foobar'],
      ['foo {/* c */} bar', 'foo  bar'],
      ['foo{/* c */}\n{/* d */}\nbar', 'foobar'],
      ['foo{/* c */}\n<b/>', 'foo\n<b/>'],
      ['<b/> {/* c */} <i/>', '<b/>  <i/>'],
    ]) {
      assert.equal(strip(component(before)), component(after))
      assert.equal(shapeChange('a.tsx', component(before), component(after)), undefined, before)
    }
  })
})
